import { t } from '../i18n';
import { formatMonth, shortMonths } from '../dateFormat';

type MonthCellState = 'logged' | 'next' | 'empty' | 'inactive';

export interface MonthCell {
  month: string;
  label: string;
  state: MonthCellState;
}

export function lastLoggableMonth(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function dueMonths(snapDates: string[], now: Date = new Date()): string[] {
  if (snapDates.length === 0) return [];
  const last = lastLoggableMonth(now);
  const months = snapDates.map((d) => d.slice(0, 7));
  if (months.includes(last)) return [];
  const latest = months.reduce((a, b) => (a > b ? a : b));
  return monthRange(latest, last).slice(1);
}

export function stripYearRange(
  snapDates: string[],
  now: Date = new Date(),
): { first: number; last: number } | null {
  if (snapDates.length === 0) return null;
  const months = snapDates.map((d) => d.slice(0, 7)).sort();
  const lastMonth =
    months[months.length - 1] > lastLoggableMonth(now)
      ? months[months.length - 1]
      : lastLoggableMonth(now);
  return { first: Number(months[0].slice(0, 4)), last: Number(lastMonth.slice(0, 4)) };
}

export function monthStrip(snapDates: string[], year: number, now: Date = new Date()): MonthCell[] {
  const logged = new Set(snapDates.map((d) => d.slice(0, 7)));
  const sorted = [...logged].sort();
  const first = sorted[0] ?? '';
  const last = lastLoggableMonth(now);
  const due = new Set(dueMonths(snapDates, now));
  return shortMonths().map((label, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    let state: MonthCellState = 'inactive';
    if (logged.has(month)) state = 'logged';
    else if (due.has(month)) state = 'next';
    else if (first && month > first && month < last) state = 'empty';
    return { month, label, state };
  });
}

export function shiftMonth(month: string, by: number): string {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return Number.isNaN(+date) ? month : date.toISOString().slice(0, 7);
}

export function missingMonths(snapDates: string[]): string[] {
  const logged = new Set(snapDates.map((d) => d.slice(0, 7)));
  if (logged.size < 2) return [];
  const sorted = [...logged].sort();
  return monthRange(sorted[0]!, sorted[sorted.length - 1]!).filter((m) => !logged.has(m));
}

export function monthRunLabel(first: string, last: string): string {
  if (first === last) return formatMonth(first);
  const from =
    first.slice(0, 4) === last.slice(0, 4) ? formatMonth(first).slice(0, 3) : formatMonth(first);
  return t.networth.monthSpan(from, formatMonth(last));
}

export function monthRange(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) months.push(m);
  return months;
}
