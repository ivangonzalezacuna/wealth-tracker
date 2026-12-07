/**
 * Pre-built app database for tests that need financial data already in place.
 *
 * The bytes are produced with the app's own schema, account encoding and validators, so
 * the seed cannot drift from what the app reads. The app then loads it from IndexedDB on
 * boot, exactly as it would load a database saved by a user.
 *
 * Use UI setup (addAccount, addSnapshot, ...) only in tests that verify that setup.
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

/** Shared household dataset. Extend it here when more tests need data in place. */
export const SEED_ACCOUNTS: SeedAccount[] = [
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
];

/** Values per account for the two seeded months, oldest first. */
const SEED_VALUES: Record<string, [number, number]> = {
  'seed-german': [7500, 8000],
  'seed-irish': [1800, 2000],
  'seed-pension': [14000, 15000],
  'seed-trading': [4500, 5000],
};

/** Seeded month keys (YYYY-MM), oldest first. Relative to today, like the UI helpers. */
export const SEED_MONTHS: [string, string] = [monthOffsetValue(-2), monthOffsetValue(-1)];

let cached: Promise<Uint8Array> | undefined;

/** Builds the seed database once per worker process. */
export function seededDatabase(): Promise<Uint8Array> {
  cached ??= buildSeedDatabase();
  return cached;
}

async function buildSeedDatabase(): Promise<Uint8Array> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  try {
    for (const statement of SCHEMA_DDL) db.run(statement);
    db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)", [
      String(SCHEMA_VERSION),
    ]);

    const insertAccount = db.prepare(ACCOUNT_INSERT);
    for (const seed of SEED_ACCOUNTS) {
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
    SEED_MONTHS.forEach((month, index) => {
      const values: Record<string, number> = {};
      for (const [id, pair] of Object.entries(SEED_VALUES)) values[id] = pair[index];
      insertSnapshot.run([month, JSON.stringify(values), '']);
    });
    insertSnapshot.free();

    // Fail here, not in the browser, if the seed would not load.
    validateFinancialData(readFinancialData(db));
    return db.export();
  } finally {
    db.close();
  }
}

/**
 * Installs the seed into the app's IndexedDB before the app boots.
 * Call before gotoApp(). Uses a bare same-origin page so no app code runs during the write.
 */
export async function seedAppDatabase(page: Page): Promise<void> {
  const bytes = await seededDatabase();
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
