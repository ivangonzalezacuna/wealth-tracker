import { fmtEur, fmtEur2, fmtMon, fmtDay, esc, safeColor, kpiTile } from '../utils';
import type { PortfolioData, DivHistEntry, IntHistEntry, Transaction } from '../types';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import { attachEtfPopovers } from '../ui/etfPopover';
import { getCostBasisMethod, getHoldings } from '../store/config';
import { computeCostBasis } from '../model/costbasis';
import { bindSortedTableHeader, renderTableSection } from './tableView';
import type { ColumnDef } from './tableColumns';
import {
  createPageSizePref,
  DEFAULT_PAGE_SIZES,
  MONTH_PAGE_SIZES,
  renderPagination,
  rowsFor,
} from './pagination';
import { fmtEurCompact, renderChart } from './charts';
import { createTableState, setTablePage, setTableSort } from './tableState';

const _payPageSize = createPageSizePref('wt:div:pageSize', MONTH_PAGE_SIZES);
const _annualPageSize = createPageSizePref('wt:divAnnual:pageSize', DEFAULT_PAGE_SIZES);
let _annualPage = 1;
const _payTableState = createTableState({ sort: { key: null, dir: null }, filters: {} });
let _paymentFilter: 'all' | 'dividend' | 'interest' = 'all';
let _lastPd: PortfolioData | null = null;
let _lastTxs: Transaction[] = [];

/**
 * Renders the Dividends tab: gross/tax/net/interest KPI tiles plus the
 * combined payments list and the yearly summary. Shows the empty state if no
 * portfolio data or no income history exists yet.
 */
export function renderDividends(pd: PortfolioData | null, txs: Transaction[] = []): void {
  const hasPD = !!pd;
  const hasIncomeData =
    !!pd &&
    (pd.divHist.length > 0 || pd.intHist.length > 0 || txs.some((tx) => tx.type === 'SELL'));
  const showContent = hasPD && hasIncomeData;

  document.getElementById('div-empty')!.style.display = showContent ? 'none' : 'block';
  document.getElementById('div-content')!.style.display = showContent ? 'block' : 'none';

  const emptyTitleEl = document.getElementById('div-empty-title');
  const emptyBodyEl = document.getElementById('div-empty-body');
  if (emptyTitleEl && emptyBodyEl) {
    if (!hasPD) {
      emptyTitleEl.textContent = 'No transaction data imported';
      emptyBodyEl.textContent = 'Import your broker CSV to unlock dividend and interest tracking.';
    } else {
      emptyTitleEl.textContent = 'No dividend or interest income recorded yet';
      emptyBodyEl.textContent =
        'Income appears after importing transactions that include dividend or interest rows.';
    }
  }
  if (!showContent) return;

  _lastPd = pd;
  _lastTxs = txs;
  setTablePage(_payTableState, 1);
  _payTableState.sort = { key: null, dir: null };
  _paymentFilter = 'all';
  _annualPage = 1;

  const totalGross = pd.divHist.reduce((s, d) => s + d.gross, 0);
  document.getElementById('div-kpis')!.innerHTML = [
    kpiTile({
      label: 'Net income received',
      value: fmtEur2(pd.totalDivNet + pd.totalInterest),
      valueClass: 'pos',
      sub: 'all time',
    }),
    kpiTile({
      label: `Dividends, net${infoTip('Gross dividends minus withholding tax on imported dividend rows. A cashflow signal, not tax reporting.')}`,
      value: fmtEur2(pd.totalDivNet),
      sub: `${fmtEur2(totalGross)} gross · ${fmtEur2(Math.abs(pd.totalTax))} ${pd.totalTax < 0 ? 'tax refunded' : 'tax'}`,
    }),
    kpiTile({
      label: `Interest, net${infoTip('Interest on cash savings after imported withholding and refunds.')}`,
      value: fmtEur2(pd.totalInterest),
      sub: `${fmtEur2(pd.totalIntGross)} gross · ${pd.totalIntTax < 0 ? 'tax refunded ' : 'tax '}${fmtEur2(Math.abs(pd.totalIntTax))}`,
    }),
  ].join('');

  renderPayments(pd);
  renderAnnualSummary(pd, txs);

  attachInfoTips(document.getElementById('subview-dividends')!);
}

