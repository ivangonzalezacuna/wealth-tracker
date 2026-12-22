/**
 * Config repository - CRUD for accounts, holdings, and settings tables.
 * Mirrors the persistence API of the old store/config.ts module.
 */

import type { Database } from 'sql.js';
import { getDb, persistDb, atomicFinancialWrite } from '../connection';
import {
  ACCOUNT_COLUMNS,
  ACCOUNT_INSERT,
  accountValues,
  readAccount,
  readFinancialData,
  validateFinancialData,
  validateSettingsChange,
} from '../accountData';
import { holdingDetails, isHoldingKind, parseDetails } from '../../model/holdingKinds';
import type { Account, Holding, Settings, Snapshot, Transaction } from '../../types';
import { parseProperties, PROPERTIES_KEY } from '../../model/properties';

/** Load all accounts, sorted by order. */
export async function loadAccounts(): Promise<Account[]> {
  const db = await getDb();
  const result = db.exec(`SELECT ${ACCOUNT_COLUMNS} FROM accounts ORDER BY "order" ASC`);
  if (result.length === 0) return [];
  return result[0].values.map(readAccount);
}

/** Save accounts (full replace). */
export async function saveAccounts(accounts: Account[]): Promise<void> {
  const db = await getDb();
  validateFinancialData({ ...readFinancialData(db), accounts });
  const stmt = db.prepare(ACCOUNT_INSERT);
  try {
    db.run('BEGIN');
    db.run('DELETE FROM accounts');
    for (const a of accounts) {
      stmt.run(accountValues(a));
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  } finally {
    stmt.free();
  }
  await persistDb();
}

/** Load all holdings, sorted by order. */
export async function loadHoldings(): Promise<Holding[]> {
  const db = await getDb();
  const result = db.exec(
    'SELECT isin, name, short_name, color, kind, details, active, target_pct, fold_into, "order", notes FROM holdings ORDER BY "order" ASC',
  );
  if (result.length === 0) return [];
  return result[0].values.map(rowToHolding);
}

/** Save holdings (full replace). */
export async function saveHoldings(holdings: Holding[]): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(
    'INSERT INTO holdings (isin, name, short_name, color, kind, details, active, target_pct, fold_into, "order", notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  try {
    db.run('BEGIN');
    db.run('DELETE FROM holdings');
    for (const h of holdings) {
      stmt.run([
        h.isin,
        h.name || '',
        h.shortName || '',
        h.color || '',
        h.kind,
        JSON.stringify(holdingDetails(h)),
        h.active ? 1 : 0,
        h.targetPct ?? 0,
        h.foldInto || '',
        h.order ?? 0,
        h.notes || '',
      ]);
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  } finally {
    stmt.free();
  }
  await persistDb();
}

/** Load all settings as a key-value object. */
export async function loadSettings(): Promise<Settings> {
  const db = await getDb();
  const result = db.exec('SELECT key, value FROM settings');
  if (result.length === 0) return {};
  const settings: Settings = {};
  for (const row of result[0].values) {
    settings[String(row[0])] = String(row[1] ?? '');
  }
  return settings;
}

/** Set a single setting. */
export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  const current = readFinancialData(db);
  validateSettingsChange(current, { ...current.settings, [key]: value });
  db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
  await persistDb();
}

/** Delete a single setting. */
export async function deleteSetting(key: string): Promise<void> {
  const db = await getDb();
  const current = readFinancialData(db);
  const settings = { ...current.settings };
  delete settings[key];
  validateSettingsChange(current, settings);
  db.run('DELETE FROM settings WHERE key = ?', [key]);
  await persistDb();
}

