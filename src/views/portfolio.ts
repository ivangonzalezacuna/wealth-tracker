import { DEFAULT_ITEM_COLOR } from '../colors';
import { holdingColor, plural } from '../utils';
import {
  fmtEur,
  fmtEur2,
  fmtMon,
  fmtShares,
  fmtEurNeg,
  fmtPctNeg,
  fmtEurSigned,
  fmtPctSigned,
  fmtPctVal,
  esc,
  safeColor,
  kpiTile,
  showNote,
} from '../utils';
import {
  getAccounts,
  getAlertSettings,
  getCalibrationInterval,
  getHoldings,
  getISIN_ORDER,
  getMETA,
  getMonthlyContribBudget,
} from '../store/config';
import {
  allInvestmentAccountsValue,
  isAccountClosedInMonth,
  isAccountOpenNow,
} from '../model/accounts';
import { accountPositionValues, aggregatePositionValues } from '../model/snapshotPositions';
import { splitHoldings, computeFeeDrag } from '../model/holdings';
import { computeDrift, maxDrift, computeRebalancePlan, driftStatus } from '../model/drift';
import type { DriftEntry } from '../model/drift';
import type { PortfolioData, Snapshot, EtfPosition, Holding, HoldingKind } from '../types';
import { isAccumulating, KINDS } from '../model/holdingKinds';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import { applyAttention } from '../ui/attention';
import {
  bindChipGroup,
  bindSearchClear,
  chipGroupHtml,
  revealActiveChip,
  searchHtml,
} from '../ui/filterBar';
import { attachScrollHint } from '../ui/scrollHint';
import { attachEtfPopovers } from '../ui/etfPopover';
import { createPageSizePref, DEFAULT_PAGE_SIZES, renderPagination, rowsFor } from './pagination';
import type { ColumnDef } from './tableColumns';
import { renderTableHeader, renderTableRow } from './tableColumns';
import { bindExpandableRows, restoreExpandableRows } from './expandableRows';
import { bindSortedTableHeader, sortAndPaginate } from './tableView';
import { isCollapsed, setCollapsed } from '../ui/collapseState';
import {
  disposeChart,
  drillHint,
  renderChart,
  toRgba,
  tooltipHint,
  type ChartTokens,
} from './charts';
import { revealElement } from './drill';
import {
  createTableState,
  getTableFilter,
  setTableFilter,
  setTablePage,
  setTableSort,
} from './tableState';

/**
 * Extract per-ETF market values from a snapshot.
 * Values are summed across investment accounts for each ISIN.
 */
function extractSnapEtfValues(snap: Snapshot | null): Record<string, number> {
  return aggregatePositionValues(snap);
}

type HoldingRow =
  | (EtfPosition & { kind: 'ledger' })
  | (Pick<Holding, 'isin' | 'name' | 'shortName' | 'color' | 'active'> & {
      acc: boolean;
      kind: 'valuation';
    });

let _holdingSnapshot: Snapshot | null = null;

/** One label and value line of a summary card. Both arguments are trusted markup. */
function summaryRow(label: string, value: string, tone = ''): string {
  return `<div class="row"><div class="row-label">${label}</div><div class="row-val ${tone}">${value}</div></div>`;
}

function positionAccounts(isin: string): ReturnType<typeof getAccounts> {
  if (!_holdingSnapshot) return [];
  return getAccounts().filter(
    (account) =>
      (accountPositionValues(_holdingSnapshot!, account.id || account.key || '')[isin] || 0) > 0,
  );
}

function holdingRows(pd: PortfolioData, snap: Snapshot | null): HoldingRow[] {
  const rows = new Map<string, HoldingRow>(
    Object.values(pd.etfs).map((position) => [position.isin, { ...position, kind: 'ledger' }]),
  );
  const config = new Map(getHoldings().map((holding) => [holding.isin, holding]));
  for (const isin of Object.keys(extractSnapEtfValues(snap))) {
    if (rows.has(isin)) continue;
    const holding = config.get(isin);
    rows.set(isin, {
      kind: 'valuation',
      isin,
      name: holding?.name || isin,
      shortName: holding?.shortName || isin,
      color: holding?.color || DEFAULT_ITEM_COLOR,
      acc: isAccumulating(holding),
      active: holding?.active ?? false,
    });
  }
  const order = getISIN_ORDER();
  return [...rows.values()]
    .sort((a, b) => {
      const ai = order.indexOf(a.isin);
      const bi = order.indexOf(b.isin);
      return (ai < 0 ? Infinity : ai) - (bi < 0 ? Infinity : bi);
    })
    .map((row, i) => ({ ...row, color: holdingColor(row.color, i) }));
}

function isExitedRow(row: HoldingRow): boolean {
  return (
    row.kind === 'ledger' && (row.exited || row.shares < 1e-6) && !positionAccounts(row.isin).length
  );
}

type DriftValuationMode = 'cost' | 'market';

interface DriftValuationPolicy {
  mode: DriftValuationMode;
  latestSnapshot: Snapshot | null;
  snapEtfValues: Record<string, number>;
  snapEtfValuesForDrift: Record<string, number> | undefined;
  totalValue: number;
  hasHeldPositions: boolean;
  hasAnySnapshotEtfValues: boolean;
  hasPartialSnapshotCoverage: boolean;
  /** Investment accounts left out of market drift because they have no ETF values. */
  leftOut: string[];
}

function getDriftValuationPolicy(pd: PortfolioData, snaps: Snapshot[]): DriftValuationPolicy {
  const latestSnapshot = snaps.length > 0 ? snaps[snaps.length - 1] : null;
  const snapEtfValues = extractSnapEtfValues(latestSnapshot);
  const hasAnySnapshotEtfValues = Object.keys(snapEtfValues).length > 0;
  const allEtfs = Object.values(pd.etfs);
  const { held } = splitHoldings(allEtfs as (EtfPosition & { [key: string]: unknown })[]);
  const hasHeldPositions =
    held.length > 0 || Object.values(snapEtfValues).some((value) => value > 0);
  const heldWithSnapshotValueCount = held.filter((e) => snapEtfValues[e.isin] !== undefined).length;
  const hasFullCoverage = hasHeldPositions && heldWithSnapshotValueCount === held.length;
  const hasPartialSnapshotCoverage = hasAnySnapshotEtfValues && !hasFullCoverage;
  const mode: DriftValuationMode = hasFullCoverage ? 'market' : 'cost';
  const primaryInvTotal = allInvestmentAccountsValue(latestSnapshot, getAccounts());
  let totalValue =
    !hasHeldPositions || mode === 'market' ? (primaryInvTotal ?? pd.totalInv) : pd.totalInv;
  let leftOut: string[] = [];
  if (mode === 'market') {
    const investment = getAccounts().filter((a) => a.moneyType?.toLowerCase() === 'investment');
    const valued = investment.filter(
      (a) => Object.keys(accountPositionValues(latestSnapshot, a.id || a.key || '')).length > 0,
    );
    if (valued.length) {
      totalValue = allInvestmentAccountsValue(latestSnapshot, valued) ?? totalValue;
      leftOut = investment
        .filter((a) => !valued.includes(a) && allInvestmentAccountsValue(latestSnapshot, [a]))
        .map((a) => a.label);
    }
  }
  const driftValues = mode === 'market' ? { ...snapEtfValues } : undefined;

  return {
    mode,
    latestSnapshot,
    snapEtfValues,
    snapEtfValuesForDrift: driftValues,
    totalValue,
    hasHeldPositions,
    hasAnySnapshotEtfValues,
    hasPartialSnapshotCoverage,
    leftOut,
  };
}

function portfolioDrift(pd: PortfolioData, valuation: DriftValuationPolicy): DriftEntry[] {
  const drift = computeDrift(
    getHoldings(),
    pd.etfs,
    valuation.totalValue,
    valuation.snapEtfValuesForDrift,
  );
  if (valuation.mode !== 'market' || valuation.totalValue <= 0 || drift.length === 0) return drift;
  const included = new Set(drift.map((entry) => entry.isin));
  for (const row of holdingRows(pd, valuation.latestSnapshot)) {
    const value = valuation.snapEtfValues[row.isin] || 0;
    if (included.has(row.isin) || value <= 0) continue;
    const pct = Math.round((value / valuation.totalValue) * 1000) / 10;
    drift.push({
      isin: row.isin,
      name: row.name,
      shortName: row.shortName,
      color: row.color,
      targetPct: 0,
      actualPct: pct,
      driftPct: pct,
      actualValue: value,
      targetValue: 0,
      deltaValue: value,
      valuationMode: 'market',
    });
  }
  return drift;
}

// Module-level filter state (survives re-renders)
const _holdPageSize = createPageSizePref('wt:holdings:pageSize', DEFAULT_PAGE_SIZES);
/** Latest holdings re-render (delegated filter handlers are bound once and call this). */
let _holdRender: (() => void) | null = null;
const _holdTableState = createTableState({
  sort: { key: null, dir: null },
  filters: { status: 'held', search: '', account: '' },
});

