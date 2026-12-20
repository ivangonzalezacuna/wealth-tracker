import { describe, expect, it } from 'vitest';
import { isValidIdentifier, isValidISIN } from './isin';

describe('isValidIdentifier', () => {
  it('accepts an ISIN, a broker ID in that shape and a ticker', () => {
    expect(isValidIdentifier('IE00B4L5Y983')).toBe(true);
    expect(isValidIdentifier('XF000BTC0017')).toBe(true);
    expect(isValidIdentifier('BTC')).toBe(true);
    expect(isValidIdentifier('BRK.B')).toBe(true);
  });

  it('rejects empty, too short, too long and lowercase values', () => {
    expect(isValidIdentifier('')).toBe(false);
    expect(isValidIdentifier('A')).toBe(false);
    expect(isValidIdentifier('ABCDEFGHIJKL1')).toBe(false);
    expect(isValidIdentifier('btc')).toBe(false);
    expect(isValidIdentifier('BT C')).toBe(false);
  });

  it('keeps isValidISIN strict', () => {
    expect(isValidISIN('BTC')).toBe(false);
    expect(isValidISIN('IE00B4L5Y983')).toBe(true);
  });
});
