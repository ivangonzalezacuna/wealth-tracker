import { ACCOUNT_COLUMNS, accountValues, readAccount } from '../db/accountData';
import { HOLDING_COLUMNS, holdingValues, rowToHolding } from '../db/repositories/config';
import type { Account, Holding, Snapshot, Transaction } from '../types';
import type { Fields, Rows } from './merge';

/** App objects in the row shape sync compares, so a draft can be merged like a second device. */

const columnNames = (columns: string): string[] =>
  columns.split(',').map((c) => c.trim().replaceAll('"', ''));

const ACCOUNT_FIELDS = columnNames(ACCOUNT_COLUMNS);
const HOLDING_FIELDS = columnNames(HOLDING_COLUMNS);

export function toRows(table: string, entries: [string, Fields][]): Rows {
  return new Map(entries.map(([key, fields]) => [`${table}\u0000${key}`, { table, key, fields }]));
}

const named = (names: string[], values: unknown[]): Fields =>
  Object.fromEntries(names.slice(1).map((name, i) => [name, values[i + 1]]));

const unnamed = (names: string[], key: string, fields: Fields): unknown[] =>
  names.map((name, i) => (i ? fields[name] : key));

export function accountRows(accounts: Account[]): Rows {
  return toRows(
    'accounts',
    accounts.map((a) => [a.id!, named(ACCOUNT_FIELDS, accountValues(a))]),
  );
}

export function rowsToAccounts(rows: Rows): Account[] {
  return [...rows.values()]
    .map(({ key, fields }) => readAccount(unnamed(ACCOUNT_FIELDS, key, fields)))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function holdingRows(holdings: Holding[]): Rows {
  return toRows(
    'holdings',
    holdings.map((h) => [h.isin, named(HOLDING_FIELDS, holdingValues(h))]),
  );
}

export function rowsToHoldings(rows: Rows): Holding[] {
  return [...rows.values()]
    .map(({ key, fields }) => rowToHolding(unnamed(HOLDING_FIELDS, key, fields)))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function snapshotFields(snapshot: Snapshot): Fields {
  const { date: _, notes, ...values } = snapshot;
  return { ...values, notes: String(notes ?? '') };
}

export function snapshotRows(date: string, snapshot: Snapshot | undefined): Rows {
  return toRows('snapshots', snapshot ? [[date, snapshotFields(snapshot)]] : []);
}

export function rowsToSnapshot(date: string, rows: Rows): Snapshot | undefined {
  const row = rows.get(`snapshots\u0000${date}`);
  if (!row) return undefined;
  const { notes, ...values } = row.fields;
  return { ...values, date, ...(notes ? { notes: String(notes) } : {}) } as Snapshot;
}

export function transactionFields(tx: Transaction): Fields {
  return {
    date: tx.date,
    source: tx.source || '',
    type: tx.type,
    name: tx.name || '',
    isin: tx.isin || '',
    shares: tx.shares || 0,
    price: tx.price || 0,
    amount: tx.amount || 0,
    fee: tx.fee || 0,
    tax: tx.tax || 0,
    currency: tx.currency || 'EUR',
    fx_rate: tx.fxRate || 0,
    note: tx.note || '',
    category: tx.category || '',
  };
}

export function transactionRows(id: string, tx: Transaction | undefined): Rows {
  return toRows('transactions', tx ? [[id, transactionFields(tx)]] : []);
}

export function rowsToTransaction(id: string, rows: Rows): Transaction | undefined {
  const row = rows.get(`transactions\u0000${id}`);
  if (!row) return undefined;
  const { fx_rate: fxRate, ...fields } = row.fields;
  return { ...fields, id, fxRate } as Transaction;
}

/** Goals and properties. Blank or repeated keys cannot be told apart, so the list is one value. */
export function listRows<T extends object>(
  lists: T[][],
  table: string,
  setting: string,
  key: keyof T,
): { toRows: (list: T[]) => Rows; fromRows: (rows: Rows) => T[] } {
  const keyable = (list: T[]) =>
    new Set(list.map((item) => item[key])).size === list.length && list.every((item) => item[key]);
  if (lists.every(keyable)) {
    return {
      toRows: (list) =>
        toRows(
          table,
          list.map((item) => [String(item[key]), item as unknown as Fields]),
        ),
      fromRows: (rows) => [...rows.values()].map((row) => row.fields as unknown as T),
    };
  }
  return {
    toRows: (list) => toRows('settings', [[setting, { value: JSON.stringify(list) }]]),
    fromRows: (rows) =>
      JSON.parse(String(rows.get(`settings\u0000${setting}`)?.fields.value ?? '[]')) as T[],
  };
}