// Module-level references updated on each render (avoids stale closure in click handler)
let _pageItemsByKey = new Map<string, HoldingRow>();
let _currentColumns: ColumnDef<HoldingRow>[] = [];

// mobile-visible column count must match styles.css's #port-table mobile grid-template-columns track count
/** Single source of truth for the Holdings table's columns. `detail: true` marks
 *  columns whose values also appear in the mobile tap-to-expand panel.
 *  `detailOnly: true` marks columns that appear only in the detail panel. */
function holdingsColumns(
  pd: PortfolioData,
  snapEtfValues: Record<string, number>,
): ColumnDef<EtfPosition>[] {
  const cols: ColumnDef<EtfPosition>[] = [
    {
      key: 'shortName',
      label: 'Holding',
      sortValue: (e) => e.shortName || '',
      cellClass: () => 'hold-etf-cell',
      cell: (e) => {
        const isExited = e.exited || e.shares < 1e-6;
        return `<span class="hold-name">${esc(e.shortName)}</span><span class="hold-dot" style="background:${safeColor(e.color)};opacity:${isExited ? '0.45' : '1'}"></span>`;
      },
    },
    {
      key: 'cost',
      label: 'Purchase cost',
      align: 'right',
      sortValue: (e) => e.cost || 0,
      tip: 'What you paid for the shares you still own, from your imported transactions.',
      cellAttrs: () => 'data-weight="medium"',
      cell: (e) => {
        const pct = pd.totalInv > 0 ? (e.cost / pd.totalInv) * 100 : 0;
        return `<div class="hold-value-line"><span>${fmtEur2(e.cost)}</span></div><div class="hold-inline-meta">${fmtPctVal(pct)}</div>`;
      },
    },
    {
      key: 'shares',
      label: 'Shares',
      align: 'right',
      mobileHidden: true,
      detail: true,
      sortValue: (e) => e.shares || 0,
      cellAttrs: () => 'data-tone="ink-2"',
      cell: (e) => fmtShares(e.shares),
    },
    {
      key: 'avgPrice',
      label: 'Avg price',
      align: 'right',
      mobileHidden: true,
      detail: true,
      sortValue: (e) => (e.shares > 0 ? e.cost / e.shares : 0),
      cellAttrs: () => 'data-tone="ink-2"',
      cell: (e) => {
        const avg = e.shares > 0 ? e.cost / e.shares : 0;
        return avg > 0 ? fmtEur2(avg) : '-';
      },
    },
    {
      key: 'realizedPnL',
      label: 'Realized gain',
      align: 'right',
      mobileHidden: true,
      detail: true,
      sortValue: (e) => e.realizedPnL || 0,
      tip: 'Profit or loss from shares you already sold, after fees.',
      cellAttrs: (e) => {
        const rpnl = e.realizedPnL || 0;
        return `data-tone="${rpnl >= 0 ? 'pos' : 'neg'}" aria-label="Realized gain ${rpnl !== 0 ? fmtEurNeg(rpnl, 2) : 'none'}"`;
      },
      cell: (e) => {
        const rpnl = e.realizedPnL || 0;
        return rpnl === 0 ? '-' : fmtEurSigned(rpnl, 2);
      },
      detailValueClass: (e) => ((e.realizedPnL || 0) >= 0 ? 'pos' : 'neg'),
    },
    {
      key: 'divNet',
      label: 'Div (net)',
      align: 'right',
      mobileHidden: true,
      detail: true,
      sortValue: (e) => e.divNet || 0,
      cellAttrs: (e) => `data-tone="${e.divNet > 0 ? 'ink' : 'ink-3'}"`,
      cell: (e) => (e.divNet > 0 ? fmtEur2(e.divNet) : '-'),
    },
    {
      key: 'marketValue',
      label: 'Market value',
      align: 'right',
      mobileHidden: true,
      detail: true,
      sortValue: (e) => snapEtfValues[e.isin] ?? -Infinity,
      tip: 'Current market value from the latest snapshot holding breakdown.',
      cellAttrs: (e) =>
        `data-tone="${snapEtfValues[e.isin] !== undefined ? 'ink' : 'ink-3'}" title="${
          snapEtfValues[e.isin] !== undefined
            ? ''
            : 'Add this holding value to its account in your next snapshot to populate this field.'
        }"`,
      cell: (e) => {
        const mv = snapEtfValues[e.isin];
        return mv !== undefined ? fmtEur2(mv) : '-';
      },
    },
    {
      key: 'unrealizedPnL',
      label: 'Unrealized gain',
      align: 'right',
      sortValue: (e) => {
        const mv = snapEtfValues[e.isin];
        return mv !== undefined ? mv - e.cost : -Infinity;
      },
      tip: 'Market value minus purchase cost. Positive means the position is in profit.',
      cellAttrs: (e) => {
        const mv = snapEtfValues[e.isin];
        const pnl = mv !== undefined ? mv - e.cost : null;
        const tone = pnl === null ? 'ink-3' : pnl >= 0 ? 'pos' : 'neg';
        const title =
          pnl === null
            ? 'title="Add this holding value to its account in your next snapshot to populate this field."'
            : '';
        return `data-tone="${tone}" ${title}`;
      },
      cell: (e) => {
        const mv = snapEtfValues[e.isin];
        if (mv === undefined) return '-';
        return fmtEurSigned(mv - e.cost, 2) || fmtEur2(0);
      },
      detailValueClass: (e) => {
        const mv = snapEtfValues[e.isin];
        if (mv === undefined) return '';
        return mv - e.cost >= 0 ? 'pos' : 'neg';
      },
    },
  ];

  return cols;
}

/**
 * Render only the holdings table (filter-dependent portion).
 * Called on filter toggle without recreating the donut, KPIs, or summary.
 */
