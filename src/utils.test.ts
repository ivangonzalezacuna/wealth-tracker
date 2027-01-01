import { describe, it, expect } from 'vitest';
import {
  fmt,
  fmtEur2,
  fmtShares,
  fmtEurNeg,
  toneClass,
  fmtPctNeg,
  fmtEurSigned,
  fmtPctSigned,
  fmtPctVal,
  currentMonth,
  esc,
} from './utils';

describe('fmt', () => {
  it.each([-0, -Number.EPSILON, 0.3 - (0.1 + 0.2), -0.0049, 0.0049])(
    'renders amounts that round to zero without a minus sign (%s)',
    (value) => {
      expect(fmtEur2(value)).toBe(fmtEur2(0));
    },
  );

  it('preserves real negative cents at the rounding boundary', () => {
    expect(fmtEur2(-0.005)).toContain('-0,01');
    expect(fmtEur2(-0.01)).toContain('-0,01');
    expect(fmtEur2(0.005)).toContain('0,01');
  });

  it('renders 2-decimal cents with comma separator (de-DE)', () => {
    const result = fmt(1234.56, 2);
    expect(result).toContain(',');
    expect(result).toContain('56');
  });

  it('rounds to whole euros by default (d=0)', () => {
    const result = fmt(1234.56);
    expect(result).toContain('1.235');
    expect(result).not.toContain('56');
  });

  it('ends with euro sign, German-locale placement (amount before symbol)', () => {
    expect(fmt(100)).toMatch(/€$/);
    expect(fmt(100, 2)).toMatch(/€$/);
    expect(fmt(100)).not.toMatch(/^€/);
  });
});

describe('currentMonth', () => {
  it('returns YYYY-MM format', () => {
    expect(currentMonth()).toMatch(/^\d{4}-\d{2}$/);
  });

  it('matches locally-computed YYYY-MM', () => {
    const d = new Date();
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    expect(currentMonth()).toBe(expected);
  });
});

describe('fmtShares', () => {
  it('uses comma as decimal separator (de-DE)', () => {
    expect(fmtShares(1.2345)).toBe('1,2345');
  });

  it('uses dot as thousands separator for large share counts', () => {
    expect(fmtShares(1234.5)).toContain('.');
    expect(fmtShares(1234.5)).toContain(',5');
  });

  it('drops trailing zero fraction for whole share counts', () => {
    expect(fmtShares(5)).toBe('5');
  });
  it('rounds float noise and long tails', () => {
    expect(fmtShares(0.30000000000000004)).toBe('0,3');
    expect(fmtShares(1.5340268006798434)).toBe('1,534');
    expect(fmtShares(12)).toBe('12');
  });
  it('shows an en dash for non-finite input', () => {
    expect(fmtShares(NaN)).toBe('\u2013');
    expect(fmtShares(Infinity)).toBe('\u2013');
  });
  it('flags tiny nonzero values instead of showing 0', () => {
    expect(fmtShares(0.00004)).toBe('<0,0001');
    expect(fmtShares(-0.00004)).toBe('-<0,0001');
    expect(fmtShares(0)).toBe('0');
  });
});

describe('fmtEurNeg', () => {
  it('positive: no sign, matches fmtEur2', () => {
    expect(fmtEurNeg(1234.56, 2)).toBe(fmtEur2(1234.56));
  });

  it('negative: starts with U+2212, contains locale-formatted amount, no +', () => {
    const result = fmtEurNeg(-1234.56, 2);
    expect(result.startsWith('\u2212')).toBe(true);
    expect(result).toContain('1.234,56');
    expect(result).not.toContain('+');
  });

  it('zero: matches fmtEur2(0)', () => {
    expect(fmtEurNeg(0, 2)).toBe(fmtEur2(0));
  });
});

describe('fmtPctNeg', () => {
  it('positive: no sign', () => {
    expect(fmtPctNeg(17.6)).toBe('17,6%');
  });

  it('negative: U+2212 prefix', () => {
    expect(fmtPctNeg(-35.3)).toBe('\u221235,3%');
  });

  it('zero: no sign', () => {
    expect(fmtPctNeg(0)).toBe('0%');
  });
});