function renderAnnualSummary(pd: PortfolioData, txs: Transaction[]): void {
  const byYear: Record<
    string,
    {
      grossDiv: number;
      divTax: number;
      netDiv: number;
      grossInt: number;
      intTax: number;
      netInt: number;
      realizedPnL: number;
    }
  > = {};
  const ensure = (year: string) =>
    (byYear[year] ??= {
      grossDiv: 0,
      divTax: 0,
      netDiv: 0,
      grossInt: 0,
      intTax: 0,
      netInt: 0,
      realizedPnL: 0,
    });
  for (const d of pd.divHist) {
    const y = d.date.slice(0, 4);
    const row = ensure(y);
    row.grossDiv += d.gross;
    row.divTax += d.tax;
    row.netDiv += d.net;
  }
  for (const i of pd.intHist) {
    const y = i.date.slice(0, 4);
    const row = ensure(y);
    row.grossInt += i.gross;
    row.intTax += i.tax;
    row.netInt += i.net;
  }
  const realizedPnLByYear = computeRealizedPnLByYear(txs);
  for (const [year, realizedPnL] of Object.entries(realizedPnLByYear)) {
    const row = ensure(year);
    row.realizedPnL += realizedPnL;
  }

  const years = Object.keys(byYear).sort().reverse();
  renderYearChart(
    [...years].reverse(),
    (y) => byYear[y].netDiv + byYear[y].netInt + byYear[y].realizedPnL,
  );
  const target = document.getElementById('div-annual');
  if (!target) return;
  if (!years.length) {
    target.innerHTML = '<p class="note">No yearly income data available yet.</p>';
    renderPagination('div-annual-pagination', 1, 1, () => {});
    return;
  }

  function computeRealizedPnLByYear(txs: Transaction[]): Record<string, number> {
    const method = getCostBasisMethod();
    const txsByYear = txs
      .filter((tx) => tx.date && (tx.type === 'BUY' || tx.type === 'SELL'))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (!txsByYear.length) return {};

    const years = Array.from(new Set(txsByYear.map((tx) => tx.date.slice(0, 4)))).sort();
    const out: Record<string, number> = {};
    let runningRealized = 0;
    for (const year of years) {
      const cumulative = txsByYear.filter((tx) => tx.date.slice(0, 4) <= year);
      const basisByIsin = computeCostBasis(cumulative, method);
      const totalRealized = Object.values(basisByIsin).reduce(
        (sum, basis) => sum + basis.realizedPnL,
        0,
      );
      out[year] = totalRealized - runningRealized;
      runningRealized = totalRealized;
    }
    return out;
  }
  const annualSize = rowsFor('div-annual-pagination', _annualPageSize.size, years.length);
  const totalPages = Math.max(1, Math.ceil(years.length / annualSize));
  if (_annualPage > totalPages) _annualPage = totalPages;
  const pageYears = years.slice((_annualPage - 1) * annualSize, _annualPage * annualSize);

  const rows = pageYears
    .map((y) => {
      const r = byYear[y];
      const benefitsNet = r.netDiv + r.netInt + r.realizedPnL;
      const taxesPaid = r.divTax + r.intTax;
      const taxesPaidColor =
        taxesPaid > 0 ? 'var(--neg)' : taxesPaid < 0 ? 'var(--pos)' : 'var(--ink-3)';
      const cell = (label: string, value: number, color = ''): string =>
        `<div class="annual-cell"><span class="annual-cell-label">${label}</span><span class="annual-cell-val"${color ? ` style="color:${color}"` : ''}>${Math.abs(value) > 1e-9 ? fmtEur(value) : '-'}</span></div>`;
      return `<div class="tbl-row annual-row" role="row" data-annual-year="${y}">
        <div class="annual-head"><span class="annual-year">${y}</span><span class="annual-net" style="color:${benefitsNet >= 0 ? 'var(--pos)' : 'var(--neg)'}">${fmtEur2(benefitsNet)}</span></div>
        <div class="annual-split">${cell('Dividends', r.netDiv)}${cell('Savings', r.netInt)}${cell('Sales', r.realizedPnL)}${cell('Tax withheld', taxesPaid, taxesPaidColor)}</div>
      </div>`;
    })
    .join('');
  target.innerHTML = `<div class="tbl" role="table" aria-label="Annual income summary">
    <div id="div-annual-table">
      <div class="tbl-row th annual-row" role="row">
        <div>Year${infoTip('Tax withheld is the dividend and savings tax imported during the year, a refund shows as a negative amount. A personal tracking signal, not tax filing guidance.')}</div>
        <div class="u-right">Net benefits${infoTip('Net dividends + net savings interest + realized profit/loss from sells for the year. A personal tracking total, not a tax calculation.')}</div>
      </div>
      ${rows}
    </div>
  </div>`;
  attachInfoTips(target);
  renderPagination(
    'div-annual-pagination',
    _annualPage,
    totalPages,
    (p) => {
      _annualPage = p;
      renderAnnualSummary(_lastPd!, _lastTxs);
    },
    {
      totalItems: years.length,
      pageSize: annualSize,
      pageSizeOptions: _annualPageSize.options,
      itemLabel: 'years',
      onPageSizeChange: (size) => {
        _annualPageSize.set(size);
        _annualPage = 1;
        renderAnnualSummary(_lastPd!, _lastTxs);
      },
    },
  );
}