function renderHoldingsTable(pd: PortfolioData, snaps: Snapshot[]): void {
  const latSnap = snaps.length > 0 ? snaps[snaps.length - 1] : null;
  _holdingSnapshot = latSnap;
  const snapEtfValues = extractSnapEtfValues(latSnap);
  const columns: ColumnDef<HoldingRow>[] = holdingsColumns(pd, snapEtfValues).map((column) => ({
    ...column,
    sortValue: (row) =>
      column.key === 'marketValue'
        ? (snapEtfValues[row.isin] ?? -Infinity)
        : row.kind === 'ledger'
          ? (column.sortValue?.(row) ?? 0)
          : column.key === 'shortName'
            ? row.shortName
            : -Infinity,
    cellClass: () => (column.key === 'shortName' ? 'hold-etf-cell' : ''),
    cellAttrs: (row) => {
      if (column.key === 'marketValue')
        return `title="${snapEtfValues[row.isin] === undefined ? 'No saved position valuation in the latest snapshot.' : ''}"`;
      return row.kind === 'ledger' ? (column.cellAttrs?.(row) ?? '') : '';
    },
    detailValueClass: (row) =>
      row.kind === 'ledger' ? (column.detailValueClass?.(row) ?? '') : '',
    cell: (row) => {
      if (column.key === 'shortName') {
        const count = positionAccounts(row.isin).length;
        const accountLabel = `${count} accounts as of ${latSnap ? fmtMon(latSnap.date) : ''}`;
        const fundName = getHoldings().find((h) => h.isin === row.isin)?.name || row.name || '';
        const shortFund = fundName.replace(
          /^(iShares|Xtrackers|Vanguard|Amundi|SPDR|Invesco|Lyxor|UBS)\s+(Core\s+)?/i,
          '',
        );
        const sub = shortFund && fundName !== row.isin ? `${shortFund} · ${row.isin}` : row.isin;
        return `<span class="hold-dot" style="background:${safeColor(row.color)}"></span><span class="hold-id"><span class="hold-id-line"><span class="hold-name">${esc(row.shortName)}</span>${count > 1 ? `<span class="hold-account-count" aria-label="${esc(accountLabel)}" title="${esc(accountLabel)}">${count}</span>` : ''}</span><span class="hold-sub">${esc(sub)}</span></span>`;
      }
      if (column.key === 'marketValue') {
        const value = snapEtfValues[row.isin];
        return value === undefined ? '-' : fmtEur2(value);
      }
      return row.kind === 'ledger' ? (column.cell?.(row) ?? '') : '-';
    },
  }));

  // Build full ordered ETF list
  const allEtfs = holdingRows(pd, latSnap);
  const knownMarketValues = allEtfs
    .map((e) => snapEtfValues[e.isin])
    .filter((v): v is number => v !== undefined);

  // Without any per-ETF value the two valuation columns would only show dashes.
  const noValues = knownMarketValues.length === 0;
  const shownColumns = noValues
    ? columns.filter((c) => c.key !== 'marketValue' && c.key !== 'unrealizedPnL')
    : columns.map((c) =>
        c.key === 'marketValue'
          ? { ...c, mobileHidden: false }
          : c.key === 'cost'
            ? { ...c, mobileHidden: true }
            : c,
      );

  // Split into held / exited
  const held = allEtfs.filter((row) => !isExitedRow(row));
  const exited = allEtfs.filter(isExitedRow);
  let holdingsFilter = getTableFilter(_holdTableState, 'status') || 'held';
  if (!held.length && holdingsFilter === 'held') {
    holdingsFilter = 'all';
    _holdTableState.filters.status = holdingsFilter;
  }
  const investmentAccounts = getAccounts().filter(
    (account) => account.moneyType?.toLowerCase() === 'investment',
  );
  const showAccountFilter = investmentAccounts.length > 1;
  if (!showAccountFilter) _holdTableState.filters.account = '';
  const accountFilter = getTableFilter(_holdTableState, 'account');
  const holdingKind = (row: HoldingRow) => getHoldings().find((h) => h.isin === row.isin)?.kind;
  const kindsInUse = (Object.keys(KINDS) as HoldingKind[]).filter((kind) =>
    allEtfs.some((row) => holdingKind(row) === kind),
  );
  if (kindsInUse.length < 2) _holdTableState.filters.type = '';
  const typeFilter = getTableFilter(_holdTableState, 'type');
  const holdingsSearch = getTableFilter(_holdTableState, 'search');
  const q = holdingsSearch.toLowerCase();
  const matchesSearch = (row: HoldingRow) =>
    !q || row.isin.toLowerCase().includes(q) || (row.name || '').toLowerCase().includes(q);
  const matchesStatus = (row: HoldingRow) =>
    holdingsFilter === 'all' ||
    (holdingsFilter === 'closed' ? isExitedRow(row) : !isExitedRow(row));
  const matchesAccount = (row: HoldingRow, value: string) => {
    if (!value) return true;
    const accounts = positionAccounts(row.isin);
    return value === ':multiple'
      ? accounts.length > 1
      : accounts.some((account) => (account.id || account.key) === value);
  };
  const matchesType = (row: HoldingRow, value: string) => !value || holdingKind(row) === value;
  const searchContext = allEtfs.filter(matchesSearch);
  const statusContext = searchContext.filter(
    (row) => matchesAccount(row, accountFilter) && matchesType(row, typeFilter),
  );
  const accountContext = searchContext.filter(
    (row) => matchesStatus(row) && matchesType(row, typeFilter),
  );
  const typeContext = searchContext.filter(
    (row) => matchesStatus(row) && matchesAccount(row, accountFilter),
  );
  const heldCount = statusContext.filter((row) => !isExitedRow(row)).length;
  const exitedCount = statusContext.length - heldCount;

  const accountChoices = [
    ...investmentAccounts.map((account) => ({
      value: account.id || account.key || '',
      label: `${account.label}${latSnap && isAccountClosedInMonth(account, latSnap.date) ? ' (closed)' : ''}`,
    })),
    { value: ':multiple', label: 'Multiple accounts' },
  ]
    .map((choice) => ({
      ...choice,
      count: accountContext.filter((row) => matchesAccount(row, choice.value)).length,
    }))
    .filter((choice) => choice.count > 0 || choice.value === accountFilter);
  if (accountFilter && !accountChoices.some((choice) => choice.value === accountFilter))
    accountChoices.push({ value: accountFilter, label: 'Unavailable account', count: 0 });
  const typeChoices = kindsInUse.map((kind) => ({
    value: kind,
    label: KINDS[kind].label,
    count: typeContext.filter((row) => holdingKind(row) === kind).length,
  }));
  const accountTotal = accountContext.length;
  const displayList = accountContext.filter((row) => matchesAccount(row, accountFilter));

  const defaultOrdered = displayList
    .slice()
    .sort((a, b) => (b.kind === 'ledger' ? b.cost : 0) - (a.kind === 'ledger' ? a.cost : 0));

  // Apply user sort on top of the default allocation order
  const { pageItems, page, totalPages } = sortAndPaginate(
    defaultOrdered,
    columns,
    _holdTableState.sort,
    _holdTableState.page,
    rowsFor('port-pagination', _holdPageSize.size, defaultOrdered.length),
  );
  setTablePage(_holdTableState, page);
  const pageItemsByKey = new Map(pageItems.map((e) => [e.isin, e]));

  // Update module-level refs so the click handler (bound once) always sees fresh data
  _pageItemsByKey = pageItemsByKey;
  _currentColumns = columns.map((c) =>
    noValues
      ? c
      : c.key === 'marketValue'
        ? { ...c, mobileHidden: false }
        : c.key === 'cost'
          ? { ...c, mobileHidden: true, detail: true }
          : c,
  );

  // Filter controls
  const statusChips =
    (exited.length > 0 && held.length > 0) || (holdingsFilter === 'closed' && held.length > 0)
      ? chipGroupHtml({
          id: 'port-filter-toggle',
          ariaLabel: 'Show holdings',
          attr: 'filter',
          value: holdingsFilter,
          chips: [
            { value: 'all', label: 'All', count: statusContext.length },
            { value: 'held', label: 'Held', count: heldCount },
            { value: 'closed', label: 'Closed', count: exitedCount },
          ],
        })
      : '';
  // Same layout as the ledger: search first, chips on their own row below.
  const filterHtml =
    allEtfs.length > 1 ||
    holdingsSearch ||
    statusChips ||
    kindsInUse.length > 1 ||
    (showAccountFilter && accountChoices.length)
      ? `
    <div class="filter-bar filter-bar-stacked hold-filter-bar">
      ${
        allEtfs.length > 1 || holdingsSearch
          ? searchHtml({
              id: 'port-holdings-search',
              value: holdingsSearch,
              placeholder: 'Search ISIN or name',
              ariaLabel: 'Search holdings by ISIN or name',
            })
          : ''
      }
      ${statusChips}
      ${
        kindsInUse.length > 1
          ? chipGroupHtml({
              id: 'port-type-filter',
              ariaLabel: 'Filter holdings by type. Metrics and totals remain portfolio-wide.',
              attr: 'hold-type',
              value: typeFilter,
              chips: [{ value: '', label: 'All types', count: typeContext.length }, ...typeChoices],
            })
          : ''
      }
      ${
        showAccountFilter && accountChoices.length
          ? chipGroupHtml({
              id: 'port-account-filter',
              ariaLabel: 'Filter holdings by account. Metrics and totals remain portfolio-wide.',
              attr: 'hold-account',
              value: accountFilter,
              chips: [{ value: '', label: 'All accounts', count: accountTotal }, ...accountChoices],
            })
          : ''
      }
    </div>`
      : '';
  const noMatch =
    pageItems.length === 0 && (holdingsSearch || accountFilter || typeFilter)
      ? `<div class="empty-state hold-empty" role="row">No holdings match${holdingsSearch ? ` “${esc(holdingsSearch)}”` : ' these filters'}. <button type="button" class="filter-clear-all" data-clear-hold-search>${accountFilter || typeFilter ? 'Clear filters' : 'Clear search'}</button></div>`
      : '';

  const rows = pageItems
    .map((e) => {
      const isExited = isExitedRow(e);
      return `<div class="tbl-row hold-row${isExited ? ' is-exited' : ''}" role="row" tabindex="0" aria-expanded="${String(isCollapsed('hold:' + e.isin))}" data-etf-key="${esc(e.isin)}">
    ${renderTableRow(shownColumns, e)}
  </div>`;
    })
    .join('');

  document.getElementById('port-table')!.innerHTML = `
    ${filterHtml}
    ${noValues ? '<p class="note">To see market value and gain per holding, add holding values in your next monthly snapshot.</p>' : ''}
    <div class="hold-grid${noValues ? ' hold-grid--no-values' : ''}">
      <div class="tbl-row th hold-row" role="row" id="port-table-header">
        ${renderTableHeader(shownColumns, _holdTableState.sort)}
      </div>${rows}${noMatch}
    </div>`;

  // Attach info-tips in the freshly-rendered table header
  const portTable = document.getElementById('port-table');
  if (portTable) attachInfoTips(portTable);

  // Bind sort handler on header row
  bindSortedTableHeader(
    document.getElementById('port-table-header'),
    _holdTableState.sort,
    (newState) => {
      setTableSort(_holdTableState, newState);
      renderHoldingsTable(pd, snaps);
    },
  );

  // Delegated on the static #port-table, so they survive the innerHTML re-render.
  const portTableEl = document.getElementById('port-table');
  bindChipGroup(document.getElementById('port-account-filter'), 'hold-account', (value) => {
    setTableFilter(_holdTableState, 'account', value, {
      rerender: () => renderHoldingsTable(pd, snaps),
    });
  });
  bindChipGroup(document.getElementById('port-type-filter'), 'hold-type', (value) => {
    setTableFilter(_holdTableState, 'type', value, {
      rerender: () => renderHoldingsTable(pd, snaps),
    });
  });
  _holdRender = () => renderHoldingsTable(pd, snaps);
  bindChipGroup(portTableEl, 'filter', (value) => {
    if (value === (getTableFilter(_holdTableState, 'status') || 'held')) return;
    setTableFilter(_holdTableState, 'status', value || 'held', {
      resetSort: true,
      rerender: () => _holdRender?.(),
    });
  });
  bindSearchClear(portTableEl);
  if (portTableEl && !portTableEl.dataset.holdClearBound) {
    portTableEl.dataset.holdClearBound = '1';
    portTableEl.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[data-clear-hold-search]')) return;
      _holdTableState.filters.account = '';
      _holdTableState.filters.type = '';
      _holdTableState.filters.status = 'held';
      setTableFilter(_holdTableState, 'search', '', { rerender: () => _holdRender?.() });
      document.getElementById('port-holdings-search')?.focus();
    });
  }

  // Bind search input (re-bound each render since the element is recreated)
  const searchInput = document.getElementById('port-holdings-search') as HTMLInputElement | null;
  if (searchInput) {
    searchInput.addEventListener('input', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      setTableFilter(_holdTableState, 'search', input.value, {
        rerender: () => renderHoldingsTable(pd, snaps),
      });
      const nextInput = document.getElementById('port-holdings-search') as HTMLInputElement | null;
      if (nextInput) {
        nextInput.focus();
        const pos = getTableFilter(_holdTableState, 'search').length;
        nextInput.setSelectionRange(pos, pos);
      }
    });
  }

  // Row tap-to-expand detail panel (delegated on #port-table)
  const tbl = document.getElementById('port-table');
  bindExpandableRows({
    container: tbl,
    rowSelector: '.hold-row:not(.th)',
    detailSelector: '.hold-detail',
    getItem: (row) => {
      const etfKey = row.dataset.etfKey;
      return etfKey ? _pageItemsByKey.get(etfKey) : undefined;
    },
    createDetail: (_row, item) => _createHoldingDetail(item),
    onExpandedChange: (detailRow, expanded) => {
      const key = detailRow.dataset.etfKey;
      if (key) setCollapsed('hold:' + key, expanded);
    },
  });

  // Restore previously expanded hold row (if still on this page)
  restoreExpandableRows({
    container: tbl,
    rowSelector: '.hold-row:not(.th)',
    detailSelector: '.hold-detail',
    getItem: (row) => {
      const etfKey = row.dataset.etfKey;
      return etfKey ? _pageItemsByKey.get(etfKey) : undefined;
    },
    createDetail: (_row, item) => _createHoldingDetail(item),
    isExpanded: (row) => {
      const etfKey = row.dataset.etfKey;
      return !!etfKey && isCollapsed('hold:' + etfKey);
    },
  });

  // Holdings pagination controls
  renderHoldPagination(totalPages, defaultOrdered.length, pd, snaps);
}

