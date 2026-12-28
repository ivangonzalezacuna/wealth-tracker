import { describe, it, expect } from 'vitest';
import {
  formatMonthsEta,
  forecastMultiAccountSeries,
  forecastMonthsToTargetMulti,
  decumulationSeries,
  decumulationDuration,
} from './forecast';

describe('forecastMonthsToTargetMulti (single-account)', () => {
  it('returns null when target already met', () => {
    expect(
      forecastMonthsToTargetMulti(
        [{ current: 100_000, annualContrib: 10_000, annualReturnPct: 7 }],
        50_000,
      ),
    ).toBeNull();
  });

  it('returns null when target equals current', () => {
    expect(
      forecastMonthsToTargetMulti(
        [{ current: 100_000, annualContrib: 10_000, annualReturnPct: 7 }],
        100_000,
      ),
    ).toBeNull();
  });

  it('returns null when target is zero or negative', () => {
    expect(
      forecastMonthsToTargetMulti(
        [{ current: 50_000, annualContrib: 10_000, annualReturnPct: 7 }],
        0,
      ),
    ).toBeNull();
    expect(
      forecastMonthsToTargetMulti(
        [{ current: 50_000, annualContrib: 10_000, annualReturnPct: 7 }],
        -1,
      ),
    ).toBeNull();
  });

  it('returns null when no growth possible (zero contrib + zero return)', () => {
    expect(
      forecastMonthsToTargetMulti(
        [{ current: 50_000, annualContrib: 0, annualReturnPct: 0 }],
        100_000,
      ),
    ).toBeNull();
  });

  it('calculates months with contributions only (0% return)', () => {
    const months = forecastMonthsToTargetMulti(
      [{ current: 50_000, annualContrib: 12_000, annualReturnPct: 0 }],
      100_000,
    );
    expect(months).toBe(50);
  });

  it('respects quarterly cadence when computing months to target', () => {
    const months = forecastMonthsToTargetMulti(
      [{ current: 0, annualContrib: 1_200, annualReturnPct: 0, contribInterval: 'quarterly' }],
      100,
    );
    expect(months).toBe(3);
  });

  it('calculates months with both contributions and growth', () => {
    const months = forecastMonthsToTargetMulti(
      [{ current: 50_000, annualContrib: 10_000, annualReturnPct: 7 }],
      100_000,
    );
    expect(months).not.toBeNull();
    expect(months).toBeGreaterThan(0);
    expect(months).toBeLessThan(120);
  });

  it('works with growth only (0 contributions)', () => {
    const months = forecastMonthsToTargetMulti(
      [{ current: 50_000, annualContrib: 0, annualReturnPct: 7 }],
      100_000,
    );
    expect(months).not.toBeNull();
    expect(months).toBeGreaterThan(100);
    expect(months).toBeLessThan(140);
  });

  it('returns null for unreachable targets (capped at 1200 months)', () => {
    const months = forecastMonthsToTargetMulti(
      [{ current: 100, annualContrib: 1, annualReturnPct: 0.01 }],
      1_000_000_000,
    );
    expect(months).toBeNull();
  });
});

describe('formatMonthsEta', () => {
  it('formats months only', () => {
    expect(formatMonthsEta(8)).toBe('8m');
  });

  it('formats years only', () => {
    expect(formatMonthsEta(24)).toBe('2y');
    expect(formatMonthsEta(12)).toBe('1y');
  });

  it('formats years and months', () => {
    expect(formatMonthsEta(15)).toBe('1y 3m');
    expect(formatMonthsEta(27)).toBe('2y 3m');
  });

  it('formats zero months', () => {
    expect(formatMonthsEta(0)).toBe('0m');
  });
});

