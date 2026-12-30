import { t } from '../i18n';

import initSqlJs, { type Database } from 'sql.js';
import sqlWasmBrowserUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { SCHEMA_VERSION, SCHEMA_DDL } from './schema';
import { MIGRATIONS } from './migrations';
import { IDB_KEY, IDB_STORE } from './idbLocation';
import { markTakenOver, openIdb, OWNER_KEY, tabId } from './tabOwner';
import {
  ACCOUNT_COLUMNS,
  ACCOUNT_INSERT,
  readFinancialData,
  validateFinancialData,
} from './accountData';
import { snapTotal } from '../utils';

let _db: Database | null = null;
let _sqlPromise: ReturnType<typeof initSqlJs> | null = null;
let _openPromise: Promise<Database> | null = null;

let _persistChain: Promise<void> = Promise.resolve();

function getSqlJs(): ReturnType<typeof initSqlJs> {
  if (!_sqlPromise) {
    const attempt = initSqlJs({
      locateFile: () => sqlWasmBrowserUrl,
      useOldExtensionFunctions: false,
    });
    _sqlPromise = attempt;
    attempt.catch(() => {
      if (_sqlPromise === attempt) _sqlPromise = null;
    });
  }
  return _sqlPromise;
}

async function idbGet<T = Uint8Array>(key: string = IDB_KEY): Promise<T | null> {
  // Reading before the claim is stored could miss the previous tab's last write.
  await tabId();
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

/** The owner is read in the writing transaction, so a taken over tab cannot slip in. */
async function idbWrite(write: (store: IDBObjectStore) => void): Promise<void> {
  const id = await tabId();
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    // Failed writes abort too. Only the abort below comes without an error.
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error(t.misc.openElsewhere));
    };
    if (!id) return write(store);
    const owner = store.get(OWNER_KEY);
    owner.onsuccess = () => {
      if (owner.result === id) return write(store);
      markTakenOver();
      tx.abort();
    };
  });
}

function idbSet(data: unknown, key: string = IDB_KEY): Promise<void> {
  return idbWrite((store) => store.put(data, key));
}

let _onNewerData: (() => void) | null = null;

/** Called when a database turns out to be from a newer app than this one. */
export function onNewerData(fn: () => void): void {
  _onNewerData = fn;
}

export class NewerDataError extends Error {}

function newerDataError(message: string): NewerDataError {
  _onNewerData?.();
  return new NewerDataError(message);
}

function getDbVersion(db: Database): number {
  const result = db.exec("SELECT value FROM meta WHERE key = 'schema_version'");
  if (result.length === 0 || result[0].values.length === 0) return 0;
  return parseInt(String(result[0].values[0][0]), 10) || 0;
}

function setDbVersion(db: Database, version: number): void {
  db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)", [
    String(version),
  ]);
}

export function getDb(): Promise<Database> {
  if (_db) return Promise.resolve(_db);
  _openPromise ??= openDatabase().finally(() => {
    _openPromise = null;
  });
  return _openPromise;
}

/** Published only once fully open. */
async function openDatabase(): Promise<Database> {
  const SQL = await getSqlJs();
  const existing = await idbGet();
  const db = existing ? new SQL.Database(existing) : new SQL.Database();

  try {
    if (existing) {
      const currentVersion = getDbVersion(db);
      if (currentVersion > SCHEMA_VERSION) {
        throw newerDataError(t.misc.newerToOpen);
      }
      if (currentVersion < SCHEMA_VERSION) applyMigrations(db, currentVersion);
      validateFinancialData(readFinancialData(db));
      if (currentVersion < SCHEMA_VERSION) await persistDb(db);
    } else {
      for (const stmt of SCHEMA_DDL) {
        db.run(stmt);
      }
      setDbVersion(db, SCHEMA_VERSION);
      await persistDb(db);
    }
  } catch (error) {
    db.close();
    throw error;
  }

  _db = db;
  return db;
}

function applyMigrations(db: Database, currentVersion: number): void {
  for (let v = currentVersion + 1; v <= SCHEMA_VERSION; v++) {
    const stmts = MIGRATIONS[v];
    if (!stmts || stmts.length === 0) continue;
    db.run('BEGIN');
    try {
      for (const stmt of stmts) {
        db.run(stmt);
      }
      setDbVersion(db, v);
      db.run('COMMIT');
    } catch (err) {
      db.run('ROLLBACK');
      throw err;
    }
  }
}

