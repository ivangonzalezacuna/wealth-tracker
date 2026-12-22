import { describe, expect, it } from 'vitest';
import {
  formatNumberInput,
  groupThousands,
  numberKey,
  parseNumberInput,
  tidyNumber,
} from './number';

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

  it.each([
    '',
    '1,234',
    '1.2.3',
    '1,234,567',
    '12 34',
    '1.234,5,6',
    'abc',
    '1e5',
    '--1',
    '13.0000',
  ])('rejects money %j', (raw) => {
    expect(parseNumberInput(raw, 'money')).toBeNaN();
  });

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

describe('numberKey and tidyNumber', () => {
  it('treats two spellings of a number as equal', () => {
    expect(numberKey('0.20', 'decimal')).toBe(numberKey('0,2', 'decimal'));
    expect(numberKey('1.500', 'money')).toBe(numberKey('1500', 'money'));
    expect(numberKey('1.500', 'decimal')).not.toBe(numberKey('1500', 'decimal'));
  });

  it.each([
    ['0.2', 'decimal', '0,2'],
    ['12.345', 'decimal', '12,345'],
    ['1234.50', 'money', '1.234,50'],
    ['13.000', 'money', '13.000'],
    ['13.0000', 'money', '13.0000'],
    ['abc', 'money', 'abc'],
  ] as const)('tidies %s (%s) to %s', (typed, kind, shown) => {
    expect(tidyNumber(typed, kind)).toBe(shown);
  });
});

describe('groupThousands', () => {
  it.each([
    ['1500', '1.500'],
    ['1234567,89', '1.234.567,89'],
    ['-4200', '-4.200'],
    ['999', '999'],
    ['1.500', '1.500'],
    ['1234.56', '1234.56'],
    ['0012', '0012'],
    ['abc', 'abc'],
  ])('shows %s as %s', (typed, shown) => {
    expect(groupThousands(typed)).toBe(shown);
  });

  it('groups money pre-fills only', () => {
    expect(formatNumberInput(214500, 'money')).toBe('214.500');
    expect(formatNumberInput(214500, 'decimal')).toBe('214500');
  });
});
