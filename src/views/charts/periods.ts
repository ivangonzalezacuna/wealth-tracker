import { t } from '../../i18n';

import { fmtEur2, fmtMon } from '../../utils';
import type { RenderChartOpts, ZoomWindow } from './registry';

export type Period = 'month' | 'quarter' | 'year';

export interface Bucket {
  label: string;
  idx: number[];
  from: string;
  to: string;
  span: number;
  search: string;
}

const SIZE: Record<Period, number> = { month: 1, quarter: 3, year: 12 };
const LABELS: Record<Period, string> = t.charts.periods;
const MIN_MONTHS = 12;
const RECENT_MONTHS = 24;

const monthIndex = (ym: string): number => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;

export const quarterKey = (date: string): string =>
  `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;

export const quarterSearchText = (date: string): string => {
  const key = quarterKey(date);
  return `${key} ${key.slice(5)}-${key.slice(0, 4)}`;
};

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
  range?: { from: string; to: string };
}

const states = new Map<string, State>();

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
    title: (label: string) => {
      const span = buckets[byLabel(label)]?.span ?? SIZE[period];
      return span < SIZE[period] ? t.charts.partial(label, span) : label;
    },
    average:
      (...series: number[][]) =>
      (label: unknown) => {
        const i = byLabel(label);
        const span = buckets[i]?.span ?? 1;
        const total = series.reduce((all, row) => all + row[i]!, 0);
        return span > 1 ? t.charts.monthlyAverage(fmtEur2(total / span)) : undefined;
      },
  };
}
