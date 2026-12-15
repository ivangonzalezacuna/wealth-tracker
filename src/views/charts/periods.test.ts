/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { bucketMonths, periodView, quarterSearchText, windowForRange } from './periods';

const months = ['2024-11', '2024-12', '2025-01', '2025-02', '2025-05'];

describe('quarterSearchText', () => {
  it('names the quarter in both orders for months and days', () => {
    expect(quarterSearchText('2025-03')).toBe('2025-Q1 Q1-2025');
    expect(quarterSearchText('2025-04-15')).toBe('2025-Q2 Q2-2025');
  });
});

describe('bucketMonths', () => {
  it('groups by quarter and counts the calendar months covered', () => {
    const buckets = bucketMonths(months, 'quarter');
    expect(buckets.map((b) => [b.label, b.idx, b.span])).toEqual([
      ['Q4 2024', [0, 1], 2],
      ['Q1 2025', [2, 3], 3],
      ['Q2 2025', [4], 2],
    ]);
    expect(buckets.map((b) => b.search)).toEqual(['2024-Q4', '2025-Q1', '2025-Q2']);
  });

  it('groups by year, up to the latest month covered', () => {
    const buckets = bucketMonths(months, 'year', '2025-08');
    expect(buckets.map((b) => [b.search, b.span])).toEqual([
      ['2024', 2],
      ['2025', 8],
    ]);
  });
});

describe('windowForRange', () => {
  it('shows the same dates in every grouping', () => {
    const range = { from: '2025-01', to: '2025-02' };
    expect(windowForRange(bucketMonths(months, 'month'), range)).toEqual({
      startValue: 2,
      endValue: 3,
    });
    expect(windowForRange(bucketMonths(months, 'quarter'), range)).toEqual({
      startValue: 1,
      endValue: 1,
    });
    expect(windowForRange(bucketMonths(months, 'year'), range)).toEqual({
      startValue: 1,
      endValue: 1,
    });
  });
});

describe('periodView', () => {
  it('names partial periods and averages them over their months', () => {
    document.body.innerHTML = '<div id="c-period"></div>';
    const long = Array.from({ length: 14 }, (_, i) =>
      new Date(Date.UTC(2024, i + 1)).toISOString().slice(0, 7),
    );
    const pick = () => periodView('c', long, () => {});
    pick();
    document.querySelector<HTMLElement>('[data-period="year"]')!.click();
    const view = pick();
    expect(view.title('2024')).toBe('2024 (11 months)');
    expect(view.average(view.sum(long.map(() => 10)))('2025')).toContain('10');
  });
});