describe('fmtEurSigned', () => {
  it('positive: starts with +', () => {
    const result = fmtEurSigned(1234.56, 2);
    expect(result.startsWith('+')).toBe(true);
    expect(result).toContain('1.234,56');
  });

  it('negative: starts with U+2212, no double-negative', () => {
    const result = fmtEurSigned(-1234.56, 2);
    expect(result.startsWith('\u2212')).toBe(true);
    const afterSign = result.slice(1);
    expect(afterSign).not.toContain('-');
    expect(afterSign).not.toContain('\u2212');
  });

  it('zero: no sign, matches fmtEur2(0)', () => {
    expect(fmtEurSigned(0, 2)).toBe(fmtEur2(0));
  });
});

describe('fmtPctSigned', () => {
  it('positive: + prefix', () => {
    expect(fmtPctSigned(17.6)).toBe('+17,6%');
  });

  it('negative: U+2212 prefix', () => {
    expect(fmtPctSigned(-35.3)).toBe('\u221235,3%');
  });

  it('zero: no sign', () => {
    expect(fmtPctSigned(0)).toBe('0%');
  });
});

describe('fmtPctVal', () => {
  it('integer value: no decimal', () => {
    expect(fmtPctVal(45)).toBe('45%');
  });

  it('non-integer value: keeps 1 decimal', () => {
    expect(fmtPctVal(45.1)).toBe('45,1%');
  });

  it('zero: no decimal', () => {
    expect(fmtPctVal(0)).toBe('0%');
  });

  it('100: no decimal', () => {
    expect(fmtPctVal(100)).toBe('100%');
  });

  it('rounds to 1 decimal before testing integer', () => {
    expect(fmtPctVal(45.0)).toBe('45%');
    expect(fmtPctVal(44.95)).toBe('45%');
  });

  it('decimals=2: always shows 2 decimal places', () => {
    expect(fmtPctVal(0.33, 2)).toBe('0,33%');
    expect(fmtPctVal(45, 2)).toBe('45,00%');
    expect(fmtPctVal(2.1, 2)).toBe('2,10%');
    expect(fmtPctVal(0.336, 2)).toBe('0,34%');
  });

  it("decimals='auto': uses minimum precision to faithfully represent the value", () => {
    expect(fmtPctVal(5, 'auto')).toBe('5%');
    expect(fmtPctVal(5.1, 'auto')).toBe('5,1%');
    expect(fmtPctVal(5.05, 'auto')).toBe('5,05%');
    expect(fmtPctVal(10.1, 'auto')).toBe('10,1%');
    expect(fmtPctVal(10.05, 'auto')).toBe('10,05%');
    expect(fmtPctVal(44.95, 'auto')).toBe('44,95%');
    expect(fmtPctVal(45.0, 'auto')).toBe('45%');
    expect(fmtPctVal(0, 'auto')).toBe('0%');
    expect(fmtPctVal(-0.001, 'auto')).toBe('0%');
  });
});

describe('esc', () => {
  it('escapes &, <, >, and double quotes', () => {
    expect(esc('a & b < c > d "e"')).toBe('a &amp; b &lt; c &gt; d &quot;e&quot;');
  });

  it('escapes single quotes to &#39;', () => {
    expect(esc("Ivan's account")).toBe('Ivan&#39;s account');
  });

  it('returns empty string for null/undefined/empty', () => {
    expect(esc(null)).toBe('');
    expect(esc(undefined)).toBe('');
    expect(esc('')).toBe('');
  });
});

describe('fmtEurNeg near zero', () => {
  it('drops the sign from a value that rounds to zero', () => {
    expect(fmtEurNeg(-0.2)).toBe(fmtEurNeg(0));
  });
});

describe('toneClass', () => {
  it('is not a loss when the value rounds to zero', () => {
    expect(toneClass(-0.001, 2)).toBe('pos');
    expect(toneClass(-0.01, 2)).toBe('neg');
  });
});