describe('forecastMultiAccountSeries (single-account)', () => {
  it('generates correct number of points', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 50_000, annualContrib: 12_000, annualReturnPct: 7 }],
      12,
      '2024-06',
    );
    expect(series).toHaveLength(12);
  });

  it('first point starts from next month', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 50_000, annualContrib: 12_000, annualReturnPct: 7 }],
      3,
      '2024-06',
    );
    expect(series[0].month).toBe('2024-07');
    expect(series[1].month).toBe('2024-08');
    expect(series[2].month).toBe('2024-09');
  });

  it('handles year rollover', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 50_000, annualContrib: 12_000, annualReturnPct: 7 }],
      3,
      '2024-11',
    );
    expect(series[0].month).toBe('2024-12');
    expect(series[1].month).toBe('2025-01');
    expect(series[2].month).toBe('2025-02');
  });

  it('values grow over time', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 50_000, annualContrib: 12_000, annualReturnPct: 7 }],
      12,
      '2024-01',
    );
    for (let i = 1; i < series.length; i++) {
      expect(series[i].value).toBeGreaterThan(series[i - 1].value);
    }
  });

  it('with zero return and contrib, values increase by monthly contrib', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 50_000, annualContrib: 12_000, annualReturnPct: 0 }],
      3,
      '2024-01',
    );
    expect(series[0].value).toBe(51_000);
    expect(series[1].value).toBe(52_000);
    expect(series[2].value).toBe(53_000);
  });

  it('applies quarterly contributions as lump sums instead of monthly drip', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 0, annualContrib: 1_200, annualReturnPct: 0, contribInterval: 'quarterly' }],
      4,
      '2024-01',
    );
    expect(series.map((p) => p.value)).toEqual([0, 0, 300, 300]);
  });

  it('distributes biweekly cadence into deterministic monthly buckets with yearly total preserved', () => {
    const series = forecastMultiAccountSeries(
      [{ current: 0, annualContrib: 2_600, annualReturnPct: 0, contribInterval: 'biweekly' }],
      12,
      '2024-01',
    );
    expect(series[11].value).toBe(2_600);
    const monthlyDeltas = series.map(
      (point, idx) => point.value - (idx > 0 ? series[idx - 1].value : 0),
    );
    expect(new Set(monthlyDeltas)).toEqual(new Set([200, 300]));
  });
});

describe('forecastMultiAccountSeries', () => {
  it('two accounts: investment at 7% + cash at 0% - totals equal sum of independent compounding', () => {
    const investStart = 40_000;
    const cashStart = 10_000;
    const investContrib = 2_400;
    const months = 12;
    const startDate = '2024-01';

    const multi = forecastMultiAccountSeries(
      [
        { current: investStart, annualContrib: investContrib, annualReturnPct: 7 },
        { current: cashStart, annualContrib: 0, annualReturnPct: 0 },
      ],
      months,
      startDate,
    );

    const investSeries = forecastMultiAccountSeries(
      [{ current: investStart, annualContrib: investContrib, annualReturnPct: 7 }],
      months,
      startDate,
    );
    const cashSeries = forecastMultiAccountSeries(
      [{ current: cashStart, annualContrib: 0, annualReturnPct: 0 }],
      months,
      startDate,
    );

    expect(multi).toHaveLength(months);
    for (let i = 0; i < months; i++) {
      expect(multi[i].value).toBe(investSeries[i].value + cashSeries[i].value);
      expect(multi[i].month).toBe(investSeries[i].month);
    }
  });

  it('20-year (240 months) forecast returns 240 points with correct final month', () => {
    const accounts = [{ current: 50_000, annualContrib: 6_000, annualReturnPct: 7 }];
    const startDate = '2024-06';
    const series = forecastMultiAccountSeries(accounts, 240, startDate);
    expect(series).toHaveLength(240);
    expect(series[239].month).toBe('2044-06');
  });
});

