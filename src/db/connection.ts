/** sql.js SQLite singleton, saved to IndexedDB after every write. Migrates on open. */

import initSqlJs, { type Database } from 'sql.js';
import sqlWasmBrowserUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { SCHEMA_VERSION, SCHEMA_DDL } from './schema';
import { MIGRATIONS } from './migrations';
import { IDB_DB_NAME, IDB_KEY, IDB_STORE } from './idbLocation';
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

// Promise chain serializing concurrent IDB writes (see persistDb).
let _persistChain: Promise<void> = Promise.resolve();

/** Get (or lazily create) the sql.js SQL engine. */
function getSqlJs(): ReturnType<typeof initSqlJs> {
  if (!_sqlPromise) {
    const attempt = initSqlJs({
      // Use Vite-managed asset URL so JS and WASM always resolve from the same package version.
      locateFile: () => sqlWasmBrowserUrl,
      // Use SQLite's native math functions; the legacy sql.js extension functions are deprecated.
      useOldExtensionFunctions: false,
    });
    _sqlPromise = attempt;
    // Don't cache a failed load: the next call tries again.
    attempt.catch(() => {
      if (_sqlPromise === attempt) _sqlPromise = null;
    });
  }
  return _sqlPromise;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(): Promise<Uint8Array | null> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(IDB_KEY);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbSet(data: Uint8Array): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    store.put(data, IDB_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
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

/**
 * Open (or create) the database. Idempotent - returns the same instance
 * on repeated calls within a session; concurrent callers share one open.
 */
export function getDb(): Promise<Database> {
  if (_db) return Promise.resolve(_db);
  _openPromise ??= openDatabase().finally(() => {
    _openPromise = null;
  });
  return _openPromise;
}

/** Builds the handle locally and publishes it as _db only once it is fully open. */
async function openDatabase(): Promise<Database> {
  const SQL = await getSqlJs();
  const existing = await idbGet();
  const db = existing ? new SQL.Database(existing) : new SQL.Database();

  try {
    if (existing) {
      const currentVersion = getDbVersion(db);
      if (currentVersion > SCHEMA_VERSION) {
        throw new Error('This database needs a newer app version. Update before opening it.');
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

/** Apply migrations from currentVersion+1 up to SCHEMA_VERSION. */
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

/** Persists a database state to IndexedDB. Calls are serialized so writers never race. */
export function persistDb(db: Database | null = _db): Promise<void> {
  if (!db) return Promise.resolve();
  // Capture the db reference now; the export happens when the slot opens.
  const capture = db;
  const slot = _persistChain.then(() => {
    const data = capture.export();
    return idbSet(data);
  });
  // Advance the chain regardless of success/failure so later callers are
  // never blocked by a transient error in an earlier slot.
  _persistChain = slot.then(
    () => {},
    () => {},
  );
  return slot;
}

/**
 * Export the full database as a Uint8Array (for Drive AppData upload).
 */
export function exportDb(): Uint8Array | null {
  if (!_db) return null;
  return _db.export();
}

const ATOMIC_WRITE_ATTEMPTS = 5;

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/**
 * Stage multi-table edits so failed persistence cannot change the live database. If the live
 * database changed while the copy was saving, the edit is redone on top of it, so the action
 * must be safe to run more than once.
 */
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
  throw new Error('The database kept changing while saving. Try again.');
}

function assertCurrentSchema(db: Database): void {
  const currentVersion = getDbVersion(db);
  if (currentVersion > SCHEMA_VERSION)
    throw new Error('This database needs a newer app version. Update before importing it.');
  if (currentVersion < SCHEMA_VERSION) applyMigrations(db, currentVersion);
}

export interface DbSummary {
  month: string | null;
  netWorth: number;
  snapshots: number;
  transactions: number;
}

/** Headline figures of a database file, read from a temporary copy. */
export async function summarizeDb(data: Uint8Array): Promise<DbSummary> {
  const SQL = await getSqlJs();
  const db = new SQL.Database(data);
  try {
    assertCurrentSchema(db);
    const { accounts, snapshots } = readFinancialData(db);
    const latest = snapshots.at(-1);
    return {
      month: latest?.date ?? null,
      netWorth: latest ? snapTotal(latest, accounts) : 0,
      snapshots: snapshots.length,
      transactions: Number(db.exec('SELECT COUNT(*) FROM transactions')[0].values[0][0]),
    };
  } finally {
    db.close();
  }
}

/**
 * Replaces the local database with a downloaded copy, merging local-only rows back unless
 * disabled. The old database stays open until every step succeeds.
 */
export async function importDb(
  data: Uint8Array,
  opts: { preserveLocalTransactions?: boolean; preserveLocalConfig?: boolean } = {},
): Promise<void> {
  // Wait for an open in progress so its local rows are merged back; a failed open is ignored.
  if (_openPromise) await _openPromise.catch(() => undefined);
  const SQL = await getSqlJs();
  const previousDb = _db;
  const preserveLocalTransactions = opts.preserveLocalTransactions !== false;
  const preserveLocalConfig = preserveLocalTransactions && opts.preserveLocalConfig !== false;

  // Snapshot all local rows before replacing so we can merge them back into
  // the newly imported cloud DB, preserving any offline edits.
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

  let newDb: Database | null = null;
  try {
    newDb = new SQL.Database(data);

    assertCurrentSchema(newDb);

    // Merge back local rows that the cloud copy doesn't have or is outdated on.
    if (localTxRows.length > 0) mergeLocalTransactions(newDb, localTxRows);
    if (localAccountRows.length > 0) mergeLocalAccounts(newDb, localAccountRows);
    if (localHoldingRows.length > 0) mergeLocalHoldings(newDb, localHoldingRows);
    if (localSnapshotRows.length > 0) mergeLocalSnapshots(newDb, localSnapshotRows);
    if (localSettingRows.length > 0) mergeLocalSettings(newDb, localSettingRows);

    validateFinancialData(readFinancialData(newDb));
    // Persist the imported DB before swapping it into the live singleton.
    await persistDb(newDb);

    // All steps succeeded: swap the singleton.
    _db = newDb;
    previousDb?.close();
    newDb = null;
  } catch (err) {
    // Discard the failed new database; _db keeps pointing at the previous one.
    try {
      newDb?.close();
    } catch {
      /* ignore secondary close error */
    }
    throw err;
  }
}

/**
 * Read all transaction rows from a database as raw arrays (for re-insertion).
 */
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
    'SELECT isin, name, short_name, color, acc, active, target_pct, asset_class, region, fold_into, "order", ter, notes FROM holdings ORDER BY rowid ASC',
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

/** Re-inserts local-only transactions into the freshly imported cloud DB, skipping rows already there. */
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
    'INSERT INTO holdings (isin, name, short_name, color, acc, active, target_pct, asset_class, region, fold_into, "order", ter, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(isin) DO UPDATE SET name=excluded.name, short_name=excluded.short_name, color=excluded.color, acc=excluded.acc, active=excluded.active, target_pct=excluded.target_pct, asset_class=excluded.asset_class, region=excluded.region, fold_into=excluded.fold_into, "order"=excluded."order", ter=excluded.ter, notes=excluded.notes',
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

/**
 * Completely destroy the local database (factory reset).
 */
export async function destroyDb(): Promise<void> {
  // Wait for an open in progress so it cannot publish a handle to the deleted data.
  if (_openPromise) await _openPromise.catch(() => undefined);
  if (_db) {
    _db.close();
    _db = null;
  }
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    store.delete(IDB_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
