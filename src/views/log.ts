import { renderMonthStrip } from './monthStrip';
import { quarterSearchText } from './charts/periods';
import { bindRowGestures } from '../ui/rowGestures';
import {
  snapTotal,
  fmtEur2,
  fmtMon,
  fmtDay,
  fmtPctVal,
  fmtShares,
  esc,
  safeColor,
  plural,
  OVERDRAWN_BADGE,
} from '../utils';
import { monthsBetween } from '../model/insights';
import { sourceLabel } from '../import/profiles/index';
import { accountPositionValues } from '../model/snapshotPositions';
import { getACCTS, getHoldings } from '../store/config';
import type { Snapshot, Transaction } from '../types';
import { isCollapsed, setCollapsed } from '../ui/collapseState';
import { EDIT_ICON, DELETE_ICON, ROW_DISCLOSURE_ICON } from './icons';
import { attachEtfPopovers } from '../ui/etfPopover';
import type { ColumnDef } from './tableColumns';
import { renderTableHeader, renderTableRow } from './tableColumns';
import { loadPageSize, renderPagination, rowsFor, savePageSize } from './pagination';
import { bindExpandableRows, restoreExpandableRows } from './expandableRows';
import { bindSortedTableHeader, sortAndPaginate, tableEmptyStateHtml } from './tableView';
import { LOG_VIEWS, type LogView } from '../nav';
import { activateModalShell } from '../ui/modalShell';
import {
  bindChipGroup,
  bindFilterStatus,
  bindSearchClear,
  chipButtonsHtml,
  renderFilterStatus,
} from '../ui/filterBar';
import {
  bindTableSearchFilter,
  createTableState,
  getTableFilter,
  setTablePage,
  setTableSort,
} from './tableState';

interface LogState {
  txs: Transaction[];
  snaps: Snapshot[];
  importMeta: Record<string, string> | null;
  onEditSnap: (date: string) => void;
  onAddSnap?: (month: string) => void;
  onDelSnap: (date: string, btn?: HTMLButtonElement) => void;
  onBulkDelSnaps?: (dates: string[], btn?: HTMLButtonElement) => void;
  onAddTx?: () => void;
  onEditTx?: (rowId: bigint) => void;
  onDelTx?: (rowId: bigint, btn?: HTMLButtonElement) => void;
  onBulkDelTxs?: (rowIds: bigint[], btn?: HTMLButtonElement) => void;
  readOnly?: boolean;
}

const SNAP_PAGE_SIZES = [12, 24, 36] as const;
export const TX_PAGE_SIZES = [15, 25, 50, 100] as const;
const SNAP_PAGE_SIZE_KEY = 'wt:log:snapPageSize';
const TX_PAGE_SIZE_KEY = 'wt:log:txPageSize';

/** Sort value for ISO dates ("YYYY-MM" or "YYYY-MM-DD") so 'desc' means newest first. */
function isoDateSortValue(date: string): number {
  const ms = Date.parse(date.length === 7 ? `${date}-01` : date);
  return Number.isFinite(ms) ? ms : 0;
}

let _snapPageSize = loadPageSize(SNAP_PAGE_SIZE_KEY, SNAP_PAGE_SIZES, SNAP_PAGE_SIZES[0]);
const _snapTableState = createTableState({
  sort: { key: null, dir: null },
  filters: { search: '' },
});
let _lastOnEdit: ((date: string) => void) | null = null;
let _lastOnDel: ((date: string, btn?: HTMLButtonElement) => void) | null = null;
let _lastOnBulkDel: ((dates: string[], btn?: HTMLButtonElement) => void) | null = null;
let _lastOnAddTx: (() => void) | null = null;
let _lastOnEditTx: ((rowId: bigint) => void) | null = null;
let _lastOnDelTx: ((rowId: bigint, btn?: HTMLButtonElement) => void) | null = null;
let _lastOnBulkDelTxs: ((rowIds: bigint[], btn?: HTMLButtonElement) => void) | null = null;
let _readOnly = false;
let _snaps: Snapshot[] = [];
let _txs: Transaction[] = [];
let _snapBulkMode = false;
let _txBulkMode = false;
const _selectedSnapDates = new Set<string>();
const _selectedTxRowIds = new Set<string>();
const _txTableState = createTableState({
  sort: { key: null, dir: null },
  filters: { search: '', type: '', source: '' },
});
let _txPageSize = loadPageSize(TX_PAGE_SIZE_KEY, TX_PAGE_SIZES, TX_PAGE_SIZES[0]);
/** Filters were set by a chart drill-down (shown as a "From chart" note until changed). */
let _txFromChart = false;
let _txSearchTimer: ReturnType<typeof setTimeout> | undefined;
const TX_SEARCH_DELAY_MS = 150;
let _snapFromChart = false;

/** "DIVIDEND" → "Dividend", "SAVINGS_PLAN" → "Savings plan". */
export function txTypeLabel(type: string): string {
  const s = type.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const _openTxDetails = new Set<string>();

const LOG_VIEW_PANELS: Record<LogView, string> = {
  transactions: 'csv-import-card',
  snapshots: 'balance-card',
};

/** Show one Log sub-view (Transactions or Snapshots) and sync the tablist state. */
export function applyLogView(view: LogView): void {
  for (const v of LOG_VIEWS) {
    const active = v === view;
    const tab = document.getElementById(`log-tab-${v}`);
    if (tab) {
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('tabindex', active ? '0' : '-1');
    }
    const panel = document.getElementById(LOG_VIEW_PANELS[v]);
    if (panel) panel.hidden = !active;
  }
}

let _importModalCleanup: (() => void) | null = null;

/** Open or close the CSV import dialog. `userAction` remembers an explicit choice. */
export function setImportPanelOpen(open: boolean, _userAction = false): void {
  const modal = document.getElementById('csv-import-modal');
  const panel = document.getElementById('csv-import-panel');
  const toggle = document.getElementById('btn-toggle-import');
  toggle?.setAttribute('aria-expanded', String(open));
  if (!modal) return;
  if (open === !modal.hidden) {
    if (panel && open) panel.hidden = false;
    return;
  }
  modal.hidden = !open;
  if (panel) panel.hidden = !open;
  if (open) {
    _importModalCleanup = activateModalShell({
      overlay: modal,
      onDismiss: () => setImportPanelOpen(false, true),
    });
    const card = modal.querySelector<HTMLElement>('.dialog-card');
    card?.setAttribute('aria-modal', 'true');
    card?.focus({ preventScroll: true });
  } else {
    modal.querySelector('.dialog-card')?.removeAttribute('aria-modal');
    _importModalCleanup?.();
    _importModalCleanup = null;
    toggle?.focus({ preventScroll: true });
  }
}

export function isImportPanelOpen(): boolean {
  const modal = document.getElementById('csv-import-modal');
  return !!modal && !modal.hidden;
}

/** Short tab-badge label: exact up to 9.999, then "12k" / "1,2M" so the chip stays narrow. */
export function fmtCountBadge(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 10_000) return n.toLocaleString('de-DE');
  if (n < 1_000_000) return `${Math.floor(n / 1000)}k`;
  return `${(Math.floor(n / 100_000) / 10).toLocaleString('de-DE')}M`;
}

