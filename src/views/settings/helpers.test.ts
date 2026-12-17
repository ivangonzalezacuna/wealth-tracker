import { describe, it, expect } from 'vitest';
import { parseHoldingName } from './helpers';

describe('parseHoldingName', () => {
  it('matches Gold only as a whole word', () => {
    expect(parseHoldingName('Goldman Sachs Group', '').assetClass).toBe('equity');
    expect(parseHoldingName('Physical Gold ETC', '').assetClass).toBe('commodity');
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
