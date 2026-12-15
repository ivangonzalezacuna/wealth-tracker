import { annualReturnsFromMonthlyReturns, type InvestmentReturnPoint } from '../model/insights';
import { attachInfoTips, infoTip } from '../ui/infoTip';
import {
  createDialogController,
  DIALOG_BUTTON_FOCUSABLES,
  openDialogShell,
} from '../ui/modalShell';
import { esc, fmtEurSigned, fmtFixed } from '../utils';
import { ARROW_LEFT_ICON, ARROW_RIGHT_ICON } from './icons';
import { createPageSizePref, DEFAULT_PAGE_SIZES, renderPagination, rowsFor } from './pagination';

const MIN_MONTHS = 24;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const PAGINATION_ID = 'an-returns-pagination';

interface YearReturns {
  year: number;
  total: number;
  isPartial: boolean;
  monthsCount: number;
  market: number;
  flows: number;
  months: (number | null)[];
  /** Months each cell's return covers. */
  spans: number[];
}

const pageSizePref = createPageSizePref('wt:returns:pageSize', DEFAULT_PAGE_SIZES);
const dialog = createDialogController<void>(undefined);
let page = 1;
let years: YearReturns[] = [];

function pct(r: number): string {
  const size = fmtFixed(Math.abs(r * 100), 1);
  return `${size === '0,0' ? '' : r > 0 ? '+' : '−'}${size}%`;
}
const fit = (text: string) =>
  `<span class="ret-fit" style="--len:${text.length}">${esc(text)}</span>`;
const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
const returnTone = (r: number) => (pct(r) === '0.0%' ? '' : tone(r));

function level(r: number | null): string {
  if (r === null) return 'ret-none';
  const size = Math.abs(r);
  const step = size < 0.0075 ? 1 : size < 0.02 ? 2 : size < 0.04 ? 3 : 4;
  return `ret-${tone(r) || 'pos'} ret-s${step}`;
}

function buildYears(points: InvestmentReturnPoint[]): YearReturns[] {
  return annualReturnsFromMonthlyReturns(points)
    .map((a) => {
      const inYear = points.filter((p) => Number(p.date.slice(0, 4)) === a.year);
      const months: (number | null)[] = Array(12).fill(null);
      const spans: number[] = Array(12).fill(1);
      for (const p of inYear) {
        const index = Number(p.date.slice(5, 7)) - 1;
        months[index] = p.return;
        spans[index] = p.months;
      }
      return {
        year: a.year,
        total: a.return,
        isPartial: a.isPartial,
        monthsCount: a.monthsCount,
        market: inYear.reduce((s, p) => s + p.endValue - p.startValue - p.externalFlow, 0),
        flows: inYear.reduce((s, p) => s + p.externalFlow, 0),
        months,
        spans,
      };
    })
    .sort((a, b) => b.year - a.year);
}

function rowHtml(y: YearReturns): string {
  const cells = y.months
    .map(
      (r, i) =>
        `<span class="ret-cell ${level(r)}${y.spans[i] > 1 ? ' ret-multi' : ''}">${r === null ? '' : fit(pct(r))}</span>`,
    )
    .join('');
  const note = y.isPartial ? `, ${y.monthsCount} of 12 months` : '';
  const coverage = y.year === new Date().getFullYear() ? 'so far' : `${y.monthsCount} mo`;
  return `<button type="button" class="ret-row ret-year" data-year="${y.year}" aria-haspopup="dialog" aria-label="${y.year}: ${pct(y.total)}${note}">
    <span class="ret-name">${y.year}${y.isPartial ? `<span class="ret-coverage">${coverage}</span>` : ''}</span>${cells}<span class="ret-total" data-tone="${returnTone(y.total)}">${fit(pct(y.total))}</span>
  </button>`;
}

function renderList(): void {
  const el = document.getElementById('an-returns');
  if (!el) return;
  const size = rowsFor(PAGINATION_ID, pageSizePref.size, years.length);
  const totalPages = Math.max(1, Math.ceil(years.length / size));
  page = Math.min(page, totalPages);
  const head = MONTHS.map((m) => `<span>${m[0]}</span>`).join('');
  el.innerHTML = `<div class="ret-row ret-head" aria-hidden="true"><span></span>${head}<span class="ret-total">Year</span></div>
    ${years
      .slice((page - 1) * size, page * size)
      .map(rowHtml)
      .join('')}`;
  for (const row of el.querySelectorAll<HTMLElement>('.ret-year')) {
    row.addEventListener('click', () => openYear(Number(row.dataset.year)));
  }
  renderPagination(
    PAGINATION_ID,
    page,
    totalPages,
    (p) => {
      page = p;
      renderList();
    },
    {
      totalItems: years.length,
      pageSize: size,
      pageSizeOptions: pageSizePref.options,
      itemLabel: 'years',
      onPageSizeChange: (next) => {
        pageSizePref.set(next);
        page = 1;
        renderList();
      },
    },
  );
}