function setTabCount(id: string, tabId: string, label: string, n: number): void {
  const el = document.getElementById(id);
  if (el) {
    el.textContent = fmtCountBadge(n);
    if (n > 0) el.title = `${n.toLocaleString('de-DE')} ${label.toLowerCase()}`;
    else el.removeAttribute('title');
  }
  const tab = document.getElementById(tabId);
  if (tab) {
    if (n > 0) tab.setAttribute('aria-label', `${label} (${n.toLocaleString('de-DE')})`);
    else tab.removeAttribute('aria-label');
  }
}

function updateLogSummary(txs: Transaction[], snaps: Snapshot[]): void {
  setTabCount('log-count-transactions', 'log-tab-transactions', 'Transactions', txs.length);
  setTabCount('log-count-snapshots', 'log-tab-snapshots', 'Snapshots', snaps.length);
  const latestEl = document.getElementById('snap-latest-meta');
  if (latestEl) {
    const latest = snaps[snaps.length - 1];
    latestEl.textContent = latest
      ? `Latest ${fmtMon(latest.date)} \u00B7 ${fmtEur2(snapTotal(latest))}`
      : '';
  }
}

/** Renders the snapshot log tab: the add/edit form and the snapshot history list. */
export function renderLog(state: LogState): void {
  const { txs, snaps } = state;

  _lastOnEdit = state.onEditSnap;
  _lastOnDel = state.onDelSnap;
  _lastOnBulkDel = state.onBulkDelSnaps || null;
  _lastOnAddTx = state.onAddTx || null;
  _lastOnEditTx = state.onEditTx || null;
  _lastOnDelTx = state.onDelTx || null;
  _lastOnBulkDelTxs = state.onBulkDelTxs || null;
  _snapBulkMode = false;
  _txBulkMode = false;
  _selectedSnapDates.clear();
  _selectedTxRowIds.clear();
  _readOnly = !!state.readOnly;
  _snaps = snaps;
  _txs = txs;

  updateLogSummary(txs, snaps);
  attachTxListeners();
  _updateBulkControls('tx');
  renderTxList(_txs);

  attachFilterListeners();
  _updateBulkControls('snap');
  renderSnapList(_snaps, state.onEditSnap, state.onDelSnap);
  const strip = document.getElementById('snap-strip');
  if (strip)
    renderMonthStrip(
      strip,
      snaps.map((s) => s.date),
      {
        onAdd: (m) => state.onAddSnap?.(m),
        onReveal: (m) => {
          const date = _snaps.find((s) => s.date.slice(0, 7) === m)?.date;
          if (date) revealSnapshot(date);
        },
        readOnly: !!state.readOnly,
      },
    );
}

function attachFilterListeners(): void {
  const rerender = () => {
    _snapFromChart = false;
    if (_lastOnEdit && _lastOnDel) renderSnapList(_snaps, _lastOnEdit, _lastOnDel);
  };

  bindTableSearchFilter({
    elementId: 'snap-search',
    state: _snapTableState,
    filterKey: 'search',
    resetSort: true,
    rerender,
  });
  bindSearchClear(document.getElementById('snap-filter-bar'));
  bindFilterStatus(document.getElementById('snap-filter-status'), clearSnapFilters);
}

function clearSnapFilters(): void {
  _snapTableState.filters.search = '';
  _snapFromChart = false;
  setTablePage(_snapTableState, 1);
  const searchEl = document.getElementById('snap-search') as HTMLInputElement | null;
  if (searchEl) searchEl.value = '';
  if (_lastOnEdit && _lastOnDel) renderSnapList(_snaps, _lastOnEdit, _lastOnDel);
}

function getFilteredSnaps(snaps: Snapshot[]): Snapshot[] {
  let filtered = [...snaps].reverse();
  const searchTerm = getTableFilter(_snapTableState, 'search');
  if (searchTerm) {
    filtered = filtered.filter(
      (s) =>
        s.date.includes(searchTerm) ||
        (s.notes || '').toLowerCase().includes(searchTerm) ||
        fmtMon(s.date).toLowerCase().includes(searchTerm) ||
        quarterSearchText(s.date).toLowerCase().includes(searchTerm),
    );
  }
  return filtered;
}

const sourceOf = (t: Transaction): string => t.source || 'unknown';

interface TxScan {
  /** Newest first, with every filter applied. */
  filtered: Transaction[];
  /** Matches of the search and the source filter, for the type chips. */
  typeCounts: Map<string, number>;
  typeTotal: number;
  /** Matches of the search and the type filter, for the source chips. */
  sourceCounts: Map<string, number>;
  sourceTotal: number;
  allTypes: Set<string>;
  allSources: Map<string, number>;
}

/** One pass over the ledger for the list and for both chip groups' counts. */
function scanTxs(txs: Transaction[]): TxScan {
  const type = getTableFilter(_txTableState, 'type');
  const source = getTableFilter(_txTableState, 'source');
  const search = getTableFilter(_txTableState, 'search');
  const scan: TxScan = {
    filtered: [],
    typeCounts: new Map(),
    typeTotal: 0,
    sourceCounts: new Map(),
    sourceTotal: 0,
    allTypes: new Set(),
    allSources: new Map(),
  };
  // Newest first by default, matching the snapshot history.
  for (let i = txs.length - 1; i >= 0; i--) {
    const t = txs[i]!;
    const src = sourceOf(t);
    if (t.type) scan.allTypes.add(t.type);
    scan.allSources.set(src, (scan.allSources.get(src) ?? 0) + 1);
    if (
      search &&
      ![
        t.date,
        fmtDay(t.date),
        t.date.split('-').reverse().join('.'),
        quarterSearchText(t.date),
        t.name,
        t.isin,
        t.source,
        t.type,
      ]
        .concat(fmtEur2(t.amount), String(t.amount).replace('.', ','))
        .join(' ')
        .toLowerCase()
        .includes(search)
    )
      continue;
    const typeOk = !type || t.type === type;
    const sourceOk = !source || src === source;
    if (sourceOk) {
      scan.typeTotal++;
      if (t.type) scan.typeCounts.set(t.type, (scan.typeCounts.get(t.type) ?? 0) + 1);
    }
    if (typeOk) {
      scan.sourceTotal++;
      scan.sourceCounts.set(src, (scan.sourceCounts.get(src) ?? 0) + 1);
    }
    if (typeOk && sourceOk) scan.filtered.push(t);
  }
  return scan;
}

/**
 * Show one snapshot in the history (chart drill-down): filter to its month, matching the
 * ledger drill-down, and expand its row. Returns the row, or null when the snapshot is unknown.
 */
