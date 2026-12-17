import { describe, it, expect } from 'vitest';
import { planAutofill, uniqueShortName } from './holdingsAutofill';
import type { Holding, Transaction } from '../types';

const tx = (isin: string, date: string, type = 'BUY', shares = 1) =>
  ({ isin, date, type, shares, amount: -100, name: isin }) as unknown as Transaction;

const txs = [
  tx('RECENT', '2026-12-01'),
  tx('QUIET', '2026-03-01'),
  tx('EDGE', '2026-09-01'),
  tx('SOLD', '2026-04-01'),
  tx('SOLD', '2026-05-01', 'SELL', -1),
  tx('DIVONLY', '2026-12-01', 'DIVIDEND', 0),
];

describe('planAutofill', () => {
  it('sets status, selection and reason per position, in that order', () => {
    const rows = planAutofill(txs, []).proposals;
    expect(rows.map((r) => [r.isin, r.active, r.selected, r.reason])).toEqual([
      ['EDGE', true, true, '1 share, bought Sept 2026'],
      ['RECENT', true, true, '1 share, bought Dec 2026'],
      ['QUIET', false, true, '1 share, no buy since Mar 2026'],
      ['SOLD', false, false, 'Sold out May 2026'],
    ]);
  });

  it('leaves existing holdings out and only hints at the quiet ones', () => {
    const holdings = [{ isin: 'RECENT' }, { isin: 'QUIET' }] as Holding[];
    const { proposals, quiet } = planAutofill(txs, holdings);
    expect(proposals.map((p) => p.isin)).toEqual(['EDGE', 'SOLD']);
    expect([...quiet]).toEqual([['QUIET', 'No buy since Mar 2026']]);
  });

  it('does not reorder the ledger it was given', () => {
    const before = [...txs];
    planAutofill(txs, []);
    expect(txs).toEqual(before);
  });
});

describe('uniqueShortName', () => {
  it('adds the end of the ISIN only when the name is taken', () => {
    expect(uniqueShortName('World', 'IE00BJ0KDQ92', new Set())).toBe('World');
    expect(uniqueShortName('World', 'IE00BJ0KDQ92', new Set(['world']))).toBe('World DQ92');
  });
});
