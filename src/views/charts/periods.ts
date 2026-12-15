/** Month / Quarter / Year grouping for bar charts over months. */

import { fmtEur2, fmtMon } from '../../utils';
import type { RenderChartOpts, ZoomWindow } from './registry';

export type Period = 'month' | 'quarter' | 'year';

export interface Bucket {
  label: string;
  /** Positions of this bucket's rows in the source arrays. */
  idx: number[];
  /** First and last data month (YYYY-MM) in the bucket. */
  from: string;
  to: string;
  /** Calendar months covered; fewer than a full period at the edges of the data. */
  span: number;
  /** Ledger search for this bucket. */
  search: string;
}

const SIZE: Record<Period, number> = { month: 1, quarter: 3, year: 12 };
const LABELS: Record<Period, string> = { month: 'Month', quarter: 'Quarter', year: 'Year' };
/** The grouping toggle appears once there is more history than this. */
const MIN_MONTHS = 12;
/** Bars a monthly chart opens with; quarters and years show the whole history. */
const RECENT_MONTHS = 24;

const monthIndex = (ym: string): number => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

/** "2025-Q1" for any date in that quarter. */
export const quarterKey = (date: string): string =>
  `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;

/** Search text for the quarter of a date, in both orders: "2025-Q1 Q1-2025". */
export const quarterSearchText = (date: string): string => {
  const key = quarterKey(date);
  return `${key} ${key.slice(5)}-${key.slice(0, 4)}`;
};

/** Group ascending YYYY-MM months. `through` is the latest month the data covers. */
export function bucketMonths(months: string[], period: Period, through?: string): Bucket[] {
  if (!months.length) return [];
  const size = SIZE[period];
  const first = monthIndex(months[0]!);
  const last = monthIndex(through ?? months[months.length - 1]!);
  const out: Bucket[] = [];
  let current = -1;
  months.forEach((month, i) => {
    const key = Math.floor(monthIndex(month) / size);
    if (key !== current) {
      current = key;
      const year = month.slice(0, 4);
      const quarter = quarterKey(month);
      out.push({
        label:
          period === 'month'
            ? fmtMon(month)
            : period === 'year'
              ? year
              : `${quarter.slice(5)} ${year}`,
        idx: [],
        from: month,
        to: month,
        span: Math.min(last, key * size + size - 1) - Math.max(first, key * size) + 1,
        search: period === 'month' ? month : period === 'year' ? year : quarter,
      });
    }
    const bucket = out[out.length - 1]!;
    bucket.idx.push(i);
    bucket.to = month;
  });
  return out;
}

/** Bucket positions that show the months `from` to `to`. */
export function windowForRange(
  buckets: Bucket[],
  range: { from: string; to: string },
): { startValue: number; endValue: number } {
  const start = buckets.findIndex((b) => b.to >= range.from);
  let end = buckets.length - 1;
  while (end > 0 && buckets[end]!.from > range.to) end--;
  return { startValue: Math.min(start < 0 ? end : start, end), endValue: end };
}

interface State {
  period: Period;
  /** Months the user zoomed or panned to; unset shows each grouping's default. */
  range?: { from: string; to: string };
}

const states = new Map<string, State>();

/**
 * Groups a chart's months and draws its toggle (`#<id>-period`). `through` is the latest month
 * the data covers; `rerender` draws the chart again after a pick.
 */
export function periodView(id: string, months: string[], rerender: () => void, through?: string) {
  const state = states.get(id) ?? { period: 'month' };
  states.set(id, state);
  const long = months.length > MIN_MONTHS;
  const period = long ? state.period : 'month';
  const buckets = bucketMonths(months, period, through);
  const n = buckets.length;
  const byLabel = (label: unknown) => buckets.findIndex((b) => b.label === label);
  const sum = (values: number[]) =>
    buckets.map((b) => b.idx.reduce((total, i) => total + values[i]!, 0));

  const toggle = document.getElementById(`${id}-period`);
  if (toggle) {
    toggle.style.display = long ? '' : 'none';
    toggle.innerHTML = (Object.keys(LABELS) as Period[])
      .map(
        (p) =>
          `<button class="btn btn-sm btn-ghost${p === period ? ' active' : ''}" type="button" data-period="${p}" aria-pressed="${p === period}">${LABELS[p]}</button>`,
      )
      .join('');
    toggle.onclick = (e) => {
      const next = (e.target as Element).closest<HTMLElement>('[data-period]')?.dataset.period;
      if (!next || next === state.period) return;
      state.period = next as Period;
      rerender();
    };
  }

  const opts: RenderChartOpts = {
    zoom: long,
    xAxisType: 'category',
    viewKey: period,
    window:
      period === 'month' && n > RECENT_MONTHS
        ? { startValue: n - RECENT_MONTHS, endValue: n - 1 }
        : undefined,
    keptWindow: () => state.range && windowForRange(buckets, state.range),
    onUserZoom: (zoomed?: ZoomWindow) => {
      const start = buckets[Number(zoomed?.startValue)];
      const end = buckets[Number(zoomed?.endValue)];
      state.range = start && end ? { from: start.from, to: end.to } : undefined;
    },
  };

  return {
    period,
    opts,
    labels: buckets.map((b) => b.label),
    sum,
    search: (v: number) => buckets[Math.round(v)]?.search ?? null,
    /** Tooltip title; says when the data only partly covers the bucket. */
    title: (label: string) => {
      const span = buckets[byLabel(label)]?.span ?? SIZE[period];
      return span < SIZE[period] ? `${label} (${span} ${span === 1 ? 'month' : 'months'})` : label;
    },
    /** Tooltip note for buckets of more than one month, over all series. */
    average:
      (...series: number[][]) =>
      (label: unknown) => {
        const i = byLabel(label);
        const span = buckets[i]?.span ?? 1;
        const total = series.reduce((all, row) => all + row[i]!, 0);
        return span > 1 ? `Monthly average: ${fmtEur2(total / span)}` : undefined;
      },
  };
}