export function revealSnapshot(date: string): HTMLElement | null {
  if (!_lastOnEdit || !_lastOnDel || !_snaps.some((s) => s.date === date)) return null;
  const month = fmtMon(date);
  _snapTableState.filters.search = month.toLowerCase();
  _snapFromChart = true;
  const searchEl = document.getElementById('snap-search') as HTMLInputElement | null;
  if (searchEl) searchEl.value = month;
  const { pageItems: ordered } = sortAndPaginate(
    getFilteredSnaps(_snaps),
    snapColumns(),
    _snapTableState.sort,
    1,
    Number.MAX_SAFE_INTEGER,
  );
  const idx = Math.max(
    0,
    ordered.findIndex((s) => s.date === date),
  );
  setTablePage(_snapTableState, Math.floor(idx / _snapPageSize) + 1);
  // Only one snapshot is open at a time; a stale `snap:` entry later in the list would
  // otherwise be restored after (and replace) this one.
  for (const s of _snaps) if (s.date !== date) setCollapsed('snap:' + s.date, false);
  setCollapsed('snap:' + date, true);
  renderSnapList(_snaps, _lastOnEdit, _lastOnDel);
  return (
    [...document.querySelectorAll<HTMLElement>('#snaps-list .snap-row-compact:not(.th)')].find(
      (row) => row.dataset.date === date,
    ) ?? null
  );
}

/** Filter the transaction ledger (chart drill-down) and return the ledger card. */
export function showTransactions(filter: { search?: string; type?: string }): HTMLElement | null {
  const search = filter.search ?? '';
  const type = filter.type ?? '';
  clearTimeout(_txSearchTimer);
  _txTableState.filters.search = search.toLowerCase();
  _txTableState.filters.type = type;
  _txFromChart = true;
  setTablePage(_txTableState, 1);
  const searchEl = document.getElementById('tx-search') as HTMLInputElement | null;
  if (searchEl) searchEl.value = search;
  renderTxList(_txs);
  return document.getElementById('tx-ledger-card');
}

function _updateBulkControls(kind: 'tx' | 'snap'): void {
  const isTx = kind === 'tx';
  const hasBulkHandler = () => (isTx ? !!_lastOnBulkDelTxs : !!_lastOnBulkDel);
  const startBtn = document.getElementById(
    isTx ? 'btn-start-del-txs' : 'btn-start-del-snaps',
  ) as HTMLButtonElement | null;
  const actionsEl = document.getElementById(isTx ? 'tx-bulk-actions' : 'snap-bulk-actions');
  const selectAllBtn = document.getElementById(
    isTx ? 'btn-tx-select-all' : 'btn-snap-select-all',
  ) as HTMLButtonElement | null;
  const clearAllBtn = document.getElementById(
    isTx ? 'btn-tx-clear-all' : 'btn-snap-clear-all',
  ) as HTMLButtonElement | null;
  const deleteBtn = document.getElementById(
    isTx ? 'btn-del-txs' : 'btn-del-snaps',
  ) as HTMLButtonElement | null;
  const addBtn = isTx
    ? ((document.getElementById('btn-add-tx') as HTMLButtonElement | null) ?? null)
    : null;
  const addSnapBtn = !isTx
    ? ((document.getElementById('btn-add-snap') as HTMLButtonElement | null) ?? null)
    : null;
  if (!startBtn || !actionsEl || !selectAllBtn || !clearAllBtn || !deleteBtn) return;

  const isActive = isTx ? _txBulkMode : _snapBulkMode;
  const count = isTx ? _selectedTxRowIds.size : _selectedSnapDates.size;
  const filteredCount = isTx
    ? scanTxs(_txs).filtered.filter((t) => t.rowId != null).length
    : getFilteredSnaps(_snaps).length;

  const total = isTx ? _txs.length : _snaps.length;
  startBtn.hidden = _readOnly || !hasBulkHandler() || (total === 0 && !isActive);
  startBtn.textContent = isActive ? 'Cancel' : 'Select';
  startBtn.setAttribute('aria-pressed', String(isActive));
  actionsEl.hidden = !isActive || _readOnly || !hasBulkHandler();
  if (addBtn) addBtn.hidden = isActive;
  if (addSnapBtn) addSnapBtn.disabled = _readOnly || isActive;
  selectAllBtn.disabled = _readOnly || !isActive || filteredCount === 0;
  clearAllBtn.disabled = _readOnly || !isActive || count === 0;
  deleteBtn.textContent = count > 0 ? `Delete (${count})` : 'Delete';
  deleteBtn.disabled = _readOnly || !isActive || !hasBulkHandler() || count === 0;

  type BoundEl = HTMLButtonElement & { _bulkBound?: boolean };
  if (!(startBtn as BoundEl)._bulkBound) {
    (startBtn as BoundEl)._bulkBound = true;
    startBtn.addEventListener('click', () => {
      if (_readOnly || (isTx ? !_lastOnBulkDelTxs : !_lastOnBulkDel)) return;
      if (isTx) {
        _txBulkMode = !_txBulkMode;
        if (!_txBulkMode) _selectedTxRowIds.clear();
        setTablePage(_txTableState, 1);
        renderTxList(_txs);
        return;
      }
      _snapBulkMode = !_snapBulkMode;
      if (!_snapBulkMode) _selectedSnapDates.clear();
      setTablePage(_snapTableState, 1);
      if (_lastOnEdit && _lastOnDel) renderSnapList(_snaps, _lastOnEdit, _lastOnDel);
    });
  }
  if (!(selectAllBtn as BoundEl)._bulkBound) {
    (selectAllBtn as BoundEl)._bulkBound = true;
    selectAllBtn.addEventListener('click', () => {
      if (isTx) {
        for (const tx of scanTxs(_txs).filtered) {
          if (tx.rowId != null) _selectedTxRowIds.add(tx.rowId.toString());
        }
        renderTxList(_txs);
        return;
      }
      for (const snap of getFilteredSnaps(_snaps)) _selectedSnapDates.add(snap.date);
      if (_lastOnEdit && _lastOnDel) renderSnapList(_snaps, _lastOnEdit, _lastOnDel);
    });
  }
  if (!(clearAllBtn as BoundEl)._bulkBound) {
    (clearAllBtn as BoundEl)._bulkBound = true;
    clearAllBtn.addEventListener('click', () => {
      if (isTx) {
        _selectedTxRowIds.clear();
        renderTxList(_txs);
        return;
      }
      _selectedSnapDates.clear();
      if (_lastOnEdit && _lastOnDel) renderSnapList(_snaps, _lastOnEdit, _lastOnDel);
    });
  }
  if (!(deleteBtn as BoundEl)._bulkBound) {
    (deleteBtn as BoundEl)._bulkBound = true;
    deleteBtn.addEventListener('click', () => {
      if (isTx) {
        if (_readOnly || !_lastOnBulkDelTxs || _selectedTxRowIds.size === 0) return;
        _lastOnBulkDelTxs(
          Array.from(_selectedTxRowIds).map((id) => BigInt(id)),
          deleteBtn,
        );
        return;
      }
      if (_readOnly || !_lastOnBulkDel || _selectedSnapDates.size === 0) return;
      _lastOnBulkDel(Array.from(_selectedSnapDates), deleteBtn);
    });
  }
}

function snapShares(s: Snapshot) {
  const accounts = getACCTS().filter((a) => ((s[a.key] as number) || 0) > 0);
  const total = accounts.reduce((sum, a) => sum + Number(s[a.key]), 0);
  return accounts
    .map((a) => ({ a, share: ((s[a.key] as number) || 0) / total }))
    .sort((x, y) => y.share - x.share);
}