function renderHoldPagination(
  totalPages: number,
  totalItems: number,
  pd: PortfolioData,
  snaps: Snapshot[],
): void {
  renderPagination(
    'port-pagination',
    _holdTableState.page,
    totalPages,
    (p) => {
      setTablePage(_holdTableState, p);
      renderHoldingsTable(pd, snaps);
    },
    {
      totalItems,
      pageSize: rowsFor('port-pagination', _holdPageSize.size, totalItems),
      pageSizeOptions: _holdPageSize.options,
      itemLabel: 'holdings',
      onPageSizeChange: (size) => {
        _holdPageSize.set(size);
        setTablePage(_holdTableState, 1);
        renderHoldingsTable(pd, snaps);
      },
    },
  );
}

function _createHoldingDetail(e: HoldingRow): HTMLElement {
  const meta = getMETA()[e.isin] || {};
  const allocation = meta.active ? 'Active' : 'Inactive';
  const holdCfg = getHoldings().find((h) => h.isin === e.isin);
  const type =
    holdCfg && holdCfg.kind !== 'fund'
      ? KINDS[holdCfg.kind].label
      : e.acc
        ? 'Accumulating'
        : 'Distributing';
  const displayName = holdCfg?.name || e.name || '';
  const detailCols = _currentColumns.filter((c) => c.detail);
  const detailColRows = detailCols
    .map((c) => {
      // Purchase cost shows the amount only; its share of the total lives in the allocation card.
      const value = c.key === 'cost' && 'cost' in e ? fmtEur2(e.cost) : c.cell ? c.cell(e) : '';
      const detailValueClass = c.detailValueClass ? c.detailValueClass(e) : '';
      const valueClass = detailValueClass ? ` ${detailValueClass}` : '';
      const rowClass = c.mobileHidden ? ' class="hold-detail-mobile-only"' : '';
      return `<div${rowClass}><span class="hold-detail-label">${c.label}</span><span class="hold-detail-value${valueClass}">${value}</span></div>`;
    })
    .join('');
  const panel = document.createElement('div');
  panel.className = 'hold-detail';
  panel.innerHTML = `
    <div><span class="hold-detail-label">Name</span><span class="hold-detail-value">${esc(displayName)}</span></div>
    <div><span class="hold-detail-label">ISIN</span><span class="hold-detail-value hold-detail-isin">${esc(e.isin)}</span></div>
    <div><span class="hold-detail-label">Position</span><span class="hold-detail-value"${e.kind === 'valuation' ? ' title="No transaction data; only saved valuations are available."' : ''}>${e.kind === 'valuation' ? 'Valuation only' : isExitedRow(e) ? 'Closed' : 'Held'}</span></div>
    <div><span class="hold-detail-label">Allocation</span><span class="hold-detail-value">${allocation}</span></div>
    <div><span class="hold-detail-label">Type</span><span class="hold-detail-value">${type}</span></div>
    ${detailColRows}
    ${
      _holdingSnapshot && positionAccounts(e.isin).length > 1
        ? `<details class="hold-detail-accounts"><summary>Account values · ${fmtMon(_holdingSnapshot!.date)}</summary><div class="hold-account-heading"><span class="note">Values only; purchase cost and gains remain portfolio-wide.</span></div>${getAccounts()
            .map((account) => {
              const id = account.id || account.key || '';
              const value = accountPositionValues(_holdingSnapshot!, id)[e.isin];
              if (value === undefined) return '';
              const selected = getTableFilter(_holdTableState, 'account') === id;
              const closed = isAccountClosedInMonth(account, _holdingSnapshot!.date)
                ? ' · closed'
                : '';
              return `<div class="hold-account-row"><span>${esc(account.label)}${selected ? ' (selected)' : ''}${closed}</span><span class="hold-detail-value">${selected ? `<strong>${fmtEur2(value)}</strong>` : fmtEur2(value)}</span></div>`;
            })
            .join(
              '',
            )}<div class="hold-account-row hold-account-total"><span>Recorded subtotal</span><span class="hold-detail-value">${extractSnapEtfValues(_holdingSnapshot)[e.isin] === undefined ? '-' : fmtEur2(extractSnapEtfValues(_holdingSnapshot)[e.isin])}</span></div></details>`
        : ''
    }`;
  return panel;
}

/** Held positions that have a value in the snapshot, with what they are worth and what they cost. */
export function valuedPositions<T extends { isin: string; cost: number }>(
  held: T[],
  values: Record<string, number>,
): { valued: T[]; value: number; cost: number } {
  const valued = held.filter((e) => values[e.isin] !== undefined);
  return {
    valued,
    value: valued.reduce((sum, e) => sum + (values[e.isin] || 0), 0),
    cost: valued.reduce((sum, e) => sum + e.cost, 0),
  };
}

/**
 * Renders the Portfolio tab: KPI row, holdings table, cost-basis donut/bar,
 * and the allocation-drift card. No-op (shows the empty state) if `pd` is null.
 */
