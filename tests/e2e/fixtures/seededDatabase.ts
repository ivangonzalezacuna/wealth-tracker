/**
 * Pre-built app databases for tests that need financial data already in place.
 *
 * Each profile is one dataset. The bytes are produced with the app's own schema, account
 * encoding and validators, so a profile cannot drift from what the app reads. The app then
 * loads it from IndexedDB on boot, the same way it loads a database saved by a user.
 *
 * Use one profile per set of tests with compatible expectations. Exact totals differ between
 * profiles, so a test whose assertions need one account set must not share a profile with
 * tests that need another. Use UI setup only where the setup itself is what a test verifies.
 */
import initSqlJs from 'sql.js';
import type { Page } from '@playwright/test';
import type { Account } from '../../../src/types';
import { SCHEMA_DDL, SCHEMA_VERSION } from '../../../src/db/schema';
import {
  ACCOUNT_INSERT,
  accountValues,
  readFinancialData,
  validateFinancialData,
} from '../../../src/db/accountData';
import { monthOffsetValue } from '../helpers';

// IndexedDB location used by src/db/connection.ts. Keep these in sync with that file.
const IDB_DB_NAME = 'wealth-tracker-sqlite';
const IDB_STORE = 'db-store';
const IDB_KEY = 'main.db';

type SeedAccount = Partial<Account> & { id: string; label: string };

interface SeedSnapshot {
  /** Months before today: -1 is last month. */
  monthOffset: number;
  values: Record<string, number>;
  notes?: string;
}

interface SeedHolding {
  isin: string;
  name: string;
  shortName: string;
  targetPct: number;
  ter: number;
}

interface SeedTransaction {
  id: string;
  date: string;
  source: string;
  type: string;
  name: string;
  isin: string;
  shares: number;
  price: number;
  amount: number;
  currency: string;
  category: string;
}

interface SeedDataset {
  accounts: SeedAccount[];
  snapshots: SeedSnapshot[];
  holdings?: SeedHolding[];
  transactions?: SeedTransaction[];
  /** Named goals, stored in the `goals` setting exactly as the app writes them. */
  goals?: { label: string; targetNetWorth: string; targetDate?: string }[];
}

export const SEED_PROFILES = {
  /**
   * Four accounts with country and group values, two months of snapshots.
   * Used by the allocation donut tests and any test that needs a varied household.
   */
  household: {
    accounts: [
      {
        id: 'seed-german',
        label: 'German Account',
        institution: 'DKB',
        country: 'Germany',
        annualReturnPct: 5,
        isPrimaryInvestment: true,
        order: 0,
      },
      {
        id: 'seed-irish',
        label: 'Irish Account',
        institution: 'DEGIRO',
        country: 'Ireland',
        annualReturnPct: 6,
        order: 1,
      },
      {
        id: 'seed-pension',
        label: 'Pension Fund',
        institution: 'Vanguard',
        group: 'Retirement',
        annualReturnPct: 6,
        order: 2,
      },
      {
        id: 'seed-trading',
        label: 'Trading Account',
        institution: 'IBKR',
        group: 'Active',
        annualReturnPct: 8,
        order: 3,
      },
    ],
    snapshots: [
      {
        monthOffset: -2,
        values: {
          'seed-german': 7500,
          'seed-irish': 1800,
          'seed-pension': 14000,
          'seed-trading': 4500,
        },
      },
      {
        monthOffset: -1,
        values: {
          'seed-german': 8000,
          'seed-irish': 2000,
          'seed-pension': 15000,
          'seed-trading': 5000,
        },
      },
    ],
  },

  /**
   * One account with a single snapshot and a named goal, for net worth planning tests.
   * The net worth total is exactly 10 000.
   */
  planning: {
    accounts: [
      {
        id: 'seed-retirement',
        label: 'Retirement Broker',
        institution: 'Interactive Brokers',
        annualReturnPct: 6.5,
        isPrimaryInvestment: true,
        order: 0,
      },
    ],
    snapshots: [
      {
        monthOffset: -1,
        values: { 'seed-retirement': 10000 },
        notes: 'Planning baseline',
      },
    ],
    goals: [{ label: 'FIRE', targetNetWorth: '20000', targetDate: '2035-12' }],
  },

  /**
   * One primary broker with an ETF holding, one BUY transaction (the CSV fixture's content),
   * and two snapshots. Used by portfolio, analytics and navigation tests.
   */
  portfolio: {
    accounts: [
      {
        id: 'seed-primary',
        label: 'Primary Broker',
        institution: 'Trade Republic',
        annualReturnPct: 6.5,
        isPrimaryInvestment: true,
        order: 0,
      },
    ],
    snapshots: [
      { monthOffset: -2, values: { 'seed-primary': 100 }, notes: 'Post-buy snapshot' },
      { monthOffset: -1, values: { 'seed-primary': 120 }, notes: 'Growth snapshot' },
    ],
    holdings: [
      {
        isin: 'IE00B4L5Y983',
        name: 'MSCI World ETF',
        shortName: 'IWDA',
        targetPct: 100,
        ter: 0.2,
      },
    ],
    transactions: [
      {
        id: 'tx-e2e-1',
        date: '2026-01-10',
        source: 'trade_republic',
        type: 'BUY',
        name: 'MSCI World ETF',
        isin: 'IE00B4L5Y983',
        shares: 1,
        price: 100,
        amount: 100,
        currency: 'EUR',
        category: 'TRADING',
      },
    ],
  },
} satisfies Record<string, SeedDataset>;

