/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from 'vitest';
import { TxType } from '../types';
import { PROPERTIES_KEY, serializeProperties } from '../model/properties';
import { SCHEMA_VERSION } from './schema';

const wasmAssetPath = vi.hoisted(() => {
  const cwd = (globalThis as typeof globalThis & { process: { cwd(): string } }).process.cwd();
  return `${cwd.replaceAll('\\', '/')}/node_modules/sql.js/dist/sql-wasm-browser.wasm`;
});

vi.mock('sql.js/dist/sql-wasm-browser.wasm?url', () => ({ default: wasmAssetPath }));

const idbStore = new Map<string, Uint8Array>();
let failNextWrite = false;

if (!(globalThis as { indexedDB?: unknown }).indexedDB) {
  (globalThis as { indexedDB: any }).indexedDB = {
    open() {
      const req: {
        result: any;
        error: unknown;
        onsuccess?: () => void;
        onerror?: () => void;
        onupgradeneeded?: () => void;
      } = {
        result: {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx: {
              objectStore: () => {
                get: (key: string) => any;
                put: (data: Uint8Array, key: string) => void;
                delete: (key: string) => void;
              };
              oncomplete?: () => void;
              onerror?: () => void;
              error: unknown;
            } = {
              objectStore: () => ({
                get: (key: string) => {
                  const getReq: {
                    result: Uint8Array | null;
                    onsuccess?: () => void;
                    onerror?: () => void;
                  } = { result: idbStore.get(key) ?? null };
                  queueMicrotask(() => getReq.onsuccess?.());
                  return getReq;
                },
                put: (data: Uint8Array, key: string) => {
                  if (failNextWrite) {
                    failNextWrite = false;
                    throw new Error('Simulated storage failure');
                  }
                  idbStore.set(key, data);
                },
                delete: (key: string) => {
                  idbStore.delete(key);
                },
              }),
              error: null,
            };
            queueMicrotask(() => tx.oncomplete?.());
            return tx;
          },
        },
        error: null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

let destroyDb: typeof import('../db').destroyDb;
let getDb: typeof import('../db').getDb;
let persistDb: typeof import('../db').persistDb;
let exportDb: typeof import('../db').exportDb;
let summarizeDb: typeof import('../db').summarizeDb;
let importDb: typeof import('../db').importDb;
let saveAccounts: typeof import('../db').saveAccounts;
let saveHoldings: typeof import('../db').saveHoldings;
let setSetting: typeof import('../db').setSetting;
let upsertSnapshot: typeof import('../db').upsertSnapshot;
let insertTransaction: typeof import('../db').insertTransaction;
let loadAccounts: typeof import('../db').loadAccounts;
let loadHoldings: typeof import('../db').loadHoldings;
let loadSettings: typeof import('../db').loadSettings;
let loadSnapshots: typeof import('../db').loadSnapshots;
let loadTransactions: typeof import('../db').loadTransactions;

const OLD_HOLDINGS_TABLE = `CREATE TABLE holdings (
  isin TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', short_name TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '', acc INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1,
  target_pct REAL NOT NULL DEFAULT 0, asset_class TEXT NOT NULL DEFAULT 'equity',
  region TEXT NOT NULL DEFAULT '', fold_into TEXT NOT NULL DEFAULT '', "order" INTEGER NOT NULL DEFAULT 0,
  ter REAL NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT ''
)`;

describe('db importDb local-preservation merge', () => {
  beforeAll(async () => {
    const db = await import('../db');
    destroyDb = db.destroyDb;
    getDb = db.getDb;
    persistDb = db.persistDb;
    exportDb = db.exportDb;
    summarizeDb = db.summarizeDb;
    importDb = db.importDb;
    saveAccounts = db.saveAccounts;
    saveHoldings = db.saveHoldings;
    setSetting = db.setSetting;
    upsertSnapshot = db.upsertSnapshot;
    insertTransaction = db.insertTransaction;
    loadAccounts = db.loadAccounts;
    loadHoldings = db.loadHoldings;
    loadSettings = db.loadSettings;
    loadSnapshots = db.loadSnapshots;
    loadTransactions = db.loadTransactions;
  });

  beforeEach(async () => {
    failNextWrite = false;
    idbStore.clear();
    await destroyDb();
  });

  afterEach(async () => {
    await destroyDb();
  });

  it('sums a database copy over its own accounts, not the ones loaded here', async () => {
    const db = await getDb();
    db.run('INSERT INTO accounts (id, money_type, label) VALUES (?, ?, ?)', ['drive', 'cash', 'D']);
    db.run('INSERT INTO snapshots (date, values_json) VALUES (?, ?)', [
      '2026-01',
      '{"drive":5000}',
    ]);
    expect(await summarizeDb(exportDb()!)).toEqual({
      month: '2026-01',
      netWorth: 5000,
      snapshots: 1,
      transactions: 0,
      resetId: '',
    });
  });

  it('keeps the named settings the replacing copy does not have', async () => {
    await getDb();
    const older = exportDb()!;
    await setSetting('nw_inflation_rate', '7');
    await setSetting('riskFreeRate', '3');

    await importDb(older, {
      preserveLocalTransactions: false,
      keepSettings: ['nw_inflation_rate'],
    });

    expect(await loadSettings()).toEqual({ nw_inflation_rate: '7' });
  });

  it('persists and transports a property register without creating financial data', async () => {
    const raw = serializeProperties([
      {
        id: 'home',
        label: 'Home',
        use: 'Home',
        value: 300000,
        share: 100,
        valueDate: '2026-10-31',
        mortgage: 'none',
        debt: null,
        debtDate: null,
      },
    ]);
    await setSetting(PROPERTIES_KEY, raw);
    const bytes = exportDb()!;
    await destroyDb();
    await importDb(bytes);
    expect((await loadSettings())[PROPERTIES_KEY]).toBe(raw);
    expect(await loadAccounts()).toEqual([]);
    expect(await loadSnapshots()).toEqual([]);
    expect(await loadTransactions()).toEqual([]);
    await expect(setSetting(PROPERTIES_KEY, '{}')).rejects.toThrow(/property register/);
    expect((await loadSettings())[PROPERTIES_KEY]).toBe(raw);
  });

  it('preserves local structural edits (accounts/holdings/snapshots/settings/transactions) on import', async () => {
    await saveAccounts([
      {
        id: 'acct-main',
        label: 'Cloud Main',
        moneyType: 'investment',
        institution: 'Cloud Broker',
        country: 'Germany',
        group: 'Retirement',
        color: '#111',
        isPrimaryInvestment: true,
        order: 1,
      },
    ]);
    await saveHoldings([
      {
        isin: 'IE00B4L5Y983',
        name: 'Cloud World',
        shortName: 'CWLD',
        color: '#4a90d9',
        kind: 'fund',
        acc: true,
        active: true,
        assetClass: 'equity',
        region: 'global',
        foldInto: '',
        order: 1,
      },
    ]);
    await setSetting('costBasisMethod', 'fifo');
    await upsertSnapshot({ date: '2026-01', 'acct-main': 1000, notes: 'cloud' });
    await insertTransaction({
      id: 'tx-cloud',
      date: '2026-01-15',
      source: 'cloud',
      type: TxType.DEPOSIT,
      name: 'Cloud deposit',
      isin: '',
      shares: 0,
      price: 0,
      amount: 1000,
      fee: 0,
      tax: 0,
      currency: 'EUR',
      fxRate: 0,
    });
    const cloudData = exportDb();
    expect(cloudData).not.toBeNull();

    await saveAccounts([
      {
        id: 'acct-main',
        label: 'Local Main Edited',
        moneyType: 'investment',
        institution: 'Local Broker',
        country: 'Spain',
        group: 'Retirement',
        color: '#222',
        isPrimaryInvestment: true,
        order: 1,
      },
      {
        id: 'acct-local',
        label: 'Local Extra',
        moneyType: 'cash',
        institution: 'Local Bank',
        country: 'Spain',
        group: 'Emergency',
        color: '#333',
        isPrimaryInvestment: false,
        order: 2,
      },
    ]);
    await saveHoldings([
      {
        isin: 'IE00B4L5Y983',
        name: 'Local World Edited',
        shortName: 'LWLD',
        color: '#6aa3e8',
        kind: 'fund',
        acc: true,
        active: true,
        assetClass: 'equity',
        region: 'global',
        foldInto: '',
        order: 1,
        notes: 'local holding note',
      },
      {
        isin: 'IE00BKM4GZ66',
        name: 'Local EM',
        shortName: 'LEM',
        color: '#e8a838',
        kind: 'fund',
        acc: true,
        active: true,
        assetClass: 'equity',
        region: 'emerging',
        foldInto: '',
        order: 2,
      },
    ]);
    await setSetting('costBasisMethod', 'hifo');
    await upsertSnapshot({ date: '2026-02', 'acct-main': 1100, notes: 'local-only snapshot' });
    await insertTransaction({
      id: 'tx-local',
      date: '2026-02-15',
      source: 'local',
      type: TxType.DEPOSIT,
      name: 'Local deposit',
      isin: '',
      shares: 0,
      price: 0,
      amount: 200,
      fee: 0,
      tax: 0,
      currency: 'EUR',
      fxRate: 0,
    });

    await importDb(cloudData!);

    const accounts = await loadAccounts();
    const holdings = await loadHoldings();
    const settings = await loadSettings();
    const snapshots = await loadSnapshots();
    const txs = await loadTransactions();

    expect(accounts.find((a) => a.id === 'acct-main')?.label).toBe('Local Main Edited');
    expect(accounts.find((a) => a.id === 'acct-main')?.country).toBe('Spain');
    expect(accounts.find((a) => a.id === 'acct-main')?.group).toBe('Retirement');
    expect(accounts.find((a) => a.id === 'acct-local')?.group).toBe('Emergency');
    expect(accounts.some((a) => a.id === 'acct-local')).toBe(true);

    expect(holdings.find((h) => h.isin === 'IE00B4L5Y983')?.name).toBe('Local World Edited');
    expect(holdings.find((h) => h.isin === 'IE00B4L5Y983')?.notes).toBe('local holding note');
    expect(holdings.some((h) => h.isin === 'IE00BKM4GZ66')).toBe(true);
    expect(holdings.find((h) => h.isin === 'IE00B4L5Y983')?.notes).toBe('local holding note');

    expect(settings.costBasisMethod).toBe('hifo');

    expect(snapshots.some((s) => s.date === '2026-01')).toBe(true);
    expect(snapshots.some((s) => s.date === '2026-02')).toBe(true);

    expect(txs.some((t) => t.id === 'tx-cloud')).toBe(true);
    expect(txs.some((t) => t.id === 'tx-local')).toBe(true);
  });

  it('keeps local-only rows but not local config when preserveLocalConfig is false', async () => {
    await setSetting('costBasisMethod', 'fifo');
    await upsertSnapshot({ date: '2026-01', 'acct-main': 1000 });
    const cloudData = exportDb();

    await setSetting('costBasisMethod', 'hifo');
    await upsertSnapshot({ date: '2026-02', 'acct-main': 1100 });
    await importDb(cloudData!, { preserveLocalConfig: false });

    expect((await loadSettings()).costBasisMethod).toBe('fifo');
    expect((await loadSnapshots()).map((s) => s.date)).toEqual(['2026-01', '2026-02']);
  });

  it('gives goals saved before a start month the latest snapshot month', async () => {
    await upsertSnapshot({ date: '2026-11', 'acct-main': 1000 });
    await setSetting('goals', JSON.stringify([{ label: 'A' }, { label: 'B', since: '2025-01' }]));
    const db = await getDb();
    db.run("UPDATE meta SET value = '19' WHERE key = 'schema_version'");
    await persistDb(db);
    const old = idbStore.get('main.db')!;
    await destroyDb();
    idbStore.set('main.db', old);

    const migrated = await getDb();
    const [[value]] = migrated.exec("SELECT value FROM settings WHERE key = 'goals'")[0].values;
    expect(JSON.parse(String(value))).toEqual([
      { label: 'A', since: '2026-11' },
      { label: 'B', since: '2025-01' },
    ]);
  });

  it('persists applied schema migrations so later loads see the upgraded schema', async () => {
    const db = await getDb();
    db.run('ALTER TABLE accounts DROP COLUMN closed_periods_json');
    db.run('DROP TABLE holdings');
    db.run(OLD_HOLDINGS_TABLE);
    db.run("UPDATE meta SET value = '14' WHERE key = 'schema_version'");
    await persistDb(db);

    const oldSchema = idbStore.get('main.db');
    expect(oldSchema).toBeDefined();
    await destroyDb();
    idbStore.set('main.db', oldSchema!);

    const migratedDb = await getDb();
    expect(
      migratedDb.exec("SELECT value FROM meta WHERE key = 'schema_version'")[0].values[0][0],
    ).toBe(String(SCHEMA_VERSION));
    expect(
      migratedDb
        .exec('PRAGMA table_info(accounts)')[0]
        .values.some((row) => row[1] === 'closed_periods_json'),
    ).toBe(true);
    expect(Array.from(idbStore.get('main.db')!)).toEqual(Array.from(migratedDb.export()));
  });

  it('round-trips closure periods through config save, binary import and restore', async () => {
    const { saveAccountConfiguration, restoreAllData } = await import('../db');
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    await upsertSnapshot({ date: '2026-01', spain: 10000 });
    await upsertSnapshot({ date: '2026-02', spain: 0 });
    const accounts = [
      {
        id: 'spain',
        label: 'Spain',
        moneyType: 'investment',
        closedPeriods: [{ closedFromMonth: '2026-02' }],
      },
    ];
    await saveAccountConfiguration(accounts, { monthly_contrib_budget: '0' }, []);
    const data = exportDb()!;
    await importDb(data, { preserveLocalTransactions: false });
    expect((await loadAccounts())[0].closedPeriods).toEqual(accounts[0].closedPeriods);
    await restoreAllData({
      accounts,
      holdings: [],
      settings: {},
      snapshots: await loadSnapshots(),
      transactions: [],
    });
    expect((await loadAccounts())[0].closedPeriods).toEqual(accounts[0].closedPeriods);
  });

  it('protects closure evidence from snapshot deletion and residual values', async () => {
    const { saveAccountConfiguration, saveSnapshots } = await import('../db');
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    await upsertSnapshot({ date: '2026-02', spain: 0 });
    await saveAccountConfiguration(
      [
        {
          id: 'spain',
          label: 'Spain',
          moneyType: 'investment',
          closedPeriods: [{ closedFromMonth: '2026-02' }],
        },
      ],
      {},
      [],
    );
    await expect(saveSnapshots([])).rejects.toThrow('explicit zero');
    await expect(upsertSnapshot({ date: '2026-03', spain: 1 })).rejects.toThrow('nonzero');
    expect((await loadSnapshots()).length).toBe(1);
  });

  it('turns Trade Republic income stored before tax into the amount received', async () => {
    const db = await getDb();
    for (const [id, source, type, amount, tax] of [
      ['d', 'trade_republic', 'DIVIDEND', 0.32, -0.08],
      ['n', 'n26', 'INTEREST', 0.55, -0.2],
      ['s', 'trade_republic', 'SELL', 100, -5],
    ] as const) {
      db.run(
        'INSERT INTO transactions (id, date, source, type, amount, tax) VALUES (?, ?, ?, ?, ?, ?)',
        [id, '2025-06-24', source, type, amount, tax],
      );
    }
    db.run("UPDATE meta SET value = '18' WHERE key = 'schema_version'");
    const old = exportDb()!;
    await destroyDb();
    await importDb(old);
    const amounts = Object.fromEntries((await loadTransactions()).map((t) => [t.id, t.amount]));
    expect(amounts).toEqual({ d: 0.24, n: 0.55, s: 100 });
  });

  it('rejects future-schema database imports without swapping the live database', async () => {
    const db = await getDb();
    db.run("UPDATE meta SET value = '999' WHERE key = 'schema_version'");
    const future = exportDb()!;
    db.run("UPDATE meta SET value = '16' WHERE key = 'schema_version'");
    await expect(importDb(future)).rejects.toThrow('newer app');
    expect(
      (await getDb()).exec("SELECT value FROM meta WHERE key='schema_version'")[0].values[0][0],
    ).toBe('16');
  });

  it('keeps live and durable data unchanged when lifecycle persistence fails', async () => {
    const { saveAccountConfiguration } = await import('../db');
    await saveAccounts([
      { id: 'spain', label: 'Spain', moneyType: 'investment', isPrimaryInvestment: true },
    ]);
    await setSetting('monthly_contrib_budget', '500');
    await upsertSnapshot({ date: '2026-02', spain: 0 });
    const before = Array.from(idbStore.get('main.db')!);
    failNextWrite = true;
    await expect(
      saveAccountConfiguration(
        [
          {
            id: 'spain',
            label: 'Spain',
            moneyType: 'investment',
            closedPeriods: [{ closedFromMonth: '2026-02' }],
          },
        ],
        { monthly_contrib_budget: '0' },
        [],
      ),
    ).rejects.toThrow('Simulated storage failure');
    expect((await loadAccounts())[0].isPrimaryInvestment).toBe(true);
    expect((await loadAccounts())[0].closedPeriods).toBeUndefined();
    expect((await loadSettings()).monthly_contrib_budget).toBe('500');
    expect(Array.from(idbStore.get('main.db')!)).toEqual(before);
  });

  it('rejects a merged legacy snapshot after account-linked activation without replacing live data', async () => {
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    await setSetting('etf_valuation_schema', 'account-v1');
    const cloud = exportDb()!;
    const db = await getDb();
    db.run("DELETE FROM settings WHERE key='etf_valuation_schema'");
    db.run('INSERT INTO snapshots (date, values_json) VALUES (?, ?)', [
      '2026-01',
      JSON.stringify({ spain: 100, etf_IE00B4L5Y983: 100 }),
    ]);
    await expect(importDb(cloud, { preserveLocalConfig: false })).rejects.toThrow('legacy');
    expect((await loadSnapshots())[0].etf_IE00B4L5Y983).toBe(100);
    expect((await loadSettings()).etf_valuation_schema).toBeUndefined();
  });

  it('rejects legacy cloud replacement without changing live or durable data', async () => {
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    (await getDb()).run('INSERT INTO snapshots (date, values_json) VALUES (?, ?)', [
      '2026-01',
      JSON.stringify({ spain: 100, etf_IE00B4L5Y983: 100 }),
    ]);
    const legacy = exportDb()!;
    (await getDb()).run('DELETE FROM snapshots');
    await setSetting('etf_valuation_schema', 'account-v1');
    const before = Array.from(idbStore.get('main.db')!);
    await expect(
      importDb(legacy, { preserveLocalTransactions: false, preserveLocalConfig: false }),
    ).rejects.toThrow('no longer supported');
    expect((await loadSettings()).etf_valuation_schema).toBe('account-v1');
    expect(await loadSnapshots()).toEqual([]);
    expect(Array.from(idbStore.get('main.db')!)).toEqual(before);
  });

  it('rejects legacy snapshot writes, including explicit zero, without changing stored data', async () => {
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    await upsertSnapshot({ date: '2026-01', spain: 100, 'position:spain:IE00B4L5Y983': 80 });
    const before = Array.from(idbStore.get('main.db')!);
    for (const value of [0, 100]) {
      await expect(
        upsertSnapshot({ date: '2026-02', spain: 100, etf_IE00B4L5Y983: value }),
      ).rejects.toThrow('no longer supported');
    }
    expect(await loadSnapshots()).toHaveLength(1);
    expect(Array.from(idbStore.get('main.db')!)).toEqual(before);
  });

  it('rejects unsupported local data repeatedly without leaking the database or rewriting bytes', async () => {
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    (await getDb()).run('INSERT INTO snapshots (date, values_json) VALUES (?, ?)', [
      '2026-01',
      JSON.stringify({ spain: 100, etf_IE00B4L5Y983: 100 }),
    ]);
    const bytes = exportDb()!;
    await destroyDb();
    idbStore.set('main.db', bytes);
    await expect(getDb()).rejects.toThrow('no longer supported');
    await expect(getDb()).rejects.toThrow('no longer supported');
    expect(Array.from(idbStore.get('main.db')!)).toEqual(Array.from(bytes));
  });

  it('protects historical case-insensitive account balances from deletion', async () => {
    const { saveAccountConfiguration } = await import('../db');
    await saveAccounts([{ id: 'spain', label: 'Spain', moneyType: 'investment' }]);
    await upsertSnapshot({ date: '2026-01', SPAIN: 1000 });
    await expect(saveAccountConfiguration([], {}, [])).rejects.toThrow('financial history');
    expect((await loadAccounts())[0].id).toBe('spain');
  });

  it('migrates schema 17 holdings to kinds and keeps their data', async () => {
    const db = await getDb();
    db.run('DROP TABLE holdings');
    db.run(OLD_HOLDINGS_TABLE);
    db.run(
      `INSERT INTO holdings (isin, name, short_name, acc, asset_class, region, ter, "order") VALUES
       ('IE00B4L5Y983', 'World', 'WLD', 1, 'equity', 'global', 0.2, 0),
       ('IE00B579F325', 'Gold', 'GLD', 0, 'commodity', '', 0.12, 1),
       ('XF000BTC0017', 'Bitcoin', 'BTC', 0, 'crypto', '', 9, 2),
       ('IE00BAD', 'Odd', 'ODD', 1, 'fixed income', 'moon', 0, 3)`,
    );
    db.run("UPDATE meta SET value = '17' WHERE key = 'schema_version'");
    await persistDb(db);
    const old = idbStore.get('main.db')!;
    await destroyDb();
    idbStore.set('main.db', old);
    await getDb();
    const holdings = await loadHoldings();
    expect(holdings.map((h) => h.kind)).toEqual(['fund', 'etc', 'etc', 'fund']);
    expect(holdings[0]).toMatchObject({
      acc: true,
      assetClass: 'equity',
      region: 'global',
      ter: 0.2,
    });
    expect(holdings[1]).toMatchObject({ underlying: 'other_commodity', ter: 0.12 });
    expect(holdings[2]).toMatchObject({ underlying: 'crypto' });
    expect('ter' in holdings[2]).toBe(false);
    expect(holdings[3]).toMatchObject({ assetClass: 'other' });
    expect('region' in holdings[3]).toBe(false);
  });
});
