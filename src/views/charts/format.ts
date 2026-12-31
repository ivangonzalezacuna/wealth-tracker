import { t } from '../../i18n';
const COMPACT = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  compactDisplay: 'short',
  maximumFractionDigits: 1,
});
const COMPACT_MILLIONS = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  compactDisplay: 'short',
  maximumFractionDigits: 2,
});

export function fmtEurCompact(value: number): string {
  const n = Number(value);
  if (!isFinite(n)) return '–';
  if (n === 0) return '0\u00A0€';
  const format = Math.abs(n) >= 1e6 ? COMPACT_MILLIONS : COMPACT;
  const body = format.format(Math.abs(n)).replace('K', 'k').replace('.', ',');
  return `${n < 0 ? '\u2212' : ''}${body}\u00A0€`;
}

export function fmtPctAxis(value: number): string {
  const n = Number(value);
  if (!isFinite(n)) return '–';
  const r = Math.round(n * 10) / 10;
  const body = Math.abs(r).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  return `${r < 0 ? '\u2212' : ''}${body}%`;
}

export function monthToTime(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, 1);
}

export function gappedLine(
  months: string[],
  valueOf: (month: string) => number | null,
  showAll = false,
) {
  const values = months.map(valueOf);
  const alone = values.map(
    (v, i) => v !== null && (values[i - 1] ?? null) === null && (values[i + 1] ?? null) === null,
  );
  const points = months.map((m, i) => [monthToTime(m), values[i]] as [number, number | null]);
  if (showAll || !alone.some(Boolean)) return { data: points };
  return {
    showSymbol: true,
    symbolSize: 5,
    data: points.map((value, i) =>
      alone[i]
        ? value
        : { value, itemStyle: { opacity: 0 }, emphasis: { itemStyle: { opacity: 1 } } },
    ),
  };
}

export function timeToMonth(t: number): string {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function addMonths(t: number, months: number): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1);
}

export function nearestMonth(t: number, months: readonly string[]): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  for (const m of months) {
    const dist = Math.abs(monthToTime(m) - t);
    if (dist < bestDist) {
      best = m;
      bestDist = dist;
    }
  }
  return best;
}

const MONTH_MS = 30.436875 * 86_400_000;

export function horizonMonths(from: number, to: number, maxMonths: number): number {
  const years = Math.round((to - from) / MONTH_MS / 12);
  return Math.min(Math.max(1, years), Math.floor(maxMonths / 12)) * 12;
}

export function horizonLabel(months: number): string {
  const years = Math.round(months / 12);
  return t.charts.years(years);
}