/** Net income per year, the latest year in the brand colour. */
function renderYearChart(years: string[], netOf: (year: string) => number): void {
  const host = document.getElementById('c-div-year');
  if (!host) return;
  host.parentElement!.hidden = years.length === 0;
  if (!years.length) return;
  renderChart(
    'c-div-year',
    ({ tokens: t }) => ({
      tooltip: { trigger: 'axis', confine: true },
      grid: { left: 4, right: 8, top: 30, bottom: 4, containLabel: true },
      xAxis: { type: 'category', data: years, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: (v: number) => fmtEurCompact(v) } },
      series: [
        {
          name: 'Net',
          type: 'bar',
          barMaxWidth: 28,
          data: years.map((y, i) => ({
            value: Math.round(netOf(y) * 100) / 100,
            itemStyle: { color: i === years.length - 1 ? t.brand : t.series2 },
          })),
        },
      ],
    }),
    { valueFormatter: (v) => fmtEur2(v) },
  );
}

type PaymentKind = 'dividend' | 'interest';

interface Payment {
  kind: PaymentKind;
  date: string;
  gross: number;
  tax: number;
  net: number;
  isin: string;
  shortName: string;
  color: string;
}

function allPayments(pd: PortfolioData): Payment[] {
  const dividends = pd.divHist.map((d: DivHistEntry) => ({
    kind: 'dividend' as const,
    date: d.date,
    gross: d.gross,
    tax: d.tax,
    net: d.net,
    isin: d.isin,
    shortName: d.shortName,
    color: d.color,
  }));
  const interest = pd.intHist.map((i: IntHistEntry) => ({
    kind: 'interest' as const,
    date: i.date,
    gross: i.gross,
    tax: i.tax,
    net: i.net,
    isin: '',
    shortName: 'Savings',
    color: '',
  }));
  // Newest first; interest is dated by month, so it sorts after the days of that month.
  return [...dividends, ...interest].sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : 0,
  );
}

const KIND_LABEL: Record<PaymentKind, string> = { dividend: 'Dividend', interest: 'Interest' };

function paymentColumns(pd: PortfolioData): ColumnDef<Payment>[] {
  // Build ISIN → name lookup from holdings config, falling back to position data
  const nameMap: Record<string, string> = {};
  for (const h of getHoldings()) {
    if (h.name) nameMap[h.isin] = h.name;
  }
  if (pd.etfs) {
    for (const [isin, pos] of Object.entries(pd.etfs)) {
      if (!nameMap[isin] && pos.name) nameMap[isin] = pos.name;
    }
  }
  const when = (p: Payment) => (p.kind === 'interest' ? fmtMon(p.date) : fmtDay(p.date));
  const tone = (tax: number) => (tax > 0 ? '--neg' : tax < 0 ? '--pos' : '--ink-3');

  return [
    {
      key: 'date',
      label: 'Source / date',
      sortValue: (p) => p.date,
      cell: (p) => {
        const name =
          p.kind === 'dividend'
            ? `<span data-etf-isin="${esc(p.isin)}" data-etf-name="${esc(nameMap[p.isin] || '')}">${esc(p.shortName)}</span>`
            : esc(p.shortName);
        const swatch = p.color
          ? `<span class="leg-sq" style="background:${safeColor(p.color)}"></span>`
          : '';
        return `<div class="u-font-weight-500 u-font-size-12px">${swatch}${name}<span class="pay-phone"> · ${KIND_LABEL[p.kind]}</span></div><div class="u-font-size-11px u-color-ink-3">${when(p)}<span class="pay-phone"> · gross ${fmtEur2(p.gross)} · tax ${fmtEur2(p.tax)}</span></div>`;
      },
    },
    {
      key: 'kind',
      label: 'Type',
      sortValue: (p) => p.kind,
      cell: (p) => `<span class="u-ink-2">${KIND_LABEL[p.kind]}</span>`,
    },
    {
      key: 'gross',
      label: 'Gross',
      align: 'right',
      sortValue: (p) => p.gross,
      cell: (p) => `<span class="u-ink-2">${fmtEur2(p.gross)}</span>`,
    },
    {
      key: 'tax',
      label: 'Tax',
      align: 'right',
      sortValue: (p) => p.tax,
      cell: (p) =>
        `<span style="color:var(${tone(p.tax)})" aria-label="Tax ${fmtEur2(p.tax)}">${fmtEur2(p.tax)}</span>`,
    },
    {
      key: 'net',
      label: 'Net',
      align: 'right',
      sortValue: (p) => p.net,
      cell: (p) => `<span class="u-pos u-medium">${fmtEur2(p.net)}</span>`,
    },
  ];
}

