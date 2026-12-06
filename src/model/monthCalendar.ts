/** Month strip model: which months of a year are logged, open to add, or out of range. */

export type MonthCellState = 'logged' | 'next' | 'empty' | 'inactive';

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
 * The month the user should log next, or null when last month is already logged or there
 * is no history yet (first-time setup has its own guidance).
 */
export function dueMonth(snapDates: string[], now: Date = new Date()): string | null {
  if (snapDates.length === 0) return null;
  const last = lastLoggableMonth(now);
  return snapDates.some((d) => d.slice(0, 7) === last) ? null : last;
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
  return LABELS.map((label, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    let state: MonthCellState = 'inactive';
    if (logged.has(month)) state = 'logged';
    else if (first && month === last && month > first) state = 'next';
    else if (first && month > first && month < last) state = 'empty';
    return { month, label, state };
  });
}