describe('forecastMonthsToTargetMulti', () => {
  it('returns null when target already met (sum >= target)', () => {
    expect(
      forecastMonthsToTargetMulti(
        [
          { current: 80_000, annualContrib: 0, annualReturnPct: 0 },
          { current: 30_000, annualContrib: 0, annualReturnPct: 0 },
        ],
        100_000,
      ),
    ).toBeNull();
  });

  it('returns null when all accounts have 0% return and 0 contribution (unreachable)', () => {
    expect(
      forecastMonthsToTargetMulti(
        [
          { current: 40_000, annualContrib: 0, annualReturnPct: 0 },
          { current: 10_000, annualContrib: 0, annualReturnPct: 0 },
        ],
        100_000,
      ),
    ).toBeNull();
  });

  it('cash at 0% + investment at 7% with contributions reaches target - the bug regression test', () => {
    const multiMonths = forecastMonthsToTargetMulti(
      [
        { current: 10_000, annualContrib: 0, annualReturnPct: 0 },
        { current: 40_000, annualContrib: 2_400, annualReturnPct: 7 },
      ],
      100_000,
    );

    const buggyMonths = forecastMonthsToTargetMulti(
      [{ current: 50_000, annualContrib: 2_400, annualReturnPct: 7 }],
      100_000,
    );

    expect(multiMonths).not.toBeNull();
    expect(buggyMonths).not.toBeNull();
    expect(multiMonths!).toBeGreaterThan(buggyMonths!);
  });
});