export function persistDb(db: Database | null = _db): Promise<void> {
  if (!db) return Promise.resolve();
  const capture = db;
  const slot = _persistChain.then(() => {
    const data = capture.export();
    return idbSet(data);
  });
  _persistChain = slot.then(
    () => {},
    () => {},
  );
  return slot;
}

const SYNCED_KEY = 'synced-copy';

export interface SyncedCopy {
  version: string;
  data: Uint8Array;
}

/** What Drive held at the last sync: the common ancestor for a merge. */
export function saveSyncedCopy(data: Uint8Array, version: string): Promise<void> {
  return idbSet({ version, data } satisfies SyncedCopy, SYNCED_KEY);
}

export function loadSyncedCopy(): Promise<SyncedCopy | null> {
  return idbGet<SyncedCopy>(SYNCED_KEY);
}

/** A private handle on a database copy, migrated to the current schema. */
export async function openCopy(data: Uint8Array): Promise<Database> {
  const SQL = await getSqlJs();
  const db = new SQL.Database(data);
  try {
    assertCurrentSchema(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

export function exportDb(): Uint8Array | null {
  if (!_db) return null;
  return _db.export();
}

const ATOMIC_WRITE_ATTEMPTS = 5;

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** May rerun the action on top of concurrent changes, so it must be idempotent. */
export async function atomicFinancialWrite(action: (db: Database) => void): Promise<void> {
  await getDb();
  const SQL = await getSqlJs();
  for (let attempt = 0; attempt < ATOMIC_WRITE_ATTEMPTS; attempt++) {
    const previous = _db ?? (await getDb());
    const base = previous.export();
    const staged = new SQL.Database(base);
    try {
      action(staged);
      validateFinancialData(readFinancialData(staged));
      await persistDb(staged);
    } catch (error) {
      staged.close();
      throw error;
    }
    if (_db === previous && sameBytes(previous.export(), base)) {
      _db = staged;
      previous.close();
      return;
    }
    staged.close();
  }
  throw new Error(t.misc.keptChanging);
}

function assertCurrentSchema(db: Database): void {
  const currentVersion = getDbVersion(db);
  if (currentVersion > SCHEMA_VERSION) throw newerDataError(t.misc.newerToImport);
  if (currentVersion < SCHEMA_VERSION) applyMigrations(db, currentVersion);
}

/** Stops an upload from replacing data that a newer app wrote. Unreadable files pass. */
export async function assertNotNewer(data: Uint8Array): Promise<void> {
  const SQL = await getSqlJs();
  const db = new SQL.Database(data);
  let version = 0;
  try {
    version = getDbVersion(db);
  } catch {
  } finally {
    db.close();
  }
  if (version > SCHEMA_VERSION) throw newerDataError(t.misc.newerOnDrive);
}

export const RESET_KEY = 'reset:id';

function readResetId(db: Database): string {
  return String(
    db.exec('SELECT value FROM meta WHERE key = ?', [RESET_KEY])[0]?.values[0][0] ?? '',
  );
}

/** The id tells other devices to drop their rows instead of merging them. */
export async function buildEmptyDb(resetId: string): Promise<Uint8Array> {
  const SQL = await getSqlJs();
  const db = new SQL.Database();
  try {
    for (const stmt of SCHEMA_DDL) db.run(stmt);
    setDbVersion(db, SCHEMA_VERSION);
    db.run('INSERT INTO meta (key, value) VALUES (?, ?)', [RESET_KEY, resetId]);
    return db.export();
  } finally {
    db.close();
  }
}

/** The reset id in `data` that this device has not applied yet, or ''. */
export async function unseenResetId(data: Uint8Array): Promise<string> {
  const SQL = await getSqlJs();
  const incoming = new SQL.Database(data);
  try {
    const id = readResetId(incoming);
    return id && id !== readResetId(await getDb()) ? id : '';
  } finally {
    incoming.close();
  }
}

export interface DbSummary {
  resetId: string;
  month: string | null;
  netWorth: number;
  snapshots: number;
  transactions: number;
}

export async function summarizeDb(data: Uint8Array): Promise<DbSummary> {
  const SQL = await getSqlJs();
  const db = new SQL.Database(data);
  try {
    assertCurrentSchema(db);
    const { accounts, snapshots } = readFinancialData(db);
    const latest = snapshots.at(-1);
    return {
      resetId: readResetId(db),
      month: latest?.date ?? null,
      netWorth: latest ? snapTotal(latest, accounts) : 0,
      snapshots: snapshots.length,
      transactions: Number(db.exec('SELECT COUNT(*) FROM transactions')[0].values[0][0]),
    };
  } finally {
    db.close();
  }
}

/** The old database stays open until every step succeeds. */
export async function importDb(
  data: Uint8Array,
  opts: {
    preserveLocalTransactions?: boolean;
    preserveLocalConfig?: boolean;
    /** Local settings to keep where the new copy has none. */
    keepSettings?: string[];
  } = {},
): Promise<number> {
  // So local rows are merged back.
  if (_openPromise) await _openPromise.catch(() => undefined);
  const SQL = await getSqlJs();
  const previousDb = _db;
  const preserveLocalTransactions = opts.preserveLocalTransactions !== false;
  const preserveLocalConfig = preserveLocalTransactions && opts.preserveLocalConfig !== false;

  let localTxRows: unknown[][] = [];
  let localAccountRows: unknown[][] = [];
  let localHoldingRows: unknown[][] = [];
  let localSnapshotRows: unknown[][] = [];
  let localSettingRows: unknown[][] = [];
  if (preserveLocalTransactions && previousDb) {
    localTxRows = getLocalTransactionRows(previousDb);
    localSnapshotRows = getLocalSnapshotRows(previousDb);
  }
  if (preserveLocalConfig && previousDb) {
    localAccountRows = getLocalAccountRows(previousDb);
    localHoldingRows = getLocalHoldingRows(previousDb);
    localSettingRows = getLocalSettingRows(previousDb);
  }

  const keptRows =
    opts.keepSettings?.length && previousDb
      ? getLocalSettingRows(previousDb).filter(([key]) => opts.keepSettings!.includes(String(key)))
      : [];

  let newDb: Database | null = null;
  let kept = 0;
  try {
    newDb = new SQL.Database(data);

    assertCurrentSchema(newDb);

    if (localTxRows.length > 0) mergeLocalTransactions(newDb, localTxRows);
    if (localAccountRows.length > 0) mergeLocalAccounts(newDb, localAccountRows);
    if (localHoldingRows.length > 0) mergeLocalHoldings(newDb, localHoldingRows);
    if (localSnapshotRows.length > 0) mergeLocalSnapshots(newDb, localSnapshotRows);
    if (localSettingRows.length > 0) mergeLocalSettings(newDb, localSettingRows);
    for (const row of keptRows) {
      newDb.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', row as string[]);
      kept += newDb.getRowsModified();
    }

    validateFinancialData(readFinancialData(newDb));
    await persistDb(newDb);

    _db = newDb;
    previousDb?.close();
    newDb = null;
    return kept;
  } catch (err) {
    try {
      newDb?.close();
    } catch {}
    throw err;
  }
}

function getLocalTransactionRows(db: Database): unknown[][] {
  const result = db.exec(
    'SELECT id, date, source, type, name, isin, shares, price, amount, fee, tax, currency, fx_rate, note, category FROM transactions ORDER BY date ASC, rowid ASC',
  );
  if (result.length === 0) return [];
  return result[0].values;
}

function getLocalAccountRows(db: Database): unknown[][] {
  const result = db.exec(`SELECT ${ACCOUNT_COLUMNS} FROM accounts ORDER BY rowid ASC`);
  if (result.length === 0) return [];
  return result[0].values;
}

function getLocalHoldingRows(db: Database): unknown[][] {
  const result = db.exec(
    'SELECT isin, name, short_name, color, kind, details, active, target_pct, fold_into, "order", notes FROM holdings ORDER BY rowid ASC',
  );
  if (result.length === 0) return [];
  return result[0].values;
}

function getLocalSnapshotRows(db: Database): unknown[][] {
  const result = db.exec(
    'SELECT date, values_json, notes FROM snapshots ORDER BY date ASC, rowid ASC',
  );
  if (result.length === 0) return [];
  return result[0].values;
}

function getLocalSettingRows(db: Database): unknown[][] {
  const result = db.exec('SELECT key, value FROM settings ORDER BY rowid ASC');
  if (result.length === 0) return [];
  return result[0].values;
}

function mergeLocalTransactions(db: Database, rows: unknown[][]): void {
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO transactions (id, date, source, type, name, isin, shares, price, amount, fee, tax, currency, fx_rate, note, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const row of rows) {
    stmt.run(row as (string | number | null)[]);
  }
  stmt.free();
}

function mergeLocalAccounts(db: Database, rows: unknown[][]): void {
  const stmt = db.prepare(
    `${ACCOUNT_INSERT} ON CONFLICT(id) DO UPDATE SET money_type=excluded.money_type, institution=excluded.institution, country=excluded.country, "group"=excluded."group", label=excluded.label, color=excluded.color, is_primary_investment=excluded.is_primary_investment, "order"=excluded."order", annual_return_pct=excluded.annual_return_pct, contrib_amount=excluded.contrib_amount, contrib_interval=excluded.contrib_interval, locked=excluded.locked, locked_until=excluded.locked_until, extra_contrib=excluded.extra_contrib, currency=excluded.currency, closed_periods_json=excluded.closed_periods_json`,
  );
  for (const row of rows) {
    stmt.run(row as (string | number | null)[]);
  }
  stmt.free();
}

function mergeLocalHoldings(db: Database, rows: unknown[][]): void {
  const stmt = db.prepare(
    'INSERT INTO holdings (isin, name, short_name, color, kind, details, active, target_pct, fold_into, "order", notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(isin) DO UPDATE SET name=excluded.name, short_name=excluded.short_name, color=excluded.color, kind=excluded.kind, details=excluded.details, active=excluded.active, target_pct=excluded.target_pct, fold_into=excluded.fold_into, "order"=excluded."order", notes=excluded.notes',
  );
  for (const row of rows) {
    stmt.run(row as (string | number | null)[]);
  }
  stmt.free();
}

function mergeLocalSnapshots(db: Database, rows: unknown[][]): void {
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO snapshots (date, values_json, notes) VALUES (?, ?, ?)',
  );
  for (const row of rows) {
    stmt.run(row as (string | number | null)[]);
  }
  stmt.free();
}

function mergeLocalSettings(db: Database, rows: unknown[][]): void {
  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
  );
  for (const row of rows) {
    stmt.run(row as (string | number | null)[]);
  }
  stmt.free();
}

const POINT_QUEUE_KEY = 'restore-queue';

export async function loadPointQueue<T>(): Promise<T[]> {
  return (await idbGet<T[]>(POINT_QUEUE_KEY)) ?? [];
}

/** Read and write share one transaction, so entries added meanwhile are kept. */
export function updatePointQueue<T>(change: (queue: T[]) => T[]): Promise<void> {
  return idbWrite((store) => {
    const request = store.get(POINT_QUEUE_KEY);
    request.onsuccess = () => store.put(change(request.result ?? []), POINT_QUEUE_KEY);
  });
}

export async function currentResetId(): Promise<string> {
  return readResetId(await getDb());
}

/** Settings the app writes by itself, which is no change to the person's data. */
const OWN_SETTINGS = "'last_backup_at', 'ui_collapse_state'";

export const AREAS = ['accounts', 'holdings', 'snapshots', 'transactions', 'settings'] as const;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Reads without migrating, so a copy from a newer version can still be kept. */
export async function inspectCopy(data: Uint8Array) {
  const SQL = await getSqlJs();
  const db = new SQL.Database(data);
  try {
    const count = (from: string) => Number(db.exec(`SELECT COUNT(*) FROM ${from}`)[0].values[0][0]);
    const transactions = count('transactions');
    const snapshots = count('snapshots');
    const rest = count('accounts') + count('holdings') + count("settings WHERE key = 'properties'");
    // One short hash per area, in any row order. Bookkeeping and caches are left out.
    const parts = await Promise.all(
      AREAS.map(async (area) => {
        const where = area === 'settings' ? ` WHERE key NOT IN (${OWN_SETTINGS})` : '';
        const found = db.exec(`SELECT * FROM ${area}${where}`)[0]?.values ?? [];
        const sorted = found.map((row) => JSON.stringify(row)).sort();
        return (await sha256(sorted.join())).slice(0, 16);
      }),
    );
    return {
      parts: parts.join(),
      accounts: count('accounts'),
      holdings: count('holdings'),
      resetId: readResetId(db),
      schema: getDbVersion(db),
      transactions,
      snapshots,
      empty: !(transactions + snapshots + rest),
    };
  } finally {
    db.close();
  }
}

export async function destroyDb(): Promise<void> {
  // So no handle to deleted data gets published.
  if (_openPromise) await _openPromise.catch(() => undefined);
  if (_db) {
    _db.close();
    _db = null;
  }
  await idbWrite((store) => {
    store.delete(IDB_KEY);
    store.delete(SYNCED_KEY);
    store.delete(POINT_QUEUE_KEY);
  });
}
