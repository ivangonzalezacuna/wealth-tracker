import { describe, expect, it } from 'vitest';
import { interestTaxEntries } from './interestTax';

const interest = { type: 'INTEREST', date: '2026-01-01', tax: -3.44, source: 'trade_republic' };
const refund = (tax: number, source = 'trade_republic', isin = '') => ({
  type: 'TAX',
  date: '2026-01-12',
  tax,
  source,
  isin,
});

describe('interestTaxEntries', () => {
  it('takes a Trade Republic refund that equals the tax on an interest payment', () => {
    const match = refund(3.44);
    expect(interestTaxEntries([interest, match])).toEqual(new Set([match]));
  });

  it('leaves a Trade Republic refund of another size with the portfolio', () => {
    expect(interestTaxEntries([interest, refund(12.5), refund(-3.44)]).size).toBe(0);
  });

  it('takes every N26 entry and nothing typed by hand or on a holding', () => {
    const n26 = refund(1, 'n26');
    const rows = [interest, n26, refund(3.44, ''), refund(3.44, 'trade_republic', 'IE00')];
    expect(interestTaxEntries(rows)).toEqual(new Set([n26]));
  });

  it('lets one interest payment explain only one refund', () => {
    const [first, second] = [refund(3.44), refund(3.44)];
    expect(interestTaxEntries([interest, first, second])).toEqual(new Set([first]));
  });
});