function snapColumns(): ColumnDef<Snapshot>[] {
  const columns: ColumnDef<Snapshot>[] = [];
  const chronological = [..._snaps].sort((a, b) => a.date.localeCompare(b.date));
  const change = new Map(
    chronological.map((s, i) => [
      s.date,
      i ? snapTotal(s) - snapTotal(chronological[i - 1]) : undefined,
    ]),
  );
  const skipped = new Map(
    chronological.map((s, i) => [
      s.date,
      i ? monthsBetween(chronological[i - 1]!.date, s.date) - 1 : 0,
    ]),
  );
  const gapNote = (date: string) =>
    skipped.get(date)
      ? `<span class="snap-gap">${plural(skipped.get(date)!, 'month')} missing before</span>`
      : '';
  const snapSub = (s: Snapshot) => {
    const delta = change.get(s.date);
    const tone = delta && delta > 0 ? 'pos' : delta && delta < 0 ? 'neg' : '';
    const text =
      delta === undefined ? 'First snapshot' : `${delta > 0 ? '+' : ''}${fmtEur2(delta)}`;
    return `<span class="snap-sub" aria-hidden="true"><span class="${tone}">${text}</span>${s.notes ? ' · Note' : ''}${gapNote(s.date)}</span>`;
  };
  if (_snapBulkMode && !_readOnly && !!_lastOnBulkDel) {
    columns.push({
      key: 'select',
      label: '',
      cellClass: () => 'snap-select-cell',
      cell: (s) =>
        `<input type="checkbox" class="snap-select-input js-snap-select" aria-label="Select ${fmtMon(s.date)}" data-date="${s.date}" ${
          _selectedSnapDates.has(s.date) ? 'checked' : ''
        }>`,
    });
  }
  columns.push(
    {
      key: 'month',
      label: 'Month',
      sortValue: (s) => isoDateSortValue(s.date),
      cell: (s) => `<span class="snap-month">${fmtMon(s.date)}</span>${snapSub(s)}`,
      cellClass: () => 'snap-month-cell',
    },
    {
      key: 'total',
      label: 'Net worth',
      align: 'right',
      sortValue: (s) => snapTotal(s),
      cell: (s) => `<span class="snap-total">${fmtEur2(snapTotal(s))}</span>`,
    },
    {
      key: 'segbar',
      label: 'Accounts',
      cellClass: () => 'snap-segbar',
      cellAttrs: (s) => {
        const shares = snapShares(s);
        if (!shares.length) return '';
        const label = shares
          .map(({ a, share }) => `${a.label} ${fmtPctVal(share * 100, 'auto')}`)
          .join(', ');
        return `aria-label="Account mix: ${esc(label)}" title="${esc(label)}"`;
      },
      cell: (s) => {
        return snapShares(s)
          .map(
            ({ a, share }) =>
              `<span class="snap-seg" style="flex-grow:${share};background:${safeColor(a.color)}" title="${esc(a.label)}: ${fmtEur2((s[a.key] as number) || 0)} · ${fmtPctVal(share * 100, 'auto')}"></span>`,
          )
          .join('');
      },
    },
    {
      key: 'change',
      label: 'Change',
      mobileHidden: true,
      cellClass: (s) => {
        const delta = change.get(s.date) ?? 0;
        return `snap-change${delta > 0 ? ' pos' : delta < 0 ? ' neg' : ''}`;
      },
      cell: (s) => {
        const delta = change.get(s.date);
        return delta === undefined ? '-' : `${delta > 0 ? '+' : ''}${fmtEur2(delta)}`;
      },
    },
    {
      key: 'note',
      label: 'Note',
      mobileHidden: true,
      cellClass: () => 'snap-note',
      cell: (s) => gapNote(s.date) + esc(String(s.notes || '')),
    },
  );
  return columns;
}

function renderSnapList(
  snaps: Snapshot[],
  onEdit: (date: string) => void,
  onDel: (date: string, btn?: HTMLButtonElement) => void,
): void {
  const el = document.getElementById('snaps-list')!;
  if (!snaps.length) {
    _selectedSnapDates.clear();
    _snapFromChart = false;
    setTablePage(_snapTableState, 1);
    el.innerHTML = tableEmptyStateHtml(
      '<p class="note">No snapshots yet. Add your first one above.</p>',
    );
    renderFilterStatus(document.getElementById('snap-filter-status'), {
      shown: 0,
      total: 0,
      noun: 'snapshots',
      active: false,
    });
    hidePagination();
    _updateBulkControls('snap');
    return;
  }

  const filtered = getFilteredSnaps(snaps);
  renderFilterStatus(document.getElementById('snap-filter-status'), {
    shown: filtered.length,
    total: snaps.length,
    noun: 'snapshots',
    active: !!getTableFilter(_snapTableState, 'search'),
    note: _snapFromChart ? 'From chart' : undefined,
  });

  if (filtered.length === 0) {
    el.innerHTML = tableEmptyStateHtml(
      '<p class="note">No matching snapshots. <button type="button" class="btn-link filter-clear-all js-clear-snap-filters">Clear filters</button></p>',
    );
    hidePagination();
    el.querySelector('.js-clear-snap-filters')?.addEventListener('click', clearSnapFilters);
    _updateBulkControls('snap');
    return;
  }

  // Column definitions
  const columns = snapColumns();
  const snapRows = rowsFor('snap-pagination', _snapPageSize, filtered.length);

  // Apply sort (before pagination)
  const { pageItems, page, totalPages } = sortAndPaginate(
    filtered,
    columns,
    _snapTableState.sort,
    _snapTableState.page,
    snapRows,
  );
  setTablePage(_snapTableState, page);
  const rowClass =
    _snapBulkMode && !_readOnly && !!_lastOnBulkDel
      ? 'snap-row-compact snap-row-selectable'
      : 'snap-row-compact';

  // Compact row layout - fixed 3-column (Month / Net worth / segment indicator)
  el.innerHTML = `
    <div class="${rowClass} th" role="row" id="snap-table-header">
      ${renderTableHeader(columns, _snapTableState.sort)}
    </div>
    ${pageItems
      .map(
        (s) =>
          `<div class="${rowClass}" id="snap-row-${encodeURIComponent(s.date)}" role="row" tabindex="0" aria-expanded="false" data-date="${s.date}">
        ${renderTableRow(columns, s)}
      </div>`,
      )
      .join('')}
  `;

  // Bind sort handler on header row
  bindSortedTableHeader(
    document.getElementById('snap-table-header'),
    _snapTableState.sort,
    (newState) => {
      setTableSort(_snapTableState, newState);
      renderSnapList(_snaps, onEdit, onDel);
    },
  );

  // Row tap-to-expand detail panel (delegated on #snaps-list)
  const listEl = document.getElementById('snaps-list');
  bindRowGestures(listEl, '.snap-row-compact:not(.th)', (row) => {
    const date = row.dataset.date;
    if (!date || _readOnly || _snapBulkMode) return [];
    return [
      { label: 'Edit', run: () => _lastOnEdit?.(date) },
      { label: 'Delete', run: () => _lastOnDel?.(date) },
    ];
  });
  bindExpandableRows({
    container: listEl,
    rowSelector: '.snap-row-compact:not(.th)',
    detailSelector: '.snap-detail',
    getItem: (row) => {
      const date = row.dataset.date;
      return date ? _snaps.find((s) => s.date === date) : undefined;
    },
    createDetail: (row, snap) =>
      _createSnapDetail(snap, row.dataset.date || '', _lastOnEdit!, _lastOnDel!),
    ignoreClick: (target) =>
      !!target.closest('.js-edit-snap') ||
      !!target.closest('.js-del-snap') ||
      !!target.closest('.js-snap-select'),
    onExpandedChange: onSnapExpandedChange,
  });

  // Restore previously expanded snap row (if still on this page)
  restoreExpandableRows({
    container: listEl,
    rowSelector: '.snap-row-compact:not(.th)',
    detailSelector: '.snap-detail',
    getItem: (row) => {
      const date = row.dataset.date;
      return date ? snaps.find((s) => s.date === date) : undefined;
    },
    createDetail: (row, snap) => _createSnapDetail(snap, row.dataset.date || '', onEdit, onDel),
    isExpanded: (row) => {
      const date = row.dataset.date;
      return !!date && isCollapsed('snap:' + date);
    },
    onExpandedChange: onSnapExpandedChange,
  });

  el.querySelectorAll('.js-snap-select').forEach((input) => {
    input.addEventListener('click', (ev) => ev.stopPropagation());
    input.addEventListener('change', (ev) => {
      ev.stopPropagation();
      const checkbox = ev.currentTarget as HTMLInputElement;
      const date = checkbox.dataset.date;
      if (!date) return;
      if (checkbox.checked) _selectedSnapDates.add(date);
      else _selectedSnapDates.delete(date);
      _updateBulkControls('snap');
    });
  });

  // Pagination controls
  renderPagination(
    'snap-pagination',
    _snapTableState.page,
    totalPages,
    (page) => {
      setTablePage(_snapTableState, page);
      renderSnapList(snaps, onEdit, onDel);
      _updateBulkControls('snap');
    },
    {
      totalItems: filtered.length,
      pageSize: snapRows,
      pageSizeOptions: SNAP_PAGE_SIZES,
      itemLabel: 'snapshots',
      onPageSizeChange: (size) => {
        _snapPageSize = size;
        savePageSize(SNAP_PAGE_SIZE_KEY, size);
        setTablePage(_snapTableState, 1);
        renderSnapList(snaps, onEdit, onDel);
      },
    },
  );
  _updateBulkControls('snap');
}