describe('decumulationSeries', () => {
  it('adds unlocked money in its month, also after the balance was empty', () => {
    const unlocks = [{ month: '2060-06', value: 5_000 }];
    const series = decumulationSeries(2_000, 'fixed', 1_000, 0, 8, '2060-01', 0, unlocks);
    expect(series.map((p) => p.value)).toEqual([1000, 0, 0, 0, 4000, 3000, 2000, 1000]);
  });

  it('returns empty array for zero or negative startBalance', () => {
    expect(decumulationSeries(0, 'fixed', 1000, 5, 12, '2060-01')).toHaveLength(0);
    expect(decumulationSeries(-100, 'fixed', 1000, 5, 12, '2060-01')).toHaveLength(0);
  });

  it('returns empty array for zero months', () => {
    expect(decumulationSeries(100_000, 'fixed', 1000, 5, 0, '2060-01')).toHaveLength(0);
  });

  it('fixed strategy with 0% return depletes linearly', () => {
    const series = decumulationSeries(12_000, 'fixed', 1_000, 0, 24, '2060-01');
    expect(series).toHaveLength(24);
    expect(series[11].value).toBe(0);
    for (let i = 11; i < 24; i++) {
      expect(series[i].value).toBe(0);
    }
  });

  it('fixed strategy: balance decreases each month (with positive return but withdrawal > interest)', () => {
    const series = decumulationSeries(100_000, 'fixed', 2_000, 3, 12, '2060-01');
    for (let i = 1; i < series.length; i++) {
      expect(series[i].value).toBeLessThan(series[i - 1].value);
    }
  });

  it('pct strategy never fully depletes (balance asymptotically approaches 0)', () => {
    const series = decumulationSeries(100_000, 'pct', 4, 0, 360, '2060-01');
    expect(series).toHaveLength(360);
    for (const pt of series) {
      expect(pt.value).toBeGreaterThan(0);
    }
    expect(series[359].value).toBeLessThan(series[0].value);
  });

  it('four-pct strategy with 0% inflation behaves identically to fixed', () => {
    const fixed = decumulationSeries(120_000, 'fixed', 400, 5, 12, '2060-01');
    const fourPct = decumulationSeries(120_000, 'four-pct', 400, 5, 12, '2060-01');
    expect(fixed).toEqual(fourPct);
  });

  it('four-pct SWR: withdrawal is inflation-indexed annually', () => {
    const series = decumulationSeries(1_000_000, 'four-pct', 1_200, 0, 25, '2060-01', 2);
    for (let i = 0; i < 12; i++) {
      expect(series[i].withdrawal).toBe(1_200);
    }
    expect(series[12].withdrawal).toBe(Math.round(1_200 * 1.02));
    expect(series[24].withdrawal).toBe(Math.round(1_200 * 1.02 ** 2));
  });

  it('four-pct SWR: a December start pays the typed amount first', () => {
    const series = decumulationSeries(1_000_000, 'four-pct', 1_200, 0, 13, '2060-12', 2);
    expect(series[0].withdrawal).toBe(1_200);
    expect(series[12].withdrawal).toBe(Math.round(1_200 * 1.02));
  });

  it('four-pct SWR: fixed strategy is NOT inflation-indexed (withdrawals stay flat)', () => {
    const series = decumulationSeries(1_000_000, 'fixed', 1_200, 0, 25, '2060-01', 2);
    for (const pt of series) {
      expect(pt.withdrawal).toBe(1_200);
    }
  });

  it('four-pct SWR with inflation depletes faster than without', () => {
    const withInflation = decumulationSeries(300_000, 'four-pct', 2_000, 2, 480, '2060-01', 3);
    const noInflation = decumulationSeries(300_000, 'four-pct', 2_000, 2, 480, '2060-01', 0);
    const depleteWithInfl = withInflation.findIndex((p) => p.value === 0);
    const depleteNoInfl = noInflation.findIndex((p) => p.value === 0);
    expect(depleteWithInfl).toBeGreaterThan(-1);
    expect(depleteNoInfl).toBeGreaterThan(-1);
    expect(depleteWithInfl).toBeLessThan(depleteNoInfl);
  });

  it('pct strategy: negative withdrawalParam is clamped to 0 (balance never grows from withdrawal)', () => {
    const withNegative = decumulationSeries(100_000, 'pct', -4, 5, 12, '2060-01');
    const withZero = decumulationSeries(100_000, 'pct', 0, 5, 12, '2060-01');
    expect(withNegative).toEqual(withZero);
    for (let i = 1; i < withNegative.length; i++) {
      expect(withNegative[i].value).toBeGreaterThanOrEqual(withNegative[i - 1].value);
    }
  });

  it('pct strategy: monthly withdrawal fraction approximation is p/12 per month', () => {
    const series = decumulationSeries(100_000, 'pct', 12, 0, 1, '2060-01');
    expect(series[0].withdrawal).toBe(1_000);
    expect(series[0].value).toBe(99_000);
  });

  it('depletion check uses rounded balance (consistent with decumulationDuration)', () => {
    const series = decumulationSeries(1_001, 'fixed', 1_000, 0, 5, '2060-01');
    expect(series[0].value).toBe(1);
    expect(series[1].value).toBe(0);
    const endMonth = decumulationDuration(series);
    expect(endMonth).toBe('2060-03');
    for (let i = 2; i < series.length; i++) {
      expect(series[i].value).toBe(0);
      expect(series[i].withdrawal).toBe(0);
    }
  });

  it('withdrawal is capped at remaining balance (no negative values)', () => {
    const series = decumulationSeries(500, 'fixed', 1_000, 0, 3, '2060-01');
    expect(series[0].value).toBe(0);
    expect(series[0].withdrawal).toBe(500);
    expect(series[1].value).toBe(0);
    expect(series[1].withdrawal).toBe(0);
  });

  it('generates correct month labels starting from the month after startDate', () => {
    const series = decumulationSeries(100_000, 'fixed', 500, 0, 3, '2059-11');
    expect(series[0].month).toBe('2059-12');
    expect(series[1].month).toBe('2060-01');
    expect(series[2].month).toBe('2060-02');
  });

  it('handles year rollover in month labels', () => {
    const series = decumulationSeries(100_000, 'fixed', 500, 0, 2, '2060-12');
    expect(series[0].month).toBe('2061-01');
    expect(series[1].month).toBe('2061-02');
  });
});

describe('decumulationDuration', () => {
  it('returns the month when balance first hits 0', () => {
    const series = decumulationSeries(12_000, 'fixed', 1_000, 0, 24, '2060-01');
    const endMonth = decumulationDuration(series);
    expect(endMonth).toBe('2061-01');
  });

  it('returns null when portfolio never depletes', () => {
    const series = decumulationSeries(100_000, 'pct', 4, 0, 360, '2060-01');
    expect(decumulationDuration(series)).toBeNull();
  });

  it('returns null for empty series', () => {
    expect(decumulationDuration([])).toBeNull();
  });
});
