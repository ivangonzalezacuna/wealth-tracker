import { getDb, persistDb } from '../connection';
import type { Snapshot } from '../../types';
import { readFinancialData, validateFinancialData } from '../accountData';

export async function loadSnapshots(): Promise<Snapshot[]> {
  const db = await getDb();
  const result = db.exec('SELECT date, values_json, notes FROM snapshots ORDER BY date ASC');
  if (result.length === 0) return [];
  return result[0].values.map(rowToSnapshot);
}

export async function upsertSnapshot(snap: Snapshot): Promise<void> {
  const db = await getDb();
  const data = readFinancialData(db);
  validateFinancialData({
    ...data,
    snapshots: [...data.snapshots.filter((s) => s.date !== snap.date), snap],
  });
  const { date, notes, ...values } = snap;
  const valuesJson = JSON.stringify(values);
  db.run('INSERT OR REPLACE INTO snapshots (date, values_json, notes) VALUES (?, ?, ?)', [
    date,
    valuesJson,
    notes || '',
  ]);
  await persistDb();
}

export async function saveSnapshots(snaps: Snapshot[]): Promise<void> {
  const db = await getDb();
  validateFinancialData({ ...readFinancialData(db), snapshots: snaps });
  const stmt = db.prepare('INSERT INTO snapshots (date, values_json, notes) VALUES (?, ?, ?)');
  try {
    db.run('BEGIN');
    db.run('DELETE FROM snapshots');
    for (const snap of snaps) {
      const { date, notes, ...values } = snap;
      stmt.run([date, JSON.stringify(values), notes || '']);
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

function rowToSnapshot(row: unknown[]): Snapshot {
  const date = String(row[0] ?? '');
  const notes = String(row[2] ?? '');
  let values: Record<string, number | string | undefined>;
  try {
    values = JSON.parse(String(row[1] ?? '{}'));
  } catch {
    console.warn('[snapshots] Failed to parse values JSON for date', date, '- treating as empty');
    values = {};
  }
  return { date, notes, ...values };
}