function onSnapExpandedChange(row: HTMLElement, expanded: boolean): void {
  const date = row.dataset.date;
  if (!date) return;
  setCollapsed('snap:' + date, expanded);
  if (expanded) row.setAttribute('aria-controls', `snap-detail-${encodeURIComponent(date)}`);
  else row.removeAttribute('aria-controls');
}

/** Build the detail panel shown beneath an expanded snapshot row. */
function _createSnapDetail(
  snap: Snapshot,
  date: string,
  onEdit: (d: string) => void,
  onDel: (d: string, btn?: HTMLButtonElement) => void,
): HTMLElement {
  const shares = new Map(snapShares(snap).map(({ a, share }) => [a.key, share]));
  const balance = (key: string) => (snap[key] as number) || 0;
  const detailRows = getACCTS()
    .filter((a) => balance(a.key))
    .sort((x, y) => balance(y.key) - balance(x.key))
    .map((a) => {
      const share = shares.get(a.key);
      return `<div class="snap-detail-account"><span class="hold-detail-label"><span class="hold-dot" style="background:${safeColor(a.color)}" aria-hidden="true"></span>${esc(a.label)}${balance(a.key) < 0 ? OVERDRAWN_BADGE : ''}</span><span class="hold-detail-value${balance(a.key) < 0 ? ' neg' : ''}">${fmtEur2(balance(a.key))}<span class="snap-detail-share" title="Share of positive account balances">${share ? fmtPctVal(share * 100, 'auto') : ''}</span></span></div>`;
    })
    .join('');
  const holdingNames = new Map(
    getHoldings().map((holding) => [holding.isin, holding.shortName || holding.name]),
  );
  const previous = _snaps
    .filter((candidate) => candidate.date.slice(0, 7) < snap.date.slice(0, 7))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const monthIndex = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7));
  const interval = previous ? monthIndex(snap.date) - monthIndex(previous.date) : 0;
  const comparisonLabel = previous
    ? `change vs ${fmtMon(previous.date)}${interval > 1 ? ` (${interval}-month gap)` : ''}`
    : 'no prior snapshot';
  const positionGroups = getACCTS()
    .map((account) => ({
      account,
      positions: Object.entries(accountPositionValues(snap, account.key)).sort(
        ([isinA, a], [isinB, b]) =>
          b - a ||
          (holdingNames.get(isinA) || isinA).localeCompare(holdingNames.get(isinB) || isinB),
      ),
      baseline: accountPositionValues(previous ?? null, account.key),
    }))
    .filter((group) => group.positions.length);
  const positionCount = positionGroups.reduce((sum, group) => sum + group.positions.length, 0);
  const changeCell = (value: number, priorValue: number | undefined): string => {
    if (priorValue === undefined)
      return '<td class="snap-position-change" title="No saved value in the comparison month">Not recorded</td>';
    const delta = value - priorValue;
    const sign = delta > 0 ? '+' : '';
    const tone = delta > 0 ? ' pos' : delta < 0 ? ' neg' : '';
    const pct =
      priorValue === 0
        ? '<span class="snap-position-pct" title="Percentage unavailable: the comparison value was zero">n/a</span>'
        : `<span class="snap-position-pct">${sign}${fmtPctVal((delta / priorValue) * 100, 2)}</span>`;
    return `<td class="snap-position-change${tone}">${sign}${fmtEur2(delta)}${pct}</td>`;
  };
  const positionBody = positionGroups
    .map(({ account, positions, baseline }) => {
      const group =
        positionGroups.length > 1
          ? `<tr class="snap-position-group"><th scope="colgroup" colspan="${previous ? 3 : 2}">${esc(account.label)}</th></tr>`
          : '';
      const rows = positions
        .map(
          ([isin, value]) =>
            `<tr><th scope="row">${esc(holdingNames.get(isin) || isin)}</th><td>${fmtEur2(value)}</td>${previous ? changeCell(value, baseline[isin]) : ''}</tr>`,
        )
        .join('');
      return `<tbody>${group}${rows}</tbody>`;
    })
    .join('');
  const positionAccountLabel =
    positionGroups.length === 1 ? ` · ${esc(positionGroups[0].account.label)}` : '';
  const positionTable = positionCount
    ? `<details class="hold-detail-accounts snap-detail-positions"><summary>${ROW_DISCLOSURE_ICON}Positions${positionAccountLabel} · ${positionCount} · ${esc(comparisonLabel)}</summary><table class="snap-position-table" aria-label="Holding valuations by account, ${esc(fmtMon(snap.date))}"><thead><tr><th scope="col">holding</th><th scope="col">Value</th>${previous ? '<th scope="col">Change</th>' : ''}</tr></thead>${positionBody}</table>${previous ? '<p class="note snap-position-note">Valuation movement, not investment returns. Trades and transfers also affect it.</p>' : ''}</details>`
    : '';
  const panel = document.createElement('div');
  panel.className = 'hold-detail snap-detail';
  panel.id = `snap-detail-${encodeURIComponent(date)}`;
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-labelledby', `snap-row-${encodeURIComponent(date)}`);
  panel.innerHTML = `
    <div class="snap-account-grid">${detailRows}</div>
    ${positionTable}
    ${snap.notes ? `<div class="snap-detail-note"><span class="hold-detail-label">Note</span><span class="hold-detail-value">${esc(snap.notes)}</span></div>` : ''}
    ${
      _readOnly
        ? ''
        : `<div class="snap-detail-actions">
      <button class="btn btn-sm btn-outline js-edit-snap" data-date="${date}">Edit</button>
      <button class="btn btn-sm btn-danger js-del-snap" data-date="${date}">Delete</button>
    </div>`
    }`;
  panel.querySelector('.js-edit-snap')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onEdit(date);
  });
  panel.querySelector('.js-del-snap')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    onDel(date, ev.currentTarget as HTMLButtonElement);
  });
  return panel;
}