function detailHtml(y: YearReturns): string {
  const months = y.months
    .map(
      (r, i) =>
        `<div class="ret-tile ${level(r)}${y.spans[i] > 1 ? ' ret-multi' : ''}"><span>${MONTHS[i]}${y.spans[i] > 1 ? ` · ${y.spans[i]} mo` : ''}</span><strong>${r === null ? '<span class="sr-only">No data</span>&nbsp;' : fit(pct(r))}</strong></div>`,
    )
    .join('');
  const stat = (label: string, value: string, color = '', tip = '') =>
    `<div><div class="ret-stat-label">${label}${tip ? infoTip(tip) : ''}</div><div class="ret-stat-value" data-tone="${color}">${fit(value)}</div></div>`;
  return `<div class="ret-stats">
      ${stat('Return', pct(y.total), returnTone(y.total))}
      ${stat('Market gain', fmtEurSigned(y.market, 2), tone(y.market), 'Change in investment value that is not explained by deposits or withdrawals: price moves, dividends and interest kept in the accounts.')}
      ${stat('Net added', fmtEurSigned(y.flows, 2), '', 'Recorded deposits minus withdrawals into investment accounts during the year.')}
    </div>
    <div class="ret-tiles">${months}</div>`;
}

function openYear(year: number): void {
  dialog.begin(() => {});
  const overlay = document.createElement('div');
  overlay.className = 'dialog-overlay returns-dialog-overlay';
  overlay.innerHTML = `<div class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="returns-dialog-title">
    <div class="dialog-header ret-nav">
      <button type="button" class="btn btn-ghost js-ret-prev" aria-label="Previous year">${ARROW_LEFT_ICON}</button>
      <div class="dialog-title" id="returns-dialog-title" aria-live="polite"></div>
      <button type="button" class="btn btn-ghost js-ret-next" aria-label="Next year">${ARROW_RIGHT_ICON}</button>
    </div>
    <div class="js-ret-body"></div>
    <div class="dialog-actions"><p class="note ret-note js-ret-note"></p><button type="button" class="btn btn-sm btn-ghost js-ret-close">Close</button></div>
  </div>`;
  const find = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!;
  const prev = find<HTMLButtonElement>('.js-ret-prev');
  const next = find<HTMLButtonElement>('.js-ret-next');
  let index = years.findIndex((y) => y.year === year);
  const show = () => {
    const y = years[index];
    find('.dialog-title').textContent = String(y.year);
    find('.js-ret-body').innerHTML = detailHtml(y);
    attachInfoTips(find('.js-ret-body'));
    find('.js-ret-note').textContent = y.isPartial
      ? `${y.monthsCount} of 12 months, not a full year.`
      : '';
    prev.disabled = index >= years.length - 1;
    next.disabled = index <= 0;
  };
  const step = (by: number) => {
    index += by;
    show();
    // A disabled button drops focus out of the dialog.
    if (document.activeElement === document.body) find('.js-ret-close').focus();
  };
  prev.addEventListener('click', () => step(1));
  next.addEventListener('click', () => step(-1));
  show();
  openDialogShell(dialog, {
    overlay,
    onDismiss: () => dialog.dismiss(),
    onCancel: () => dialog.dismiss(),
    cancelSelector: '.js-ret-close',
    focusablesSelector: DIALOG_BUTTON_FOCUSABLES,
    initialFocusSelector: '.js-ret-close',
  });
}

export function renderReturns(points: InvestmentReturnPoint[]): void {
  const el = document.getElementById('an-returns');
  if (!el) return;
  const card = el.closest('.card');
  const count = points.reduce((sum, p) => sum + p.months, 0);
  const locked = count < MIN_MONTHS;
  card?.classList.toggle('card-locked', locked);
  if (locked) {
    years = [];
    el.innerHTML = `<p class="note">${
      count
        ? `Heatmap unlocks after 24 recorded months. You have ${count}.`
        : 'Add more monthly investment snapshots to see the return heatmap.'
    }</p>`;
    const pager = document.getElementById(PAGINATION_ID);
    if (pager) pager.innerHTML = '';
    return;
  }
  years = buildYears(points);
  page = 1;
  renderList();
}