export function renderPortfolio(pd: PortfolioData | null, snaps: Snapshot[], asOfNote = ''): void {
  const ISIN_ORDER = getISIN_ORDER();
  const latest = snaps.length > 0 ? snaps[snaps.length - 1] : null;
  const has =
    asOfNote !== '' ||
    (pd && Object.keys(pd.etfs).length > 0) ||
    Object.keys(extractSnapEtfValues(latest)).length > 0;
  document.getElementById('port-empty')!.style.display = has ? 'none' : 'block';
  document.getElementById('port-content')!.style.display = has ? 'block' : 'none';
  if (!has) return;
  showNote('port-asof-note', asOfNote);
  pd ??= {
    etfs: {},
    divHist: [],
    intHist: [],
    monthly: {},
    monthlyBy: {},
    months: [],
    totalInv: 0,
    totalDivNet: 0,
    totalTax: 0,
    totalFees: 0,
    standaloneFees: 0,
    totalInterest: 0,
    totalIntGross: 0,
    totalIntTax: 0,
    otherTax: 0,
    realizedPnL: 0,
    interestBySource: {},
    taxBySource: {},
  };

  setTablePage(_holdTableState, 1);
  _holdTableState.sort = { key: null, dir: null };
  _holdTableState.filters.status = 'held';
  _holdTableState.filters.search = '';
  const accountFilter = getTableFilter(_holdTableState, 'account');
  if (
    accountFilter &&
    accountFilter !== ':multiple' &&
    !getAccounts().some((account) => (account.id || account.key) === accountFilter)
  )
    _holdTableState.filters.account = '';

  const latSnap = snaps.length > 0 ? snaps[snaps.length - 1] : null;
  const snapEtfValues = extractSnapEtfValues(latSnap);
  const snapHasEtfValues = Object.keys(snapEtfValues).length > 0;
  const driftValuation = getDriftValuationPolicy(pd, snaps);
  const allEtfs = ISIN_ORDER.map((s) => pd.etfs[s])
    .filter((e): e is EtfPosition => !!e)
    .concat(Object.values(pd.etfs).filter((e) => !ISIN_ORDER.includes(e.isin)));
  const { held } = splitHoldings(allEtfs as (EtfPosition & { [key: string]: unknown })[]);
  const {
    valued: heldWithMarket,
    value: marketValueKnown,
    cost: costKnown,
  } = valuedPositions(held, snapEtfValues);
  const unbought = holdingRows(pd, latSnap).filter((row) => row.kind === 'valuation');
  const hasValuationOnly = unbought.length > 0;
  const hasKnownPositionValues = !hasValuationOnly && heldWithMarket.length > 0;
  const hasPartialPositionValues = heldWithMarket.length > 0 && heldWithMarket.length < held.length;
  const snapMarketValue = snapHasEtfValues
    ? Object.values(snapEtfValues).reduce((sum, val) => sum + val, 0)
    : null;
  const curVal = allInvestmentAccountsValue(latSnap, getAccounts());
  const marketValue = snapMarketValue !== null ? snapMarketValue : curVal;
  const gain = hasKnownPositionValues ? marketValueKnown - costKnown : null;
  const gainPct = gain !== null && costKnown > 0 ? (gain / costKnown) * 100 : null;
  const summaryGainBase = snapMarketValue !== null ? snapMarketValue : curVal;
  const summaryGain =
    !hasValuationOnly && summaryGainBase !== null ? summaryGainBase - pd.totalInv : null;
  const summaryGainPct =
    summaryGain !== null && pd.totalInv > 0 ? (summaryGain / pd.totalInv) * 100 : null;
  const cashUnallocated =
    curVal !== null && snapMarketValue !== null ? curVal - snapMarketValue : null;
  const gainLabel = snapMarketValue !== null ? 'Unrealized gain (positions)' : 'Unrealized gain';
  const totalDivGross = pd.totalDivNet + pd.totalTax;
  const totalInterestGross = pd.totalIntGross || pd.totalInterest - pd.totalIntTax;
  // One unrealized figure for both cards. Per-position values win; the account balance is the fallback.
  const unrealized = hasKnownPositionValues ? gain : summaryGain;
  const unrealizedPct = hasKnownPositionValues ? gainPct : summaryGainPct;
  const unrealizedBasis = hasKnownPositionValues
    ? hasPartialPositionValues
      ? 'valued holdings only'
      : ''
    : unrealized !== null
      ? 'from account balance, may include cash'
      : '';
  const totalReturn =
    (unrealized ?? 0) +
    pd.realizedPnL +
    pd.totalDivNet +
    pd.totalInterest -
    pd.standaloneFees -
    pd.otherTax;
  const unrealizedTip = hasKnownPositionValues
    ? 'Current value of your holdings minus their purchase cost. It only becomes real when you sell.'
    : 'Account value minus purchase cost. May include cash. It only becomes real when you sell.';
  // Without ETF values the gain is balance minus purchases, so missing purchases look like gain.
  const allSold = pd.totalInv === 0 && allEtfs.some((e) => e.exited);
  const balanceLooksLikeGain =
    !allSold && !hasKnownPositionValues && unrealized !== null && unrealized > pd.totalInv;
  showNote(
    'port-balance-note',
    hasValuationOnly
      ? `Unrealized gain and total return are hidden. No purchase recorded up to ${latSnap ? fmtMon(latSnap.date) : 'now'} for: ${unbought.map((row) => row.shortName).join(', ')}. Add the buy under Log data, or remove the value from the snapshot.`
      : balanceLooksLikeGain
        ? 'The latest snapshot has no holding values and the balance is more than twice your recorded purchases. The gain may include cash or buys that were never recorded.'
        : '',
  );
  const realizedTip = 'Profit or loss from shares you already sold, after fees.';
  const valueNote =
    snapMarketValue !== null
      ? `Position market value from latest snapshot holding breakdown (${latSnap ? fmtMon(latSnap.date) : 'none yet'}).`
      : `Market value from latest account snapshot (${latSnap ? fmtMon(latSnap.date) : 'none yet'}).`;

  const feeDragValues =
    driftValuation.mode === 'market'
      ? snapEtfValues
      : Object.fromEntries(Object.values(pd.etfs).map((e) => [e.isin, e.cost]));
  const feeDrag = computeFeeDrag(Object.values(pd.etfs), getHoldings(), feeDragValues);

  const openCount = Object.values(pd.etfs).filter((e) => !e.exited).length;
  document.getElementById('port-kpis')!.innerHTML = [
    kpiTile({
      label: 'Market value',
      value: marketValue !== null ? fmtEur2(marketValue) : '-',
      sub:
        marketValue !== null
          ? fmtMon(latSnap!.date) + ' snapshot'
          : latSnap
            ? 'no primary investment account flagged'
            : 'add a snapshot',
    }),
    kpiTile({
      label: `Purchase cost${infoTip('What you paid for the shares you still own, also called cost basis. Sold shares are not included.')}`,
      value: fmtEur2(pd.totalInv),
      sub: 'shares still owned',
    }),
    kpiTile({
      label: `Unrealized gain${infoTip(unrealizedTip)}`,
      value: unrealized !== null ? fmtEurSigned(unrealized, 2) : '-',
      valueClass: unrealized === null ? '' : unrealized >= 0 ? 'pos' : 'neg',
      sub: [unrealizedPct !== null ? fmtPctNeg(unrealizedPct) : '', unrealizedBasis]
        .filter(Boolean)
        .join(' · '),
    }),
    kpiTile({
      label: `Total return${infoTip('Unrealized gain + realized gain + dividends and interest after tax withheld − other taxes − account fees.')}`,
      value: unrealized !== null ? fmtEurSigned(totalReturn, 2) : '-',
      valueClass: unrealized === null ? '' : totalReturn >= 0 ? 'pos' : 'neg',
      sub: 'incl. income and costs',
    }),
    kpiTile(
      feeDrag !== null
        ? {
            label: `Annual fee drag${infoTip('What your funds charge per year (TER, for example 0,20%). Already reflected in their price. Holdings without a TER are left out.')}`,
            value: fmtEur2(feeDrag.annualCost),
            sub: `${fmtPctVal(feeDrag.costPct * 100)}/yr · in fund prices${feeDrag.coveredCount < openCount ? ' (partial)' : ''}`,
          }
        : {
            label: `Annual fee drag${infoTip('What your funds charge per year (TER, for example 0,20%). Add TER values to your holdings in Settings to see it.')}`,
            value: '-',
            sub: 'add TER in Settings',
          },
    ),
  ].join('');

  // Attach info-tips in the KPI row
  const portKpis = document.getElementById('port-kpis');
  if (portKpis) attachInfoTips(portKpis);

  // Render holdings table (filter-dependent)
  renderHoldingsTable(pd, snaps);

  const drawAllocation = () => {
    const card = document.getElementById('port-alloc-card');
    const toggle = document.getElementById('port-alloc-basis');
    const hasTargets = !!document.getElementById('port-drift-card');
    const view = hasTargets ? _allocView : 'cost';
    if (card) card.dataset.view = view;
    if (toggle) {
      toggle.hidden = !hasTargets;
      toggle.querySelectorAll<HTMLElement>('[data-basis]').forEach((b) => {
        const on = b.dataset.basis === view;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      const target = toggle.querySelector('[data-basis="target"]');
      if (target)
        target.textContent =
          driftValuation.mode === 'market' ? 'Market value vs target' : 'Cost vs target';
    }
    _renderCostBasisChart(
      held.filter((e) => e.cost > 0).sort((a, b) => b.cost - a.cost),
      pd!.totalInv,
      (isin) => _revealHolding(pd!, snaps, isin),
      (e) => e.cost,
      'Purchase cost',
    );
  };
  _renderDriftCard(pd, snaps);
  const basisToggle = document.getElementById('port-alloc-basis');
  if (basisToggle)
    basisToggle.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-basis]');
      if (!button) return;
      const next = button.dataset.basis === 'cost' ? 'cost' : 'target';
      if (next === _allocView) return;
      _allocView = next;
      // Same behaviour for both views: show the card, then replay the bars growing in.
      const card = document.getElementById('port-alloc-card');
      if (card) card.dataset.view = next;
      disposeChart(next === 'cost' ? 'c-port-donut' : 'c-port-drift');
      if (next === 'target') _redrawDrift?.(true);
      drawAllocation();
    };
  drawAllocation();
  const acctRow =
    cashUnallocated !== null && Math.abs(cashUnallocated) > 0.01
      ? summaryRow(`Account value (snapshot)`, fmtEur2(curVal!))
      : '';
  const cashRow =
    cashUnallocated !== null && Math.abs(cashUnallocated) > 0.01
      ? summaryRow(
          `Not in recorded holdings ${infoTip('Account total minus recorded holding values. This may be cash, pending settlement, rounding or missing holding values; it is not confirmed cash.')}`,
          fmtEurNeg(cashUnallocated, 2),
          cashUnallocated < 0 ? 'neg' : '',
        )
      : '';
  const toneOf = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
  const totalReturnRow =
    unrealized !== null
      ? `<div class="row"><div class="u-semibold row-label">Total return ${infoTip('Unrealized gain + realized gain + dividends and interest after tax withheld − other taxes − account fees. An amount over the whole history, not a yearly return.')}</div><div class="u-semibold row-val ${totalReturn >= 0 ? 'pos' : 'neg'}">${fmtEurSigned(totalReturn, 2)}</div></div>`
      : '';

  // foldInto (multi-leg SELL consolidation) has never run on a real event; check Realized gain by hand.
  // See README "Known limitations".
  const phoneRow = (label: string, value: string) =>
    `<div class="row phone-only"><div class="row-label">${label}</div><div class="row-val">${value}</div></div>`;
  const costsNet = -pd.totalTax - pd.totalIntTax - pd.otherTax - pd.standaloneFees;
  const unrealizedRow =
    unrealized !== null
      ? `<div class="row"><div class="row-label">${gainLabel} ${infoTip(unrealizedTip)}${unrealizedPct !== null ? ` <span class="sum-pct">${fmtPctSigned(unrealizedPct)}</span>` : ''}</div><div class="row-val ${toneOf(unrealized)}">${fmtEurSigned(unrealized, 2) || fmtEur2(0)}</div></div>`
      : '';
  document.getElementById('port-summary')!.innerHTML = `
    ${unrealizedRow}
    ${summaryRow(`Realized gain ${infoTip(realizedTip)}`, fmtEurSigned(pd.realizedPnL, 2) || fmtEur2(0), toneOf(pd.realizedPnL))}
    ${summaryRow(`Dividends (gross)`, fmtEur2(totalDivGross))}
    ${summaryRow(`Interest received (gross)`, fmtEur2(totalInterestGross))}
    ${summaryRow(`Fees and taxes ${infoTip('Tax on trades, dividends, savings interest and separate tax entries, plus account fees. Trading fees are already in purchase cost and realized gain. A tax refund adds to your return, so this can be positive.')}`, fmtEurSigned(costsNet, 2) || fmtEur2(0), toneOf(costsNet))}
    ${totalReturnRow ? `<div class="sum-total">${totalReturnRow}</div>` : ''}
    <div class="sum-recon">${phoneRow('Purchase cost', fmtEur2(pd.totalInv))}${acctRow}${cashRow}${feeDrag !== null ? phoneRow('Annual fee drag', fmtEur2(feeDrag.annualCost)) : ''}</div>
    <p class="note">${valueNote}</p>
  `;
  const portSummary = document.getElementById('port-summary');
  if (portSummary) attachInfoTips(portSummary);
}

