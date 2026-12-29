import { describe, expect, it } from 'vitest';
import type { Transaction } from '../types';
import {
  classifyPreviewRows,
  defaultExcluded,
  findOversells,
  isCanonicalType,
} from './previewRows';

function tx(over: Partial<Transaction>): Transaction {
  return {
    id: '',
    date: '2026-01-01',
    source: 'trade_republic',
    type: 'BUY',
    name: 'Fund',
    isin: 'IE00TEST0001',
    shares: 1,
    price: 100,
    amount: -100,
    fee: 0,
    tax: 0,
    currency: 'EUR',
    fxRate: 1,
    ...over,
  };
}

describe('classifyPreviewRows', () => {
  it('labels new, duplicate and changed rows by txKey', () => {
    const stored = [tx({ id: 'a' }), tx({ id: 'b', amount: -50 })];
    const incoming = [tx({ id: 'a' }), tx({ id: 'b', amount: -55 }), tx({ id: 'c' })];
    const rows = classifyPreviewRows(stored, incoming);
    expect(rows.map((r) => r.status)).toEqual(['duplicate', 'changed', 'new']);
    expect(rows.map((r) => r.idx)).toEqual([0, 1, 2]);
  });

  it('flags unmapped types and number errors', () => {
    const bad = tx({ id: 'n' });
    const rows = classifyPreviewRows(
      [],
      [tx({ id: 'u', type: 'CRYPTO_REWARD' as Transaction['type'] }), bad],
      new Set([bad]),
    );
    expect(rows[0].unmapped).toBe(true);
    expect(rows[0].numberError).toBe(false);
    expect(rows[1].unmapped).toBe(false);
    expect(rows[1].numberError).toBe(true);
  });

  it('excludes new unmapped rows by default only', () => {
    const rows = classifyPreviewRows(
      [tx({ id: 'dup', type: 'ODD' as Transaction['type'] })],
      [
        tx({ id: 'dup', type: 'ODD' as Transaction['type'] }),
        tx({ id: 'u', type: 'ODD' as Transaction['type'] }),
        tx({ id: 'ok' }),
      ],
    );
    expect([...defaultExcluded(rows)]).toEqual([1]);
  });

  it('starts rows with an unreadable number excluded', () => {
    const bad = tx({ id: 'bad' });
    const rows = classifyPreviewRows([], [tx({ id: 'ok' }), bad], new Set([bad]));
    expect([...defaultExcluded(rows)]).toEqual([1]);
  });

  it('recognises canonical types', () => {
    expect(isCanonicalType('DIVIDEND')).toBe(true);
    expect(isCanonicalType('CRYPTO_REWARD')).toBe(false);
  });
});

describe('findOversells', () => {
  it('flags an incoming SELL without enough shares', () => {
    const sell = tx({ id: 's', type: 'SELL', shares: 2, amount: 200, date: '2026-02-01' });
    const flagged = findOversells([tx({ id: 'b', shares: 1 })], [sell]);
    expect([...flagged]).toEqual([sell]);
  });

  it('accepts SELLs covered by stored or incoming BUYs', () => {
    const buy = tx({ id: 'b2', shares: 1, date: '2026-01-15' });
    const sell = tx({ id: 's', type: 'SELL', shares: 2, amount: 200, date: '2026-02-01' });
    expect(findOversells([tx({ id: 'b', shares: 1 })], [buy, sell]).size).toBe(0);
  });

  it('applies splits before later sells', () => {
    const split = tx({ id: 'x', type: 'SPLIT', shares: 3, amount: 0, date: '2026-01-10' });
    const sell = tx({ id: 's', type: 'SELL', shares: 3, amount: 300, date: '2026-02-01' });
    expect(findOversells([tx({ id: 'b', shares: 1 })], [split, sell]).size).toBe(0);
  });

  it('blames earlier incoming SELLs when a stored SELL would oversell', () => {
    const early = tx({ id: 'e', type: 'SELL', shares: 1, amount: 100, date: '2026-01-15' });
    const stored = [
      tx({ id: 'b', shares: 1 }),
      tx({ id: 'later', type: 'SELL', shares: 1, amount: 100, date: '2026-03-01' }),
    ];
    expect([...findOversells(stored, [early])]).toEqual([early]);
  });
});

describe('typed-in duplicates', () => {
  const buy = {
    date: '2026-12-02',
    type: 'BUY',
    isin: 'IE00B4L5Y983',
    amount: -630,
    shares: 6.5,
    price: 0,
    fee: 0,
    tax: 0,
    currency: 'EUR',
    fxRate: 1,
    name: 'Fund',
    category: '',
    note: '',
  } as const;
  const typed = { ...buy, id: 'manual|1|a', source: 'manual' };
  const file = { ...buy, id: 'trade_republic|x', source: 'trade_republic' };

  it('flags a new row matching a typed one, once per typed row', () => {
    const rows = classifyPreviewRows([typed], [file, { ...file, id: 'trade_republic|y' }]);
    expect(rows.map((r) => [r.status, r.likelyTyped])).toEqual([
      ['new', true],
      ['new', false],
    ]);
  });

  it('leaves a different amount alone', () => {
    expect(classifyPreviewRows([typed], [{ ...file, amount: -600 }])[0].likelyTyped).toBe(false);
  });
});
