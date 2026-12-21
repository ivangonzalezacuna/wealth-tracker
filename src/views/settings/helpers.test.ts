import { describe, it, expect } from 'vitest';
import { parseHoldingName } from './helpers';

describe('parseHoldingName', () => {
  it('matches Gold only as a whole word', () => {
    expect(parseHoldingName('Goldman Sachs Group', '').details.kind).toBe('stock');
    expect(parseHoldingName('Physical Gold ETC', '').details).toEqual({
      kind: 'etc',
      underlying: 'precious_metals',
    });
  });

  it("reads a fund's income, asset class and region from its name", () => {
    expect(parseHoldingName('iShares Core MSCI World UCITS ETF USD (Acc)', '').details).toEqual({
      kind: 'fund',
      acc: true,
      assetClass: 'equity',
      region: 'global',
    });
    expect(parseHoldingName('Xtrackers Euro Stoxx 50 UCITS ETF (Dist)', '').details).toMatchObject({
      acc: false,
      region: 'europe',
    });
  });

  it('proposes Other for bonds and derivatives, whose required fields a name cannot give', () => {
    expect(parseHoldingName('Bundesrepublik Deutschland 0% 2031', 'DE0001102580').details).toEqual({
      kind: 'other',
      assetClass: 'other',
    });
  });

  it('shortens names to whole words without provider wording', () => {
    expect(parseHoldingName('iShares Core MSCI World UCITS ETF USD (Acc)', '').shortName).toBe(
      'World',
    );
    expect(parseHoldingName('iShares Core S&P 500 UCITS ETF', '').shortName).toBe('S&P 500');
    expect(parseHoldingName('Vanguard FTSE All-World UCITS ETF', '').shortName).toBe('All-World');
    expect(parseHoldingName('', 'IE00B4L5Y983').shortName).toBe('IE00B4L5Y983');
  });
});

describe('detectKind', () => {
  it('does not mistake stock names for bonds and treats IE/LU ISINs as funds', async () => {
    const { detectKind } = await import('../../model/holdingsAutofill');
    expect(detectKind('Bondora Group', 'EE3300001239')).toBe('stock');
    expect(detectKind('Vanguard World Equity', 'IE00B3RBWM25')).toBe('fund');
  });
});
