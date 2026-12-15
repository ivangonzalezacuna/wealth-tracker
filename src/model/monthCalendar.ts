/** Month strip model: which months of a year are logged, open to add, or out of range. */
import { formatEnglishMonth } from '../dateFormat';

type MonthCellState = 'logged' | 'next' | 'empty' | 'inactive';

export interface MonthCell {
  /** 'YYYY-MM' */
  month: string;
  /** Three-letter English month name. */
  label: string;
  state: MonthCellState;
}

const LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Last month that may be logged: the calendar month before `now` (the dialog's own maximum). */
export function lastLoggableMonth(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Months still to log: the unbroken run after the latest snapshot up to last month. Empty
 * when last month is already logged or there is no history yet. Older gaps are not included.
 */
export function dueMonths(snapDates: string[], now: Date = new Date()): string[] {
  if (snapDates.length === 0) return [];
  const last = lastLoggableMonth(now);
  const months = snapDates.map((d) => d.slice(0, 7));
  if (months.includes(last)) return [];
  const latest = months.reduce((a, b) => (a > b ? a : b));
  return monthRange(latest, last).slice(1);
}

/** First and last year worth showing in the strip (latest logged or loggable month). */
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

/** The 12 cells of `year`. Months outside first snapshot..last loggable month are inactive. */
export function monthStrip(snapDates: string[], year: number, now: Date = new Date()): MonthCell[] {
  const logged = new Set(snapDates.map((d) => d.slice(0, 7)));
  const sorted = [...logged].sort();
  const first = sorted[0] ?? '';
  const last = lastLoggableMonth(now);
  const due = new Set(dueMonths(snapDates, now));
  return LABELS.map((label, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    let state: MonthCellState = 'inactive';
    if (logged.has(month)) state = 'logged';
    else if (due.has(month)) state = 'next';
    else if (first && month > first && month < last) state = 'empty';
    return { month, label, state };
  });
}

/** "2026-03" shifted by -3 is "2025-12". */
export function shiftMonth(month: string, by: number): string {
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return Number.isNaN(+date) ? month : date.toISOString().slice(0, 7);
}

/** Months with no snapshot between the first and the last one. */
export function missingMonths(snapDates: string[]): string[] {
  const logged = new Set(snapDates.map((d) => d.slice(0, 7)));
  if (logged.size < 2) return [];
  const sorted = [...logged].sort();
  return monthRange(sorted[0]!, sorted[sorted.length - 1]!).filter((m) => !logged.has(m));
}

/** "Aug to Oct 2025" for a run of months, "Apr 2026" for a single one. */
export function monthRunLabel(first: string, last: string): string {
  if (first === last) return formatEnglishMonth(first);
  const from =
    first.slice(0, 4) === last.slice(0, 4)
      ? formatEnglishMonth(first).slice(0, 3)
      : formatEnglishMonth(first);
  return `${from} to ${formatEnglishMonth(last)}`;
}

/** Every month from `from` to `to`, both included. */
export function monthRange(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) months.push(m);
  return months;
}