// ── Drift / rebalance card ──

/** Cadence labels for the rebalance picker. */
const REBALANCE_INTERVAL_LABEL: Record<string, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
};

/** Cadence suffix labels for the rebalance table (e.g. "/wk"). */
const REBALANCE_INTERVAL_SUFFIX: Record<string, string> = {
  weekly: '/wk',
  biweekly: '/2wk',
  monthly: '/mo',
  quarterly: '/qtr',
};

/** Stored callback so the picker can re-render the drift card after a month or interval selection. */
let _redrawDrift: ((keepRebalanceOpen?: boolean) => void) | null = null;

const REBALANCE_MONTH_OPTIONS = [1, 2, 3, 6, 12];

function _renderDriftCard(pd: PortfolioData, snaps: Snapshot[], keepRebalanceOpen = false): void {
  const driftEl = document.getElementById('port-drift');
  if (!driftEl) return;

  // Store a redraw callback so the month picker can trigger a re-render.
  _redrawDrift = (keepOpen = false) => _renderDriftCard(pd, snaps, keepOpen);

  // Extract per-ETF market values from the latest snapshot when available.
  const valuation = getDriftValuationPolicy(pd, snaps);
  const latSnap = valuation.latestSnapshot;
  const hasSnapValues = valuation.hasAnySnapshotEtfValues;
  const totalValue = valuation.totalValue;

  const drift = portfolioDrift(pd, valuation);

  if (drift.length === 0) {
    disposeChart('c-port-drift');
    driftEl.innerHTML = '';
    return;
  }

  const max = maxDrift(drift);
  const status = driftStatus(max, getAlertSettings().driftThresholdPct);
  const noteSource =
    valuation.mode === 'market'
      ? `Actual from market values (snapshot: ${fmtMon(latSnap!.date)}). Legacy = inactive positions still held.`
      : hasSnapValues
        ? `Actual from purchase cost (partial holding snapshot coverage). Legacy = inactive positions still held.`
        : `Actual from cost basis (no holding values in latest snapshot). Legacy = inactive positions still held.`;
  const hasCostMode = drift.some((d) => d.valuationMode === 'cost');
  const targetSum = getHoldings()
    .filter((h) => h.active)
    .reduce((sum, h) => sum + (h.targetPct ?? 0), 0);
  const leftOutNote = valuation.leftOut.length
    ? `<p class="note">Not counted, no holding values in this snapshot: ${esc(valuation.leftOut.join(', '))}.</p>`
    : '';
  const scaledNote =
    Math.abs(targetSum - 100) > 0.05
      ? `<p class="note">Your targets add up to ${Math.round(targetSum * 10) / 10}%, so each one is scaled to make 100%.</p>`
      : '';
  const costModeBanner = hasCostMode
    ? `<div class="u-mb-3 status-bar status-warn">Allocation is based on purchase cost, not current market value. Enter holding values in your next snapshot for market-based drift.</div>`
    : '';

  // Contribution rebalance plan
  const selectedMonths = Math.max(
    1,
    parseInt(localStorage.getItem('drift-rebalance-months') || '3', 10) || 3,
  );
  const rawCalibrationInterval =
    localStorage.getItem('drift-calibration-interval') || getCalibrationInterval();
  const calibrationInterval: import('../types').ContribInterval =
    rawCalibrationInterval === 'weekly' ||
    rawCalibrationInterval === 'biweekly' ||
    rawCalibrationInterval === 'monthly' ||
    rawCalibrationInterval === 'quarterly'
      ? rawCalibrationInterval
      : 'monthly';
  const monthlyBudget = getAccounts().some(
    (account) =>
      account.isPrimaryInvestment &&
      account.moneyType?.toLowerCase() === 'investment' &&
      isAccountOpenNow(account),
  )
    ? getMonthlyContribBudget()
    : 0;

  const plan = computeRebalancePlan(
    drift,
    monthlyBudget,
    totalValue,
    selectedMonths,
    calibrationInterval,
  );

  // Check whether any holding remains overweight even at a 12-month horizon.
  const plan12 = computeRebalancePlan(drift, monthlyBudget, totalValue, 12, calibrationInterval);
  const needsSell = plan12.some((e) => e.projectedDriftPct > 0.05);

  let rebalanceSection = '';
  // Only show the rebalance plan when market values are available for held positions.
  // Cost-basis drift figures are not reliable enough to base contribution decisions on.
  // When there are no held positions (all cash / re-entry), cost mode is irrelevant and
  // the plan is shown since it is purely contribution-target-based.
  if (plan.length >= 2 && monthlyBudget > 0 && !(hasCostMode && valuation.hasHeldPositions)) {
    // Same scale as the drift chart: suggested once drift is high for the alert threshold.
    const isRebalanceRecommended = status.level === 'high';
    // Collapsed by default so the drift chart stays the focus; the summary flags
    // when the what-if is suggested and the open state survives picker re-renders.
    const shouldOpenRebalance = keepRebalanceOpen;
    const pickerBtns = REBALANCE_MONTH_OPTIONS.map((m) => {
      const active = m === selectedMonths;
      return `<button type="button" class="btn btn-sm btn-ghost ${active ? 'active' : ''}" data-rebalance-months="${m}" aria-pressed="${active ? 'true' : 'false'}" aria-label="${m === 12 ? '1 year' : `${m} ${m === 1 ? 'month' : 'months'}`}">${m}</button>`;
    }).join('');

    const cadenceOptions = (['weekly', 'biweekly', 'monthly', 'quarterly'] as const)
      .map(
        (iv) =>
          `<option value="${iv}"${iv === calibrationInterval ? ' selected' : ''}>${esc(REBALANCE_INTERVAL_LABEL[iv])}</option>`,
      )
      .join('');

    const suffix = esc(REBALANCE_INTERVAL_SUFFIX[calibrationInterval] ?? '');
    const activeCurrentMax = maxDrift(drift.filter((d) => d.targetPct > 0));
    const projectedActiveMax =
      Math.round(Math.max(...plan.map((e) => Math.abs(e.projectedDriftPct))) * 10) / 10;
    const hasLegacyDrift = drift.some((d) => d.targetPct === 0 && Math.abs(d.driftPct) > 0);
    const periodLabel = selectedMonths === 1 ? '1 month' : `${selectedMonths} months`;
    const horizonShort = selectedMonths === 12 ? '1 yr' : `${selectedMonths} mo`;
    const legacyScopeNote = hasLegacyDrift
      ? ' Projection covers active-target holdings only; legacy positions are unchanged.'
      : '';

    const stateLabel: Record<string, string> = {
      overweight: 'Overweight',
      'on-target': 'On target',
      underweight: 'Underweight',
    };
    const rowHtml = (e: (typeof plan)[number]) => {
      const zero = e.suggestedAmt < 0.005;
      return `
        <div class="tbl-row rebalance-plan-row${zero ? ' is-zero' : ''}" role="row" data-rebalance-state="${esc(e.state)}">
          <div role="cell" class="rebalance-etf-cell"><span class="rebalance-name"><span class="rebalance-dot" style="background:${safeColor(e.color)}"></span>${esc(e.shortName)}</span><span class="rebalance-meta"><span class="rebalance-state-${esc(e.state)}">${stateLabel[e.state]}</span> · usual ${fmtEur2(e.targetAmt)}${suffix}</span></div>
          <div role="cell" class="rebalance-amount-cell"><span class="rebalance-amount-primary">${fmtEur2(zero ? 0 : e.suggestedAmt)}<span class="rebalance-amount-suffix">${suffix}</span></span></div>
          <div role="cell" class="rebalance-drift-cell">${fmtPctSigned(e.projectedDriftPct)}</div>
        </div>`;
    };
    const funded = plan.filter((e) => e.suggestedAmt >= 0.005);
    const unfunded = plan.filter((e) => e.suggestedAmt < 0.005);
    // Fold the €0 rows only when there are several; a single one reads fine inline.
    const foldZero = unfunded.length > 1 && funded.length > 0;
    const zeroRows = foldZero
      ? `<details class="rebalance-zero"><summary class="rebalance-zero-summary">${plural(unfunded.length, 'holding')} ${unfunded.length === 1 ? 'gets' : 'get'} ${fmtEur2(0)} this period</summary>${unfunded.map(rowHtml).join('')}</details>`
      : unfunded.map(rowHtml).join('');

    const disclaimer = `What-if for new contributions only: routing the suggested amounts for ${periodLabel} with a ${fmtEur(monthlyBudget)}/mo budget. It assumes no selling and no market movement, so actual results will vary. It is not buy or sell advice.${legacyScopeNote}`;
    const sellNote = needsSell
      ? `<p class="rebalance-sell-note">Some holdings stay above target after 12 months at this <span class="rebalance-nowrap">budget.&nbsp;${infoTip('A partial sell could rebalance faster. Account for taxes and trading fees before acting; this is not buy or sell advice.')}</span></p>`
      : '';

    rebalanceSection = `
      <details class="rebalance-collapsible" ${shouldOpenRebalance ? 'open' : ''}>
        <summary class="rebalance-summary">
          Rebalance with contributions
          <span class="rebalance-summary-note${isRebalanceRecommended ? ' is-suggested' : ''}">${isRebalanceRecommended ? 'Suggested · high drift' : 'Drift is moderate or low'}</span>
        </summary>
        <div class="rebalance-body">
          <div class="filter-bar rebalance-controls">
            <span class="rebalance-controls-label">Over</span>
            <div class="range-toggle segmented filter-chips rebalance-range-toggle" role="group" aria-label="Rebalance timeline">
              ${pickerBtns}
            </div>
            <span class="rebalance-controls-label">months</span>
            <select class="form-input form-input-sm" data-rebalance-interval aria-label="Contribution cadence">${cadenceOptions}</select>
          </div>
          <p class="rebalance-result">Max drift <strong>${fmtPctVal(activeCurrentMax)} → ${fmtPctVal(projectedActiveMax)}</strong> after ${periodLabel} <span class="rebalance-result-meta">· ${fmtEur(monthlyBudget)}/mo budget&nbsp;${infoTip(disclaimer)}</span></p>
          <div class="tbl rebalance-plan" role="table" aria-label="Contribution rebalance plan">
            <div class="tbl-row th rebalance-plan-row" role="row">
              <div role="columnheader">Holding</div>
              <div class="u-right" role="columnheader">Suggested</div>
              <div class="u-right" role="columnheader">After ${horizonShort}</div>
            </div>
            ${funded.map(rowHtml).join('')}
            ${zeroRows}
          </div>
          <p class="note rebalance-note">Estimate for new contributions only: no selling, no market moves.</p>
          ${sellNote}
        </div>
      </details>`;
  } else if (plan.length >= 2 && monthlyBudget <= 0) {
    rebalanceSection = `<p class="note u-mt-3">Set your contribution amount and cadence in Settings to see the rebalance plan.</p>`;
  }
  const driftTip = `${noteSource} Drift = actual minus target share, in percentage points. Your alert threshold is ±${fmtPctVal(status.threshold, 'auto')}, set in Settings. Hover or tap a bar for target, actual and the euro gap; click it to open the holding.`;
  const keptWrap = document.getElementById('c-port-drift')?.parentElement ?? null;
  driftEl.innerHTML = `
    <div id="port-drift-card">
      <div class="card-title drift-title">Allocation<span class="drift-chip" data-level="${esc(status.level)}"><i style="background:${status.color}" aria-hidden="true"></i>${status.label} · max ${fmtPctVal(max)}</span>${infoTip(driftTip)}</div>
      ${costModeBanner}${scaledNote}${leftOutNote}
      <p class="note drift-legend">Bar = share ${valuation.mode === 'market' ? 'of market value' : 'of purchase cost'}, tick = target</p>
      <div class="chart-wrap chart-h-fit"><div id="c-port-drift" class="chart-host" role="img" aria-label="Allocation drift per holding: ${esc(status.label)}, max ${esc(fmtPctVal(max))}"></div></div>
      ${rebalanceSection}
    </div>`;
  // Reuse the live chart host so re-renders (e.g. rebalance picker) update it in place.
  const freshHost = document.getElementById('c-port-drift');
  if (keptWrap && freshHost) {
    freshHost.parentElement!.replaceWith(keptWrap);
    keptWrap.firstElementChild!.setAttribute('aria-label', freshHost.getAttribute('aria-label')!);
  }
  _renderDriftChart(drift, status.threshold, (isin) => _revealHolding(pd, snaps, isin));

  // Attach picker click handlers.
  // The month picker can outgrow a narrow phone: fade the cut edge and keep the pick in view.
  driftEl.querySelectorAll<HTMLElement>('.rebalance-range-toggle').forEach((group) => {
    attachScrollHint(group);
    revealActiveChip(group);
    // Hidden while the section is closed, so measure again once it opens.
    group.closest('details')?.addEventListener('toggle', () => revealActiveChip(group));
  });
  driftEl.querySelectorAll('[data-rebalance-months]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const details = (btn as HTMLElement).closest(
        '.rebalance-collapsible',
      ) as HTMLDetailsElement | null;
      const keepOpen = details?.open ?? false;
      const m = parseInt((btn as HTMLElement).dataset.rebalanceMonths || '3', 10);
      localStorage.setItem('drift-rebalance-months', String(m));
      _redrawDrift?.(keepOpen);
    });
  });

  driftEl.querySelectorAll<HTMLSelectElement>('[data-rebalance-interval]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const details = sel.closest('.rebalance-collapsible') as HTMLDetailsElement | null;
      const keepOpen = details?.open ?? false;
      const iv = sel.value || 'monthly';
      localStorage.setItem('drift-calibration-interval', iv);
      _redrawDrift?.(keepOpen);
    });
  });

  attachEtfPopovers(driftEl);
  attachInfoTips(driftEl);
  applyAttention();
}