function renderPayments(pd: PortfolioData): void {
  const all = allPayments(pd);
  const hasBoth = pd.divHist.length > 0 && pd.intHist.length > 0;
  const filter = hasBoth ? _paymentFilter : 'all';
  const list = filter === 'all' ? all : all.filter((p) => p.kind === filter);

  const toggle = document.getElementById('div-filter');
  if (toggle) {
    toggle.hidden = !hasBoth;
    const counts: Record<string, number> = {
      all: all.length,
      dividend: all.filter((p) => p.kind === 'dividend').length,
      interest: all.filter((p) => p.kind === 'interest').length,
    };
    toggle.querySelectorAll<HTMLElement>('[data-kind]').forEach((b) => {
      const kind = b.dataset.kind || 'all';
      const base = b.dataset.label ?? (b.dataset.label = b.textContent || '');
      b.innerHTML = `${esc(base)}<span class="chip-count">${counts[kind] ?? 0}</span>`;
      const on = b.dataset.kind === filter;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    toggle.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-kind]');
      if (!button) return;
      _paymentFilter = button.dataset.kind as 'all' | PaymentKind;
      setTablePage(_payTableState, 1);
      renderPayments(_lastPd || pd);
    };
  }

  const sum = (pick: (p: Payment) => number) => list.reduce((s, p) => s + pick(p), 0);
  const { page, totalPages } = renderTableSection({
    container: document.getElementById('div-history'),
    items: list,
    columns: paymentColumns(pd),
    sortState: _payTableState.sort,
    page: _payTableState.page,
    pageSize: rowsFor('div-pagination', _payPageSize.size, list.length),
    rowClassName: 'tbl-row pay-row',
    headerId: 'div-table-header',
    emptyHtml:
      '<p class="note">No dividend or interest payments recorded yet. Import transactions with those rows to populate this table.</p>',
    footerHtml: `<div class="u-border-top-1px-solid-line-2 u-margin-top-4px tbl-row pay-row" role="row">
      <div class="u-medium">Total</div><div></div>
      <div class="u-right u-medium">${fmtEur2(sum((p) => p.gross))}</div>
      <div class="u-right">${fmtEur2(sum((p) => p.tax))}</div>
      <div class="u-right u-pos u-medium">${fmtEur2(sum((p) => p.net))}</div>
    </div>`,
  });
  setTablePage(_payTableState, page);

  const pagination = document.getElementById('div-pagination');
  if (pagination) {
    pagination.style.display = list.length ? '' : 'none';
    if (!list.length) pagination.innerHTML = '';
  }
  if (list.length) {
    bindSortedTableHeader(
      document.getElementById('div-table-header'),
      _payTableState.sort,
      (newState) => {
        setTableSort(_payTableState, newState);
        renderPayments(pd);
      },
    );
  }
  const table = document.getElementById('div-history');
  if (table) attachEtfPopovers(table);

  renderPagination(
    'div-pagination',
    _payTableState.page,
    totalPages,
    (p) => {
      setTablePage(_payTableState, p);
      renderPayments(_lastPd || pd);
    },
    {
      totalItems: list.length,
      pageSize: rowsFor('div-pagination', _payPageSize.size, list.length),
      pageSizeOptions: _payPageSize.options,
      itemLabel: 'payments',
      onPageSizeChange: (size) => {
        _payPageSize.set(size);
        setTablePage(_payTableState, 1);
        renderPayments(_lastPd || pd);
      },
    },
  );
}
