import { describe, expect, it } from 'vitest';
import { formatNumberInput, parseNumberInput } from './number';

describe('parseNumberInput', () => {
  it.each([
    ['1234,56', 1234.56],
    ['1234.56', 1234.56],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1 234,50', 1234.5],
    ['12.345,6', 12345.6],
    ['12.345', 12345],
    ['10.000', 10000],
    ['1.234.567', 1234567],
    ['250 000', 250000],
    ['12,5', 12.5],
    ['12.5', 12.5],
    ['0,125', 0.125],
    ['1234,567', 1234.567],
    ['-5', -5],
    ['−5,5 €', -5.5],
    ['0', 0],
  ])('reads money %s', (raw, value) => {
    expect(parseNumberInput(raw, 'money')).toBe(value);
  });

  it.each(['', '1,234', '1.2.3', '1,234,567', '12 34', '1.234,5,6', 'abc', '1e5', '--1'])(
    'rejects money %j',
    (raw) => {
      expect(parseNumberInput(raw, 'money')).toBeNaN();
    },
  );

  it('always reads one separator as decimal outside money fields', () => {
    expect(parseNumberInput('12.345', 'decimal')).toBe(12.345);
    expect(parseNumberInput('1,234', 'decimal')).toBe(1.234);
  });
});

describe('formatNumberInput', () => {
  it.each([0, 5337.2, 12.345, -1.5, 1234567.89, 0.0000001, 100000])('round-trips %s', (value) => {
    for (const kind of ['money', 'decimal'] as const) {
      expect(parseNumberInput(formatNumberInput(value, kind), kind)).toBe(value);
    }
  });
});