/** Largest allocation drift in percentage points across held positions, or null. Feeds the nav badge. */
export function getMaxDrift(pd: PortfolioData | null, snaps: Snapshot[]): number | null {
  if (!pd || Object.keys(pd.etfs).length === 0) return null;
  const valuation = getDriftValuationPolicy(pd, snaps);
  const drift = portfolioDrift(pd, valuation);
  if (drift.length === 0) return null;
  return maxDrift(drift);
}

// ── Drift chart ──

/** One bar per holding: its actual share, with a tick at the target. */
function _renderDriftChart(
  drift: DriftEntry[],
  threshold: number,
  onSelect: (isin: string) => void,
): void {
  const rows = [...drift].sort(
    (a, b) => b.actualPct - a.actualPct || a.shortName.localeCompare(b.shortName),
  );
  const host = document.getElementById('c-port-drift');
  const wrap = host?.parentElement;
  if (wrap) {
    const fitH = Math.min(560, Math.max(120, rows.length * 34 + 36));
    wrap.style.setProperty('--chart-fit-h', `${fitH}px`);
  }
  const top = Math.max(1, ...rows.map((d) => Math.max(d.actualPct, d.targetPct)));
  const isLegacy = (d: DriftEntry) => d.targetPct === 0;
  const levelColor = (t: ChartTokens, d: DriftEntry) => {
    const level = driftStatus(d.driftPct, threshold).level;
    return level === 'high' ? t.neg : level === 'moderate' ? t.warn : t.pos;
  };
  const sub = (d: DriftEntry) =>
    isLegacy(d)
      ? `${fmtPctVal(d.actualPct)} · legacy`
      : `${fmtPctVal(d.actualPct)} of ${fmtPctVal(d.targetPct)}`;

  renderChart(
    'c-port-drift',
    ({ tokens: t, width, touch }) => ({
      tooltip: {
        trigger: 'item',
        confine: true,
        formatter: (p: unknown) => {
          const d = rows[(p as { dataIndex: number }).dataIndex];
          if (!d) return '';
          const row = (name: string, val: string, color?: string) =>
            `<div class="ec-tt-row"><span class="ec-tt-name">${name}</span><span class="ec-tt-val"${
              color ? ` style="color:${color}"` : ''
            }>${esc(val)}</span></div>`;
          return `<div class="ec-tt"><div class="ec-tt-title">${esc(d.shortName)}</div>${
            d.name ? `<div class="ec-tt-note is-plain">${esc(d.name)}</div>` : ''
          }${row('Target', isLegacy(d) ? 'Legacy (0%)' : fmtPctVal(d.targetPct))}${row(
            'Actual',
            fmtPctVal(d.actualPct) + (d.valuationMode === 'cost' ? ' (cost)' : ''),
          )}${row('Drift', fmtPctSigned(d.driftPct), levelColor(t, d))}${row(
            d.deltaValue >= 0 ? 'Above target' : 'Below target',
            fmtEurSigned(d.deltaValue, 2),
          )}${tooltipHint(drillHint({ touch }, 'show it in Holdings'))}</div>`;
        },
      },
      grid: { left: 4, right: 56, top: 30, bottom: 0, containLabel: true },
      xAxis: { type: 'value', min: 0, max: Math.ceil(top * 1.12), show: false },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((d) => d.shortName),
        axisLine: { show: false, onZero: false },
        axisTick: { show: false },
        axisLabel: {
          width: width > 0 ? Math.max(76, Math.round(width * 0.28)) : 120,
          overflow: 'truncate',
          formatter: (_: string, i: number) => {
            const d = rows[i];
            return d ? `{n|${d.shortName}}\n{s|${sub(d)}}` : '';
          },
          rich: {
            n: { color: t.ink2, fontSize: 12, fontWeight: 500, lineHeight: 15 },
            s: { color: t.ink3, fontSize: 10, lineHeight: 13 },
          },
        },
      },
      series: [
        {
          name: 'Share',
          type: 'bar',
          barWidth: 7,
          showBackground: true,
          backgroundStyle: { color: toRgba(t.ink3, 0.14), borderRadius: 4 },
          data: rows.map((d) => ({
            value: d.actualPct,
            itemStyle: {
              color: safeColor(d.color),
              opacity: isLegacy(d) ? 0.55 : 1,
              borderRadius: 4,
            },
          })),
        },
        {
          name: 'Target',
          type: 'line',
          lineStyle: { opacity: 0 },
          silent: true,
          symbol: 'rect',
          symbolSize: [2, 17],
          itemStyle: { color: t.ink, opacity: 1 },
          z: 3,
          data: rows.map((d, i) => (isLegacy(d) ? null : [d.targetPct, i])),
        },
        {
          name: 'Drift',
          type: 'line',
          lineStyle: { opacity: 0 },
          silent: true,
          symbol: 'circle',
          symbolSize: 1,
          itemStyle: { color: 'transparent' },
          label: {
            show: true,
            position: 'right',
            fontSize: 11,
            fontWeight: 600,
            formatter: (p: { dataIndex: number }) => fmtPctSigned(rows[p.dataIndex]?.driftPct ?? 0),
          },
          data: rows.map((d, i) => ({
            value: [Math.ceil(top * 1.12), i],
            label: { color: levelColor(t, d) },
            // The point only positions the label; the data table needs the drift itself.
            tableValue: d.driftPct,
          })),
        },
      ],
    }),
    {
      valueFormatter: (v) => fmtPctVal(v),
      drill: {
        axis: 'y',
        resolve: (v) => rows[Math.round(v)]?.isin ?? null,
        select: onSelect,
      },
    },
  );
}