function hidePagination(): void {
  const el = document.getElementById('snap-pagination');
  if (el) el.innerHTML = '';
}

const TX_DETAIL_SELECTOR = '.tx-detail';

function txKey(tx: Transaction, index: number): string {
  return tx.id || (tx.rowId != null ? `row:${tx.rowId}` : `idx:${index}`);
}

export function txDetailId(key: string): string {
  return `tx-detail-${key.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

/** Build the detail panel shown beneath an expanded ledger row (all stored fields). */
export function createTxDetail(tx: Transaction, key: string): HTMLElement {
  const field = (label: string, value: string, cls = '') =>
    `<div><span class="hold-detail-label">${label}</span><span class="hold-detail-value${cls ? ' ' + cls : ''}">${value}</span></div>`;
  const parts: string[] = [];
  if (tx.name) parts.push(field('Name', esc(tx.name)));
  if (tx.isin) parts.push(field('ISIN', esc(tx.isin), 'hold-detail-isin'));
  parts.push(
    field('Amount', fmtTxMoney(tx.amount || 0, tx.currency), (tx.amount || 0) < 0 ? 'neg' : 'pos'),
  );
  if (tx.shares) parts.push(field('Shares', fmtShares(tx.shares)));
  if (tx.price) parts.push(field('Price', fmtTxMoney(tx.price, tx.currency)));
  if (tx.fee) parts.push(field('Fee', fmtTxMoney(tx.fee, tx.currency)));
  if (tx.tax) parts.push(field('Tax', fmtTxMoney(tx.tax, tx.currency)));
  if (tx.currency) parts.push(field('Currency', esc(tx.currency.toUpperCase())));
  if (tx.fxRate && tx.fxRate !== 1) parts.push(field('FX rate', esc(String(tx.fxRate))));
  if (tx.source) parts.push(field('Source', esc(sourceLabel(tx.source))));
  if (tx.category) parts.push(field('Category', esc(tx.category)));
  if (tx.note)
    parts.push(
      `<div class="snap-detail-note"><span class="hold-detail-label">Note</span><span class="hold-detail-value">${esc(tx.note)}</span></div>`,
    );
  const panel = document.createElement('div');
  panel.className = 'hold-detail tx-detail';
  panel.id = txDetailId(key);
  panel.dataset.txkey = key;
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', `Transaction details, ${fmtDay(tx.date)}`);
  panel.innerHTML =
    parts.join('') +
    (_readOnly || _txBulkMode || tx.rowId == null
      ? ''
      : `<div class="snap-detail-actions tx-detail-actions">
      <button class="btn btn-sm btn-outline js-edit-tx" data-rowid="${tx.rowId}">Edit</button>
      <button class="btn btn-sm btn-danger js-del-tx" data-rowid="${tx.rowId}">Delete</button>
    </div>`);
  return panel;
}

function toggleTxDetail(row: HTMLElement): void {
  const key = row.dataset.txkey;
  if (!key) return;
  const next = row.nextElementSibling as HTMLElement | null;
  if (next?.matches(TX_DETAIL_SELECTOR)) {
    next.remove();
    row.setAttribute('aria-expanded', 'false');
    _openTxDetails.delete(key);
    return;
  }
  const tx = _txByKey.get(key);
  if (!tx) return;
  row.insertAdjacentElement('afterend', createTxDetail(tx, key));
  row.setAttribute('aria-expanded', 'true');
  _openTxDetails.add(key);
}

let _txByKey = new Map<string, Transaction>();

function txColumns(): ColumnDef<Transaction>[] {
  return [
    {
      key: 'date',
      label: 'Date',
      sortValue: (t) => isoDateSortValue(t.date),
      cellAttrs: () => 'data-ledger-label="Date"',
      cell: (t) => `<span class="snap-month">${fmtDay(t.date)}</span>`,
    },
    {
      key: 'type',
      label: 'Type',
      sortValue: (t) => t.type,
      cellAttrs: () => 'data-ledger-label="Type"',
      cell: (t) => `<span class="tx-ledger-chip">${esc(t.type || '-')}</span>`,
    },
    {
      key: 'source',
      label: 'Source',
      sortValue: (t) => t.source || '',
      cellAttrs: (t) => `data-ledger-label="Source"${!t.source ? ' data-ledger-empty="1"' : ''}`,
      cell: (t) =>
        t.source
          ? `<span class="tx-ledger-source tx-ledger-chip-trim" title="${esc(sourceLabel(t.source))}">${esc(sourceLabel(t.source))}</span>`
          : '',
    },
    {
      key: 'name',
      label: 'Name',
      sortValue: (t) => t.name || '',
      cellAttrs: (t) => `data-ledger-label="Name"${!t.name ? ' data-ledger-empty="1"' : ''}`,
      cell: (t) =>
        t.name
          ? `<span class="tx-ledger-name" data-etf-isin="${esc(t.isin || '')}" data-etf-name="${esc(t.name)}">${esc(t.name)}</span>${
              t.isin ? `<span class="tx-ledger-meta tx-ledger-isin">${esc(t.isin)}</span>` : ''
            }`
          : '',
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortValue: (t) => t.amount || 0,
      cellAttrs: () => 'data-ledger-label="Amount"',
      cell: (t) => {
        const amountHtml = `<span class="tx-ledger-amount ${(t.amount || 0) < 0 ? 'neg' : 'pos'}">${fmtTxMoney(t.amount || 0, t.currency)}</span>`;
        const sharesHtml = t.shares
          ? `<span class="tx-ledger-meta">${fmtShares(t.shares)} shares</span>`
          : '';
        const taxHtml =
          t.type === 'INTEREST' && t.tax
            ? `<span class="tx-ledger-meta">Tax ${fmtTxMoney(t.tax, t.currency)}</span>`
            : '';
        return amountHtml + sharesHtml + taxHtml;
      },
    },
  ];
}

const _moneyFormats = new Map<string, Intl.NumberFormat>();

export function fmtTxMoney(n: number, currency: string | undefined): string {
  const code = (currency || 'EUR').toUpperCase();
  const safeCode = /^[A-Z]{3}$/.test(code) ? code : 'EUR';
  let format = _moneyFormats.get(safeCode);
  if (!format) {
    format = new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: safeCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    _moneyFormats.set(safeCode, format);
  }
  return format.format(Number.isFinite(n) ? n : 0);
}

function attachTxListeners(): void {
  const searchEl = document.getElementById('tx-search') as
    | (HTMLInputElement & { _bound?: boolean })
    | null;
  const typeEl = document.getElementById('tx-type-filter');
  const sourceEl = document.getElementById('tx-source-filter');
  const addBtn = document.getElementById('btn-add-tx') as
    | (HTMLButtonElement & { _bound?: boolean })
    | null;
  const listEl = document.getElementById('tx-ledger-list') as
    | (HTMLElement & { _bound?: boolean })
    | null;

  if (searchEl && !searchEl._bound) {
    searchEl._bound = true;
    searchEl.addEventListener('input', () => {
      clearTimeout(_txSearchTimer);
      _txSearchTimer = setTimeout(() => {
        _txTableState.filters.search = searchEl.value.toLowerCase();
        _txFromChart = false;
        setTablePage(_txTableState, 1);
        renderTxList(_txs);
      }, TX_SEARCH_DELAY_MS);
    });
  }
  bindChipGroup(typeEl, 'tx-type', (value) => {
    if (value === getTableFilter(_txTableState, 'type')) return;
    _txTableState.filters.type = value;
    _txFromChart = false;
    setTablePage(_txTableState, 1);
    renderTxList(_txs);
  });
  bindChipGroup(sourceEl, 'tx-source', (value) => {
    if (value === getTableFilter(_txTableState, 'source')) return;
    _txTableState.filters.source = value;
    _txFromChart = false;
    setTablePage(_txTableState, 1);
    renderTxList(_txs);
  });
  bindSearchClear(document.getElementById('tx-filter-bar'));
  const clearTxFilters = () => {
    clearTimeout(_txSearchTimer);
    _txTableState.filters.search = '';
    _txTableState.filters.type = '';
    _txTableState.filters.source = '';
    _txFromChart = false;
    setTablePage(_txTableState, 1);
    const input = document.getElementById('tx-search') as HTMLInputElement | null;
    if (input) input.value = '';
    renderTxList(_txs);
  };
  bindFilterStatus(document.getElementById('tx-filter-status'), clearTxFilters);
  if (listEl && !listEl.dataset.clearBound) {
    listEl.dataset.clearBound = '1';
    listEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-clear-filters]')) clearTxFilters();
    });
  }
  if (addBtn && !addBtn._bound) {
    addBtn._bound = true;
    addBtn.addEventListener('click', () => {
      if (_readOnly) return;
      _lastOnAddTx?.();
    });
  }
  if (listEl && !listEl._bound) {
    listEl._bound = true;
    listEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const editBtn = target.closest('.js-edit-tx') as HTMLButtonElement | null;
      if (editBtn) {
        const raw = editBtn.dataset.rowid;
        const rowId = raw ? BigInt(raw) : null;
        if (rowId != null) _lastOnEditTx?.(rowId);
        return;
      }
      const delBtn = target.closest('.js-del-tx') as HTMLButtonElement | null;
      if (delBtn) {
        const raw = delBtn.dataset.rowid;
        const rowId = raw ? BigInt(raw) : null;
        if (rowId != null) _lastOnDelTx?.(rowId, delBtn);
        return;
      }
      if (target.closest('button, a, input, select, label, textarea')) return;
      const row = target.closest('.tx-row:not(.th)') as HTMLElement | null;
      if (row) toggleTxDetail(row);
    });
    listEl.addEventListener('keydown', (e) => {
      const row = e.target as HTMLElement;
      if (!row.matches?.('.tx-row:not(.th)')) return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggleTxDetail(row);
    });
    listEl.addEventListener('change', (e) => {
      const inp = (e.target as HTMLElement).closest('.js-tx-select') as HTMLInputElement | null;
      if (!inp) return;
      const rowId = inp.dataset.rowid;
      if (!rowId) return;
      if (inp.checked) _selectedTxRowIds.add(rowId);
      else _selectedTxRowIds.delete(rowId);
      _updateBulkControls('tx');
    });
  }
}

function renderTxList(txs: Transaction[]): void {
  const listEl = document.getElementById('tx-ledger-list');
  const paginationEl = document.getElementById('tx-pagination');
  const typeEl = document.getElementById('tx-type-filter');
  const sourceEl = document.getElementById('tx-source-filter');
  const groupsEl = document.getElementById('tx-filter-groups');
  const statusEl = document.getElementById('tx-filter-status');
  const addBtn = document.getElementById('btn-add-tx') as HTMLButtonElement | null;
  if (!listEl) return;
  bindRowGestures(listEl, '.tx-row:not(.th)', (row) => {
    const tx = row.dataset.txkey ? _txByKey.get(row.dataset.txkey) : undefined;
    if (!tx?.rowId || _readOnly || _txBulkMode) return [];
    const id = tx.rowId;
    return [
      ...(_lastOnEditTx ? [{ label: 'Edit', run: () => _lastOnEditTx?.(id) }] : []),
      ...(_lastOnDelTx ? [{ label: 'Delete', run: () => _lastOnDelTx?.(id) }] : []),
    ];
  });
  if (addBtn) addBtn.disabled = _readOnly;
  if (addBtn) addBtn.hidden = _txBulkMode;
  listEl.className = `tx-ledger-grid${_readOnly ? ' tx-ledger-grid-readonly' : ''}`;

  // A filter whose type or source no longer exists in the ledger is dropped.
  const pickedType = getTableFilter(_txTableState, 'type');
  if (pickedType && !txs.some((t) => t.type === pickedType)) _txTableState.filters.type = '';
  const pickedSource = getTableFilter(_txTableState, 'source');
  if (pickedSource && !txs.some((t) => sourceOf(t) === pickedSource))
    _txTableState.filters.source = '';
  const scan = scanTxs(txs);

  // Type chips: only types present in the ledger, each with its count; hidden for a single type.
  const types = [...scan.allTypes].sort();
  const currentType = getTableFilter(_txTableState, 'type');
  if (typeEl) {
    typeEl.hidden = types.length < 2;
    const typeGroup = typeEl.closest<HTMLElement>('.filter-group');
    if (typeGroup) typeGroup.hidden = types.length < 2;
    typeEl.innerHTML =
      types.length < 2
        ? ''
        : chipButtonsHtml({
            attr: 'tx-type',
            value: currentType,
            chips: [
              { value: '', label: 'All', count: scan.typeTotal },
              ...types.map((type) => ({
                value: type,
                label: txTypeLabel(type),
                count: scan.typeCounts.get(type) ?? 0,
              })),
            ],
          });
  }

  // Source chips: one per source in the ledger, counted within the other filters; hidden for one source.
  const sources = [...scan.allSources.keys()].sort(
    (a, b) => scan.allSources.get(b)! - scan.allSources.get(a)! || a.localeCompare(b),
  );
  const currentSource = getTableFilter(_txTableState, 'source');
  const showSources = sources.length > 1;
  const showTypes = types.length > 1;
  if (sourceEl) {
    sourceEl.hidden = !showSources;
    const group = sourceEl.closest<HTMLElement>('.filter-group');
    if (group) group.hidden = !showSources;
    sourceEl.innerHTML = showSources
      ? chipButtonsHtml({
          attr: 'tx-source',
          value: currentSource,
          chips: [
            { value: '', label: 'All', count: scan.sourceTotal },
            ...sources.map((source) => ({
              value: source,
              label: sourceLabel(source),
              count: scan.sourceCounts.get(source) ?? 0,
            })),
          ],
        })
      : '';
  }
  if (groupsEl) groupsEl.hidden = !showSources && !showTypes;

  if (!txs.length) {
    _selectedTxRowIds.clear();
    listEl.innerHTML = tableEmptyStateHtml(
      '<p class="note">No transactions yet. Import a CSV export from your broker or add one manually.</p>',
    );
    if (paginationEl) paginationEl.innerHTML = '';
    renderFilterStatus(statusEl, { shown: 0, total: 0, noun: 'transactions', active: false });
    _updateBulkControls('tx');
    return;
  }

  const filtered = scan.filtered;
  renderFilterStatus(statusEl, {
    shown: filtered.length,
    total: txs.length,
    noun: 'transactions',
    active: !!(currentType || currentSource || getTableFilter(_txTableState, 'search')),
    note: _txFromChart ? 'From chart' : undefined,
  });

  if (!filtered.length) {
    listEl.innerHTML = tableEmptyStateHtml(
      '<p class="note">No matching transactions. <button type="button" class="btn-link filter-clear-all" data-clear-filters>Clear filters</button></p>',
    );
    if (paginationEl) paginationEl.innerHTML = '';
    _updateBulkControls('tx');
    return;
  }

  const columns = txColumns();
  const txRows = rowsFor('tx-pagination', _txPageSize, filtered.length);
  const { pageItems, page, totalPages } = sortAndPaginate(
    filtered,
    columns,
    _txTableState.sort,
    _txTableState.page,
    txRows,
  );
  setTablePage(_txTableState, page);
  const showActions = !_readOnly;
  const showSelection = !_readOnly && !!_lastOnBulkDelTxs && _txBulkMode;
  const pageStart = (page - 1) * txRows;
  const byDate = !_txTableState.sort.key || _txTableState.sort.key === 'date';
  let prevMonth = '';
  _txByKey = new Map();

  listEl.innerHTML = `
    <div class="tbl-row th tx-row" role="row" id="tx-table-header">
      ${renderTableHeader(columns, _txTableState.sort)}
      ${
        showActions
          ? `<div class="u-right" role="columnheader">${showSelection ? 'Select' : 'Actions'}</div>`
          : ''
      }
    </div>
    ${pageItems
      .map((tx, i) => {
        const key = txKey(tx, pageStart + i);
        _txByKey.set(key, tx);
        const actionBtns = showSelection
          ? tx.rowId
            ? `<input type="checkbox" class="js-tx-select" data-rowid="${tx.rowId}" aria-label="Select transaction on ${fmtDay(tx.date)}" ${
                _selectedTxRowIds.has(tx.rowId.toString()) ? 'checked' : ''
              }>`
            : ''
          : !showActions || !tx.rowId
            ? ''
            : `<button class="btn btn-sm btn-outline btn-icon js-edit-tx" data-rowid="${tx.rowId}" aria-label="Edit transaction" title="Edit transaction">${EDIT_ICON}</button>
            <button class="btn btn-sm btn-danger btn-icon js-del-tx" data-rowid="${tx.rowId}" aria-label="Delete transaction" title="Delete transaction">${DELETE_ICON}</button>`;
        const [dateCol, typeCol, ...restCols] = columns;
        const headerCells = renderTableRow([dateCol, typeCol], tx);
        const sourceChip = tx.source
          ? `<span class="tx-ledger-source tx-ledger-chip-trim tx-header-source" title="${esc(sourceLabel(tx.source))}">${esc(sourceLabel(tx.source))}</span>`
          : '';
        const mobileActionsCell =
          !showActions || !tx.rowId
            ? ''
            : `<div role="cell" class="tx-actions tx-actions-mobile" data-ledger-label="${
                showSelection ? 'Select' : 'Actions'
              }">
            ${actionBtns}
          </div>`;
        const desktopActionsCell =
          !showActions || !tx.rowId
            ? ''
            : `<div role="cell" class="tx-actions tx-actions-desktop" data-ledger-label="${
                showSelection ? 'Select' : 'Actions'
              }">
            ${actionBtns}
          </div>`;
        const bodyCells = renderTableRow(restCols, tx);
        // Sorted by date, phones group rows under their month, so the row line omits the year.
        const month = tx.date.slice(0, 7);
        const monthHead =
          byDate && month && month !== prevMonth
            ? `<div class="tx-month-head" aria-hidden="true">${fmtMon(month)}</div>`
            : '';
        prevMonth = month;
        const day = byDate ? fmtDay(tx.date).replace(/ \d{4}$/, '') : fmtDay(tx.date);
        const sub = [
          day,
          tx.name ? txTypeLabel(tx.type || '-') : '',
          tx.source ? sourceLabel(tx.source) : '',
        ]
          .filter(Boolean)
          .map(esc)
          .join(' · ');
        const title = tx.name
          ? ''
          : `<span class="tx-row-title" role="cell">${esc(txTypeLabel(tx.type || '-'))}</span>`;
        return `${monthHead}<div class="tbl-row tx-row" role="row" tabindex="0" aria-expanded="false" aria-controls="${txDetailId(key)}"         data-txkey="${esc(key)}">
          <div class="tx-card-header">${headerCells}${sourceChip}${mobileActionsCell}</div>
          ${bodyCells}${title}
          <div role="cell" class="tx-row-sub">${sub}</div>
          ${desktopActionsCell}
        </div>`;
      })
      .join('')}
  `;

  // Re-open details that were expanded before the re-render (still on this page).
  if (_openTxDetails.size) {
    const keys = new Set(_openTxDetails);
    _openTxDetails.clear();
    listEl.querySelectorAll<HTMLElement>('.tx-row:not(.th)').forEach((row) => {
      if (row.dataset.txkey && keys.has(row.dataset.txkey)) toggleTxDetail(row);
    });
  }

  bindSortedTableHeader(
    document.getElementById('tx-table-header'),
    _txTableState.sort,
    (newState) => {
      setTableSort(_txTableState, newState);
      renderTxList(txs);
    },
  );

  attachEtfPopovers(listEl);

  renderPagination(
    'tx-pagination',
    _txTableState.page,
    totalPages,
    (page) => {
      setTablePage(_txTableState, page);
      renderTxList(txs);
    },
    {
      totalItems: filtered.length,
      pageSize: txRows,
      pageSizeOptions: TX_PAGE_SIZES,
      itemLabel: 'transactions',
      onPageSizeChange: (size) => {
        _txPageSize = size;
        savePageSize(TX_PAGE_SIZE_KEY, size);
        setTablePage(_txTableState, 1);
        renderTxList(txs);
      },
    },
  );
  _updateBulkControls('tx');
}
