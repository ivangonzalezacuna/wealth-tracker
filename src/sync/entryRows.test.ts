import { describe, expect, it } from 'vitest';
import type { Account, Snapshot, Transaction } from '../types';
import type { Property } from '../model/properties';
import {
  accountRows,
  holdingRows,
  listRows,
  rowsToAccounts,
  rowsToHoldings,
  rowsToSnapshot,
  rowsToTransaction,
  snapshotRows,
  transactionRows,
} from './entryRows';
import { mergeRows } from './merge';

const account: Account = {
  id: 'a1',
  label: 'Broker',
  currency: 'USD',
  order: 0,
  isPrimaryInvestment: true,
  contribAmount: 100,
  contribInterval: 'monthly',
  closedPeriods: [{ closedFromMonth: '2025-01', reopenedFromMonth: '2025-03' }],
};

const holding = {
  isin: 'IE00B4L5Y983',
  name: 'World',
  shortName: 'World',
  color: '#123456',
  kind: 'fund' as const,
  ter: 0.2,
  acc: true,
  assetClass: 'equity',
  active: true,
  targetPct: 60,
  foldInto: '',
  order: 0,
  notes: 'core',
};

const tx: Transaction = {
  id: 't1',
  date: '2026-01-10',
  source: 'Manual',
  type: 'BUY',
  name: 'World',
  isin: holding.isin,
  shares: 2,
  price: 100,
  amount: -200,
  fee: 1,
  tax: 0,
  currency: 'USD',
  fxRate: 1.1,
  note: 'x',
  category: '',
} as Transaction;

describe('draft rows', () => {
  it('gives back what went in', () => {
    expect(rowsToAccounts(accountRows([account]))).toEqual([expect.objectContaining(account)]);
    expect(rowsToHoldings(holdingRows([holding]))).toEqual([expect.objectContaining(holding)]);
    expect(rowsToTransaction('t1', transactionRows('t1', tx))).toEqual(tx);
    const snap: Snapshot = { date: '2026-01', notes: 'n', a1: 0, a2: 12.5 };
    expect(rowsToSnapshot('2026-01', snapshotRows('2026-01', snap))).toEqual(snap);
  });

  it('says when the entry is gone', () => {
    expect(rowsToSnapshot('2026-01', snapshotRows('2026-01', undefined))).toBeUndefined();
    expect(rowsToTransaction('t1', transactionRows('t1', undefined))).toBeUndefined();
  });

  it('combines different fields and reports the same one', () => {
    const base = accountRows([account]);
    const mine = accountRows([{ ...account, label: 'Mine' }]);
    const other = accountRows([{ ...account, contribAmount: 150 }]);
    const combined = mergeRows(base, mine, other);
    expect(combined.conflicts).toEqual([]);
    expect(rowsToAccounts(combined.rows)[0]).toMatchObject({ label: 'Mine', contribAmount: 150 });
    const clash = mergeRows(base, mine, accountRows([{ ...account, label: 'Theirs' }]));
    expect(clash.conflicts).toHaveLength(1);
  });
});

describe('listRows', () => {
  const home = { id: 'home', label: 'Home', debt: 1 } as Property;
  const flat = { id: 'flat', label: 'Flat', debt: 2 } as Property;

  it('merges item by item when every key is set and different', () => {
    const { toRows, fromRows } = listRows<Property>([[home]], 'property', 'properties', 'id');
    const merged = mergeRows(toRows([home]), toRows([home, flat]), toRows([]));
    expect(fromRows(merged.rows)).toEqual([flat]);
  });

  it('treats the list as one value when keys repeat', () => {
    const goals = [{ label: 'A' }, { label: 'A' }];
    const { toRows, fromRows } = listRows([goals], 'goal', 'goals', 'label');
    expect(toRows(goals).size).toBe(1);
    expect(fromRows(toRows(goals))).toEqual(goals);
  });
});