/** Full replace of all settings (backup restore). */
export async function replaceAllSettings(settings: Settings): Promise<void> {
  const db = await getDb();
  validateSettingsChange(readFinancialData(db), settings);
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
  try {
    db.run('BEGIN');
    db.run('DELETE FROM settings');
    for (const [k, v] of Object.entries(settings)) {
      if (v !== null && v !== undefined) {
        stmt.run([k, String(v)]);
      }
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  } finally {
    stmt.free();
  }
  await persistDb();
}

/** Replaces all five data tables in one SQLite transaction. The caller refreshes caches and sync. */
export async function restoreAllData(data: {
  accounts: Account[];
  holdings: Holding[];
  settings: Settings;
  snapshots: Snapshot[];
  transactions: Transaction[];
}): Promise<void> {
  parseProperties(data.settings[PROPERTIES_KEY]);
  validateFinancialData(data);
  await atomicFinancialWrite((db) => {
    const accountStmt = db.prepare(ACCOUNT_INSERT);
    const holdingStmt = db.prepare(
      'INSERT INTO holdings (isin, name, short_name, color, kind, details, active, target_pct, fold_into, "order", notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const settingsStmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    const snapshotStmt = db.prepare(
      'INSERT INTO snapshots (date, values_json, notes) VALUES (?, ?, ?)',
    );
    const txStmt = db.prepare(
      'INSERT INTO transactions (id, date, source, type, name, isin, shares, price, amount, fee, tax, currency, fx_rate, note, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );

    try {
      db.run('BEGIN');

      db.run('DELETE FROM accounts');
      for (const a of data.accounts) {
        accountStmt.run(accountValues(a));
      }

      db.run('DELETE FROM holdings');
      for (const h of data.holdings) {
        holdingStmt.run([
          h.isin,
          h.name || '',
          h.shortName || '',
          h.color || '',
          h.kind,
          JSON.stringify(holdingDetails(h)),
          h.active ? 1 : 0,
          h.targetPct ?? 0,
          h.foldInto || '',
          h.order ?? 0,
          h.notes || '',
        ]);
      }

      db.run('DELETE FROM settings');
      for (const [k, v] of Object.entries(data.settings)) {
        if (v !== null && v !== undefined) {
          settingsStmt.run([k, String(v)]);
        }
      }

      db.run('DELETE FROM snapshots');
      for (const snap of data.snapshots) {
        const { date, notes, ...values } = snap;
        snapshotStmt.run([date, JSON.stringify(values), notes || '']);
      }

      db.run('DELETE FROM transactions');
      for (const t of data.transactions) {
        txStmt.run([
          t.id,
          t.date,
          t.source || '',
          t.type,
          t.name,
          t.isin || '',
          t.shares,
          t.price,
          t.amount,
          t.fee || 0,
          t.tax || 0,
          t.currency || 'EUR',
          t.fxRate || 0,
          t.note || '',
          t.category || '',
        ]);
      }

      db.run('COMMIT');
    } catch (err) {
      db.run('ROLLBACK');
      throw err;
    } finally {
      accountStmt.free();
      holdingStmt.free();
      settingsStmt.free();
      snapshotStmt.free();
      txStmt.free();
    }
  });
}

export interface NewHistoryRow {
  entity: string;
  summary: string;
}

export function insertHistoryRows(db: Database, rows: NewHistoryRow[]): void {
  const timestamp = new Date().toISOString();
  // Newest first on screen, so the first change of a save is inserted last.
  for (const { entity, summary } of [...rows].reverse())
    db.run('INSERT INTO config_history (timestamp, source, entity, summary) VALUES (?, ?, ?, ?)', [
      timestamp,
      'web',
      entity,
      summary,
    ]);
}

/** Append change history rows. */
export async function logConfigChanges(rows: NewHistoryRow[]): Promise<void> {
  if (!rows.length) return;
  insertHistoryRows(await getDb(), rows);
  await persistDb();
}

export interface ConfigHistoryEntry {
  id: number;
  timestamp: string;
  source: string;
  entity: string;
  summary: string;
}

/** Load the most recent N config history entries, newest first. */
export async function loadConfigHistory(limit = 500): Promise<ConfigHistoryEntry[]> {
  const db = await getDb();
  const result = db.exec(
    'SELECT id, timestamp, source, entity, summary FROM config_history ORDER BY id DESC LIMIT ?',
    [limit],
  );
  if (result.length === 0) return [];
  return result[0].values.map((row) => ({
    id: Number(row[0]),
    timestamp: String(row[1] ?? ''),
    source: String(row[2] ?? ''),
    entity: String(row[3] ?? ''),
    summary: String(row[4] ?? ''),
  }));
}

function rowToHolding(row: unknown[]): Holding {
  const isin = String(row[0] ?? '');
  const kind = row[4];
  let details: Record<string, unknown> | null = null;
  try {
    details = isHoldingKind(kind) ? parseDetails(kind, JSON.parse(String(row[5]))) : null;
  } catch {
    // Falls through to the error below.
  }
  if (!details || !isHoldingKind(kind)) {
    throw new Error(`The holding "${isin}" is stored with invalid data. Restore a backup.`);
  }
  const targetPct = Number(row[7]) || 0;
  const notes = String(row[10] ?? '');
  return {
    isin,
    name: String(row[1] ?? ''),
    shortName: String(row[2] ?? ''),
    color: String(row[3] ?? ''),
    kind,
    ...details,
    active: row[6] === 1 || row[6] === '1',
    ...(targetPct > 0 ? { targetPct } : {}),
    foldInto: String(row[8] ?? ''),
    order: Number(row[9]) || 0,
    ...(notes ? { notes } : {}),
  } as Holding;
}