// ── Cost basis chart ──

/** Cost-basis drill-down: narrow the holdings table to one ISIN and expand its row. */
function _revealHolding(pd: PortfolioData, snaps: Snapshot[], isin: string): void {
  setTableFilter(_holdTableState, 'account', '');
  setTableFilter(_holdTableState, 'type', '');
  if (getTableFilter(_holdTableState, 'status') === 'closed')
    setTableFilter(_holdTableState, 'status', 'held');
  setTableFilter(_holdTableState, 'search', isin);
  setCollapsed('hold:' + isin, true);
  renderHoldingsTable(pd, snaps);
  const row = [...document.querySelectorAll<HTMLElement>('#port-table .hold-row:not(.th)')].find(
    (r) => r.dataset.etfKey === isin,
  );
  revealElement(row ?? null);
}

let _allocView: 'target' | 'cost' = 'target';

function _renderCostBasisChart(
  rows: EtfPosition[],
  total: number,
  onSelect: (isin: string) => void,
  valueOf: (e: EtfPosition) => number,
  label: string,
): void {
  const host = document.getElementById('c-port-donut');
  if (!host) return;
  if (rows.length === 0) {
    disposeChart('c-port-donut');
    host.innerHTML = '<div class="chart-empty">No open positions with a purchase cost yet.</div>';
    return;
  }
  host.querySelector('.chart-empty')?.remove();
  // Same row rhythm as the drift chart so both allocation views look alike.
  const wrap = host.parentElement;
  if (wrap) {
    const fitH = Math.min(560, Math.max(120, rows.length * 34 + 36));
    wrap.style.setProperty('--chart-fit-h', `${fitH}px`);
  }
  const share = (value: number) => (total > 0 ? fmtPctVal((value / total) * 100) : '0%');
  const pctOf = (e: EtfPosition) => (total > 0 ? (valueOf(e) / total) * 100 : 0);
  const topShare = Math.max(1, ...rows.map(pctOf));
  const fullName = (e: EtfPosition) =>
    getHoldings().find((x) => x.isin === e.isin)?.name || e.name || '';

  renderChart(
    'c-port-donut',
    ({ tokens: t, width, touch }) => ({
      tooltip: {
        trigger: 'item',
        confine: true,
        formatter: (p: unknown) => {
          const e = rows[(p as { dataIndex: number }).dataIndex];
          if (!e) return '';
          const name = fullName(e);
          return `<div class="ec-tt"><div class="ec-tt-title">${esc(e.shortName)}</div>${
            name ? `<div class="ec-tt-note is-plain">${esc(name)}</div>` : ''
          }<div class="ec-tt-row"><span class="ec-tt-name">${label}</span><span class="ec-tt-val">${esc(
            fmtEur2(valueOf(e)),
          )}</span></div><div class="ec-tt-row"><span class="ec-tt-name">Share</span><span class="ec-tt-val">${esc(
            share(valueOf(e)),
          )}</span></div><div class="ec-tt-row ec-tt-foot"><span class="ec-tt-name">ISIN</span><span class="ec-tt-val">${esc(
            e.isin,
          )}</span></div>${tooltipHint(drillHint({ touch }, 'show it in Holdings'))}</div>`;
        },
      },
      grid: { left: 4, right: 76, top: 30, bottom: 0, containLabel: true },
      xAxis: { type: 'value', min: 0, max: Math.ceil(topShare * 1.12), show: false },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((e) => e.shortName),
        axisLine: { show: false, onZero: false },
        axisTick: { show: false },
        axisLabel: {
          width: width > 0 ? Math.max(76, Math.round(width * 0.28)) : 120,
          overflow: 'truncate',
          formatter: (_: string, i: number) => {
            const e = rows[i];
            return e ? `{n|${e.shortName}}\n{s|${share(valueOf(e))}}` : '';
          },
          rich: {
            n: { color: t.ink2, fontSize: 12, fontWeight: 500, lineHeight: 15 },
            s: { color: t.ink3, fontSize: 10, lineHeight: 13 },
          },
        },
      },
      series: [
        {
          name: label,
          type: 'bar',
          barWidth: 7,
          showBackground: true,
          backgroundStyle: { color: toRgba(t.ink3, 0.14), borderRadius: 4 },
          data: rows.map((e) => ({
            value: pctOf(e),
            itemStyle: { color: safeColor(e.color), borderRadius: 4 },
          })),
        },
        {
          name: 'Amount',
          type: 'line',
          lineStyle: { opacity: 0 },
          silent: true,
          symbol: 'circle',
          symbolSize: 1,
          itemStyle: { color: 'transparent' },
          label: {
            show: true,
            position: 'right',
            fontSize: 11,
            fontWeight: 600,
            color: t.ink2,
            formatter: (p: { dataIndex: number }) =>
              rows[p.dataIndex] ? fmtEur2(valueOf(rows[p.dataIndex])) : '',
          },
          data: rows.map((_, i) => [Math.ceil(topShare * 1.12), i]),
        },
      ],
    }),
    {
      valueFormatter: (v) => fmtPctVal(v),
      drill: {
        axis: 'y',
        resolve: (v) => rows[Math.round(v)]?.isin ?? null,
        select: onSelect,
      },
    },
  );
}
