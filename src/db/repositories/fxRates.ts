/** CRUD for the `fx_rates` cache, keyed by (base, target, date). */

import { getDb, persistDb } from '../connection';
import type { FxRateRecord } from '../../types';

// ── Reads ──────────────────────────────────────────────────────────

/**
 * Look up a cached FX rate for the given base/target currency pair and date.
 * Returns `null` when no cache entry exists for the requested combination.
 */
export async function getRate(
  base: string,
  target: string,
  date: string,
): Promise<FxRateRecord | null> {
  const db = await getDb();
  const result = db.exec(
    'SELECT base, target, date, rate, effective_date, fetched_at FROM fx_rates WHERE base = ? AND target = ? AND date = ?',
    [base, target, date],
  );
  if (result.length === 0 || result[0].values.length === 0) return null;
  return rowToFxRateRecord(result[0].values[0]);
}

/** Bulk lookup of (base, target, date) triples. Missing pairs are absent, so callers can diff. */
export async function getRatesForPairs(
  pairs: Array<{ base: string; target: string; date: string }>,
): Promise<FxRateRecord[]> {
  if (pairs.length === 0) return [];
  const db = await getDb();

  const placeholders = pairs.map(() => '(?, ?, ?)').join(', ');
  const params = pairs.flatMap((p) => [p.base, p.target, p.date]);
  const result = db.exec(
    `SELECT base, target, date, rate, effective_date, fetched_at FROM fx_rates WHERE (base, target, date) IN (${placeholders})`,
    params,
  );
  if (result.length === 0) return [];
  return result[0].values.map(rowToFxRateRecord);
}

// ── Writes ─────────────────────────────────────────────────────────

/** Inserts or overwrites one rate by (base, target, date), which also refreshes stale entries. */
export async function upsertRate(record: FxRateRecord): Promise<void> {
  const db = await getDb();
  db.run(
    'INSERT OR REPLACE INTO fx_rates (base, target, date, rate, effective_date, fetched_at) VALUES (?, ?, ?, ?, ?, ?)',
    [record.base, record.target, record.date, record.rate, record.effectiveDate, record.fetchedAt],
  );
  await persistDb();
}

// ── Bulk restore (backup import) ───────────────────────────────────

/** Replaces the whole `fx_rates` table from a backup, inside the caller's transaction if there is one. */
export async function restoreAllFxRates(records: FxRateRecord[]): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(
    'INSERT INTO fx_rates (base, target, date, rate, effective_date, fetched_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  try {
    db.run('BEGIN');
    db.run('DELETE FROM fx_rates');
    for (const r of records) {
      stmt.run([r.base, r.target, r.date, r.rate, r.effectiveDate, r.fetchedAt]);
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

/** Load all cached FX rate records (for backup export). */
export async function loadAllFxRates(): Promise<FxRateRecord[]> {
  const db = await getDb();
  try {
    const result = db.exec(
      'SELECT base, target, date, rate, effective_date, fetched_at FROM fx_rates',
    );
    if (result.length === 0) return [];
    return result[0].values.map(rowToFxRateRecord);
  } catch (err) {
    if (String(err).includes('no such table: fx_rates')) return [];
    throw err;
  }
}

// ── Helpers ────────────────────────────────────────────────────────

function rowToFxRateRecord(row: unknown[]): FxRateRecord {
  return {
    base: String(row[0] ?? ''),
    target: String(row[1] ?? ''),
    date: String(row[2] ?? ''),
    rate: Number(row[3]) || 0,
    effectiveDate: String(row[4] ?? ''),
    fetchedAt: String(row[5] ?? ''),
  };
}
