import { describe, it, expect } from 'vitest';
import type { Holding } from '../types';
import {
  holdingDetails,
  holdingFieldsValid,
  holdingPastDueNote,
  legacyHolding,
  parseDetails,
  pastDueNote,
} from './holdingKinds';
import { allocationGroup, NOT_SET } from './allocation';

const base = {
  isin: 'X1',
  name: 'N',
  shortName: 'N',
  color: '#111',
  active: true,
  foldInto: '',
  order: 0,
};
const h = (rest: Record<string, unknown>): Holding => ({ ...base, ...rest }) as unknown as Holding;
const NOW = new Date(2026, 11, 20);

describe('parseDetails', () => {
  it('accepts valid details and drops nothing', () => {
    expect(
      parseDetails('fund', { acc: true, assetClass: 'equity', region: 'us', ter: 0.2 }),
    ).toEqual({
      acc: true,
      assetClass: 'equity',
      region: 'us',
      ter: 0.2,
    });
    expect(parseDetails('crypto', {})).toEqual({});
  });

  it('rejects missing required, unknown, extra and out-of-range values', () => {
    expect(parseDetails('fund', { acc: true })).toBeNull();
    expect(parseDetails('fund', { acc: true, assetClass: 'nope' })).toBeNull();
    expect(parseDetails('fund', { acc: true, assetClass: 'equity', coupon: 1 })).toBeNull();
    expect(parseDetails('fund', { acc: true, assetClass: 'equity', ter: 9 })).toBeNull();
    expect(
      parseDetails('bond', { issuer: 'government', coupon: 1, maturity: '2031-13' }),
    ).toBeNull();
    expect(parseDetails('crypto', { ter: 1 })).toBeNull();
  });

  it('round-trips every kind through holdingDetails', () => {
    const samples: Record<string, unknown>[] = [
      { kind: 'etc', underlying: 'precious_metals', backing: 'physical', ter: 0.2 },
      { kind: 'stock', region: 'us' },
      { kind: 'bond', issuer: 'corporate', coupon: 2.5, maturity: '2031-06', region: 'europe' },
      {
        kind: 'derivative',
        product: 'knockout',
        underlying: 'DAX',
        direction: 'long',
        expiry: '2027-03',
      },
      { kind: 'other', assetClass: 'cash_like' },
    ];
    for (const s of samples) {
      const holding = h(s);
      const { kind, ...details } = s;
      expect(holdingDetails(holding)).toEqual(details);
      expect(parseDetails(kind as Holding['kind'], details)).toEqual(details);
    }
  });
});

describe('legacyHolding', () => {
  const old = (assetClass: string, extra = {}) =>
    h({ acc: false, assetClass, region: 'global', ter: 0.3, targetPct: 10, ...extra });

  it('turns commodity and crypto funds into ETCs', () => {
    expect(legacyHolding(old('commodity'))).toMatchObject({
      kind: 'etc',
      underlying: 'other_commodity',
      ter: 0.3,
    });
    const crypto = legacyHolding(old('crypto')) as unknown as Record<string, unknown>;
    expect(crypto).toMatchObject({ kind: 'etc', underlying: 'crypto' });
    expect('acc' in crypto || 'region' in crypto || 'assetClass' in crypto).toBe(false);
  });

  it('keeps funds and clamps unknown values and bad TER', () => {
    expect(legacyHolding(old('equity'))).toMatchObject({
      kind: 'fund',
      acc: false,
      assetClass: 'equity',
      region: 'global',
      targetPct: 10,
    });
    const odd = legacyHolding(
      old('fixed income', { region: 'moon', ter: 12 }),
    ) as unknown as Record<string, unknown>;
    expect(odd.assetClass).toBe('other');
    expect('region' in odd || 'ter' in odd).toBe(false);
  });

  it('produces holdings that pass backup field validation', () => {
    for (const c of ['equity', 'bond', 'commodity', 'crypto', 'weird']) {
      expect(holdingFieldsValid(legacyHolding(old(c)) as unknown as Record<string, unknown>)).toBe(
        true,
      );
    }
  });
});

describe('past-due notes', () => {
  it('flags months before the current one only', () => {
    expect(pastDueNote('maturity', '2026-11', NOW)).toBe(
      'Matured Nov 2026. Close the position or fix the date.',
    );
    expect(pastDueNote('expiry', '2026-01', NOW)).toMatch(/^Expired Jan 2026/);
    expect(pastDueNote('maturity', '2026-12', NOW)).toBeUndefined();
    expect(pastDueNote('maturity', 'bad', NOW)).toBeUndefined();
  });

  it('applies to active bonds and derivatives with a date', () => {
    const bond = { kind: 'bond', issuer: 'government', coupon: 1, maturity: '2025-01' };
    expect(holdingPastDueNote(h(bond), NOW)).toBeDefined();
    expect(holdingPastDueNote(h({ ...bond, active: false }), NOW)).toBeUndefined();
    const d = { kind: 'derivative', product: 'future', underlying: 'DAX', direction: 'long' };
    expect(holdingPastDueNote(h(d), NOW)).toBeUndefined();
    expect(holdingPastDueNote(h({ ...d, expiry: '2025-01' }), NOW)).toMatch(/^Expired/);
  });
});

describe('allocationGroup', () => {
  const cases: [Record<string, unknown>, string, string, string][] = [
    [
      { kind: 'fund', acc: true, assetClass: 'equity', region: 'us' },
      'Equity',
      'US',
      'Fund or ETF',
    ],
    [{ kind: 'fund', acc: true, assetClass: 'bond' }, 'Bond', NOT_SET, 'Fund or ETF'],
    [{ kind: 'etc', underlying: 'crypto' }, 'Crypto', 'No region', 'ETC or ETP'],
    [{ kind: 'etc', underlying: 'energy' }, 'Commodity', 'No region', 'ETC or ETP'],
    [{ kind: 'stock', region: 'europe' }, 'Equity', 'Europe', 'Stock'],
    [{ kind: 'crypto' }, 'Crypto', 'No region', 'Crypto'],
    [
      { kind: 'bond', issuer: 'government', coupon: 1, maturity: '2031-01' },
      'Bond',
      NOT_SET,
      'Bond',
    ],
    [
      { kind: 'derivative', product: 'future', underlying: 'x', direction: 'short' },
      'Derivative',
      'No region',
      'Derivative',
    ],
    [{ kind: 'other', assetClass: 'reit' }, 'Real estate', NOT_SET, 'Other'],
  ];
  it.each(cases)('groups %j', (holding, cls, region, type) => {
    const x = h(holding);
    expect(allocationGroup(x, 'class')).toBe(cls);
    expect(allocationGroup(x, 'region')).toBe(region);
    expect(allocationGroup(x, 'type')).toBe(type);
  });
});
