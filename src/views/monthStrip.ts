/** Snapshot month strip: 12 cells per year above the snapshot history. */
import { dueMonths, monthStrip, stripYearRange, type MonthCell } from '../model/monthCalendar';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface MonthStripOptions {
  /** Open the snapshot dialog on this 'YYYY-MM'. */
  onAdd: (month: string) => void;
  /** Show the existing snapshot row for this 'YYYY-MM'. */
  onReveal: (month: string) => void;
  readOnly?: boolean;
  now?: Date;
}

let _year: number | null = null;
let _rerender: (() => void) | null = null;

/** Turn the strip to the year of a snapshot that was opened from elsewhere. */
export function showStripYear(month: string): void {
  _year = Number(month.slice(0, 4));
  _rerender?.();
}

function cellLabel(c: MonthCell, readOnly: boolean): string {
  const name = `${MONTH_NAMES[Number(c.month.slice(5)) - 1]} ${c.month.slice(0, 4)}`;
  if (c.state === 'logged') return `${name}, logged, show snapshot`;
  if (c.state === 'inactive') return `${name}, outside your history`;
  return readOnly ? `${name}, not logged` : `${name}, not logged, add snapshot`;
}

export function renderMonthStrip(
  host: HTMLElement,
  snapDates: string[],
  opts: MonthStripOptions,
): void {
  const now = opts.now ?? new Date();
  const range = stripYearRange(snapDates, now);
  if (!range) {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  host.hidden = false;
  _rerender = () => renderMonthStrip(host, snapDates, opts);
  const latestYear = Number(
    snapDates
      .map((d) => d.slice(0, 4))
      .sort()
      .pop(),
  );
  const due = dueMonths(snapDates, now);
  if (_year === null || _year < range.first || _year > range.last)
    _year = due.length ? Number(due[0].slice(0, 4)) : latestYear;
  const year = _year;
  const readOnly = !!opts.readOnly;
  host.classList.toggle('is-due', due.length > 0);

  const head = document.createElement('div');
  head.className = 'month-strip-head';
  const mk = (dir: -1 | 1, glyph: string, disabled: boolean) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-ghost btn-sm month-strip-nav';
    b.textContent = glyph;
    b.disabled = disabled;
    b.setAttribute('aria-label', dir < 0 ? 'Previous year' : 'Next year');
    b.addEventListener('click', () => {
      _year = year + dir;
      renderMonthStrip(host, snapDates, opts);
    });
    return b;
  };
  const title = document.createElement('span');
  title.className = 'month-strip-year';
  title.textContent = String(year);
  head.append(mk(-1, '‹', year <= range.first), title, mk(1, '›', year >= range.last));

  const grid = document.createElement('div');
  grid.className = 'month-strip-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `Snapshots logged in ${year}`);
  const cells = monthStrip(snapDates, year, now);
  const tabbable = cells.findIndex((c) => c.state !== 'inactive');
  const buttons: HTMLButtonElement[] = [];
  cells.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `month-cell is-${c.state}`;
    b.dataset.month = c.month;
    b.setAttribute('aria-label', cellLabel(c, readOnly));
    b.tabIndex = i === tabbable ? 0 : -1;
    b.textContent = c.label;
    const actionable = c.state === 'logged' || (!readOnly && c.state !== 'inactive');
    if (!actionable) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', () => {
      if (c.state === 'logged') opts.onReveal(c.month);
      else if (actionable) opts.onAdd(c.month);
    });
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      let j = i + step;
      while (j >= 0 && j < buttons.length && cells[j].state === 'inactive') j += step;
      if (j < 0 || j >= buttons.length) return;
      buttons.forEach((x, k) => (x.tabIndex = k === j ? 0 : -1));
      buttons[j].focus();
    });
    buttons.push(b);
    grid.append(b);
  });

  host.replaceChildren(head, grid);
}
