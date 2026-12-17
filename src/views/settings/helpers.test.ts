import { describe, it, expect } from 'vitest';
import { parseHoldingName } from './helpers';

describe('parseHoldingName', () => {
  it('matches Gold only as a whole word', () => {
    expect(parseHoldingName('Goldman Sachs Group', '').assetClass).toBe('equity');
    expect(parseHoldingName('Physical Gold ETC', '').assetClass).toBe('commodity');
  });

  it('keeps sector funds apart from the broad MSCI World', () => {
    expect(parseHoldingName('MSCI World Information Technology', '').shortName).toBe('World IT');
  });
});