export type SeedProfile = keyof typeof SEED_PROFILES;

const cache = new Map<SeedProfile, Promise<Uint8Array>>();

/** Builds a profile's database once per worker process. */
export function seededDatabase(profile: SeedProfile = 'household'): Promise<Uint8Array> {
  let built = cache.get(profile);
  if (!built) {
    built = buildSeedDatabase(SEED_PROFILES[profile]);
    cache.set(profile, built);
  }
  return built;
}

async function buildSeedDatabase(dataset: SeedDataset): Promise<Uint8Array> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    for (const statement of SCHEMA_DDL) db.run(statement);
    db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)", [
      String(SCHEMA_VERSION),
    ]);

    const insertAccount = db.prepare(ACCOUNT_INSERT);
    for (const seed of dataset.accounts) {
      const account = {
        moneyType: 'investment',
        currency: 'EUR',
        contribInterval: 'monthly',
        ...seed,
      } as Account;
      insertAccount.run(accountValues(account));
    }
    insertAccount.free();

    const insertSnapshot = db.prepare(
      'INSERT INTO snapshots (date, values_json, notes) VALUES (?, ?, ?)',
    );
    for (const snapshot of dataset.snapshots) {
      insertSnapshot.run([
        monthOffsetValue(snapshot.monthOffset),
        JSON.stringify(snapshot.values),
        snapshot.notes ?? '',
      ]);
    }
    insertSnapshot.free();

    if (dataset.holdings?.length) {
      const insertHolding = db.prepare(
        'INSERT INTO holdings (isin, name, short_name, active, target_pct, ter, "order") VALUES (?, ?, ?, 1, ?, ?, 0)',
      );
      for (const h of dataset.holdings) {
        insertHolding.run([h.isin, h.name, h.shortName, h.targetPct, h.ter]);
      }
      insertHolding.free();
    }

    if (dataset.transactions?.length) {
      const insertTx = db.prepare(
        "INSERT INTO transactions (id, date, source, type, name, isin, shares, price, amount, fee, tax, currency, fx_rate, note, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1, '', ?)",
      );
      for (const t of dataset.transactions) {
        insertTx.run([
          t.id,
          t.date,
          t.source,
          t.type,
          t.name,
          t.isin,
          t.shares,
          t.price,
          t.amount,
          t.currency,
          t.category,
        ]);
      }
      insertTx.free();
    }

    if (dataset.goals?.length) {
      db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('goals', ?)", [
        JSON.stringify(dataset.goals),
      ]);
    }

    // Fail here, not in the browser, if the seed would not load.
    validateFinancialData(readFinancialData(db));
    return db.export();
  } finally {
    db.close();
  }
}

/**
 * Installs a profile into the app's IndexedDB before the app boots.
 * Call before gotoApp(). Uses a bare same-origin page so no app code runs during the write.
 */
export async function seedAppDatabase(
  page: Page,
  profile: SeedProfile = 'household',
): Promise<void> {
  const bytes = await seededDatabase(profile);
  const encoded = Buffer.from(bytes).toString('base64');
  await page.route('**/__seed__', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }),
  );
  await page.goto('/__seed__');
  await page.evaluate(
    async ({ encoded, dbName, store, key }) => {
      const data = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(store);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(data, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { encoded, dbName: IDB_DB_NAME, store: IDB_STORE, key: IDB_KEY },
  );
  await page.unroute('**/__seed__');
}
