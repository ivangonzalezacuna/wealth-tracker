import { showStripYear } from '../views/monthStrip';
import { ledgerProblem } from '../model/ledgerError';
import { notify } from '../ui/toast';
import { app } from './state';
import {
  saveSnapshots,
  upsertSnapshot,
  loadTransactions,
  insertTransaction,
  updateTransaction,
  deleteTransaction,
  deleteTransactions,
} from '../db';
import { scheduleUpload } from '../sync/engine';
import {
  getAccounts,
  getACCTS,
  getCostBasisMethod,
  getHoldings,
  getSettings,
  saveSnapshotMapping,
} from '../store/config';
import { getSnapshotMapping, SNAPSHOT_MAPPINGS_KEY } from '../import/snapshotMapping';
import { parsePositionKey } from '../model/snapshotPositions';
import { isAccountClosedInMonth } from '../model/accounts';
import { computePD } from '../portfolio';
import { accountCurrencyList } from '../model/accountSuggestions';
import { fmtMon, showMsg, currentMonth, fmtDay, plural } from '../utils';
import { lastLoggableMonth, monthRange } from '../model/monthCalendar';
import {
  setCachedSnapshots,
  setCachedTransactions,
  setCachedAggregates,
  setInputsHash,
  computeInputsHash,
  holdingsSignature,
} from '../cache/db';
import { confirmDialog } from '../ui/confirmDialog';
import { transactionDialog } from '../ui/transactionDialog';
import { snapshotDialog } from '../ui/snapshotDialog';
import type { Snapshot, Transaction, PortfolioData } from '../types';
import { buildAppSecuritySuggestions } from './securityData';
import { getNonBaseCurrencies } from '../model/snapshotFx';
import { APP_CURRENCY } from '../fx';
import { prefetchMonthEndRates, type FxPrefetchResult } from '../services/fxRateService';
import {
  state,
  ensureWriteAccess,
  runSynchronizedWrite,
  performWriteAction,
  showSection,
  showLogView,
  renderAll,
  showCacheWriteWarning,
  isSyncBusy,
} from '../main';

export function initSnapForm() {
  document.getElementById('btn-add-snap')?.addEventListener('click', () => saveMonthlyUpdate());
}

// oxlint-disable-next-line require-await -- callers await a Promise<boolean>
async function saveSnapshot(snap: Snapshot): Promise<boolean | 'cancelled'> {
  const date = snap.date;
  if (!date) {
    showMsg('snap-msg', 'Please select a month.', false);
    return false;
  }
  if (date > currentMonth()) {
    showMsg('snap-msg', 'Cannot log a future month.', false);
    return false;
  }

  const btn = document.getElementById('btn-add-snap') as HTMLButtonElement;
  let cancelled = false;
  const saved = await performWriteAction({
    onCancel: () => (cancelled = true),
    msgId: 'snap-msg',
    button: btn,
    busyText: 'Saving...',
    next: `Saving ${fmtMon(date)} next.`,
    action: async () => {
      await upsertSnapshot(snap);
      scheduleUpload();
      const idx = state.snaps.findIndex((s) => s.date === date);
      if (idx >= 0) state.snaps[idx] = snap;
      else {
        state.snaps.push(snap);
        state.snaps.sort((a, b) => a.date.localeCompare(b.date));
      }
      const snapCached = await setCachedSnapshots(state.snaps);
      if (!snapCached) showCacheWriteWarning();
      renderAll();
      // Show the saved month in the history right away.
      if (app._activeSection === 'log') showLogView('snapshots');
    },
    successMessage: `Snapshot for ${fmtMon(date)} saved.`,
  });
  // Its errors sit in the snapshot card, which the + button can be pressed away from.
  if (!saved) showLogView('snapshots');
  return cancelled ? ('cancelled' as const) : saved;
}

/** Orchestrates the Monthly update flow: saves the snapshot under the sync lock. CSV import stays separate. */
async function saveMonthlyUpdate(editDate?: string, month?: string, switching = false) {
  const opening = editDate ?? month ?? lastLoggableMonth();
  // Switching months stays in the open editor, which already passed the gate; saving checks again.
  if (!switching && !(await ensureWriteAccess('snap-msg', `Opening ${fmtMon(opening)} next.`)))
    return showLogView('snapshots');

  const accounts = getAccounts();
  if (!editDate && !month) {
    const saved = state.snaps.map((s) => s.date.slice(0, 7));
    const last = lastLoggableMonth();
    if (saved.includes(last)) {
      month = monthRange(saved[0]!, last)
        .reverse()
        .find((m) => !saved.includes(m));
      if (!month) editDate = state.snaps.find((s) => s.date.startsWith(last))?.date;
    }
  }
  const existing = editDate ? state.snaps.find((s) => s.date === editDate) : undefined;
  const target = month ?? lastLoggableMonth();

  await snapshotDialog({
    mode: existing ? 'edit' : 'add',
    existing,
    prefill: existing ? undefined : prefillSnapForm(target),
    accounts,
    holdings: state.pd?.etfs || {},
    configHoldings: getHoldings(),
    existingMonths: state.snaps.map((s) => s.date),
    previousFor: (date) => snapshotBefore(date.slice(0, 7)),
    firstMonths: firstSavedMonths(),
    onSwitchMonth: (next) => void switchMonth(next),
    copiedFromMonth: existing ? undefined : snapshotBefore(target)?.date,
    onFxPrefetchMonth: (yearMonth) => prefetchSnapshotFxMonth(accounts, yearMonth),
    importAccounts: getAccounts,
    importMapping: (type) =>
      getSnapshotMapping(getSettings()[SNAPSHOT_MAPPINGS_KEY], type, getAccounts()),
    onSaveImportMapping: async (type, mapping) => {
      if (!(await ensureWriteAccess('snap-msg', 'Saving the import mapping next.')))
        throw new Error(
          'Resolve any pending sync conflict, sign in, and wait for the current sync/save before saving the mapping.',
        );
      await runSynchronizedWrite({ action: () => saveSnapshotMapping(type, mapping) });
    },
    onSave: saveSnapshot,
  });
}

async function switchMonth(month: string) {
  const saved = state.snaps.find((s) => s.date.startsWith(month))?.date;
  await saveMonthlyUpdate(saved, saved ? undefined : month, true);
}

function prefetchSnapshotFxMonth(
  accounts: ReturnType<typeof getAccounts>,
  yearMonth: string,
): Promise<FxPrefetchResult> {
  return prefetchMonthEndRates(getNonBaseCurrencies(accounts), APP_CURRENCY, yearMonth);
}

export function editSnap(date: string) {
  const s = state.snaps.find((snap) => snap.date === date);
  if (!s) return;

  showSection('log', document.querySelector('.nav button[data-section="log"]'));
  showLogView('snapshots');
  showStripYear(date);
  void saveMonthlyUpdate(date);
}

export function addSnapForMonth(month: string) {
  void saveMonthlyUpdate(undefined, month);
}

export async function delSnap(date: string, btn?: HTMLButtonElement) {
  if (!(await ensureWriteAccess('snap-msg', `Deleting ${fmtMon(date)} next.`))) return;
  const ok = await confirmDialog({
    title: `Delete snapshot for ${fmtMon(date)}?`,
    body: 'This cannot be undone.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  await performWriteAction({
    msgId: 'snap-msg',
    button: btn,
    busyText: 'Removing...',
    keepDisabledOnSuccess: true,
    errorPrefix: 'Delete failed: ',
    action: async () => {
      const previous = state.snaps;
      state.snaps = state.snaps.filter((s) => s.date !== date);
      try {
        await saveSnapshots(state.snaps);
        scheduleUpload();
        const snapCachedDel = await setCachedSnapshots(state.snaps);
        if (!snapCachedDel) showCacheWriteWarning();
        renderAll();
      } catch (err) {
        state.snaps = previous;
        throw err;
      }
    },
    successMessage: `Snapshot for ${fmtMon(date)} deleted.`,
  });
}

export async function delSnapsBulk(dates: string[], btn?: HTMLButtonElement) {
  if (!(await ensureWriteAccess('snap-msg', 'Deleting your snapshots next.'))) return;
  const existingDates = new Set(state.snaps.map((s) => s.date));
  const selectedDates = [...new Set(dates)].sort().filter((date) => existingDates.has(date));
  if (!selectedDates.length) return;
  const summaryItems = selectedDates.slice(0, 3).map((date) => fmtMon(date));
  const summary =
    summaryItems.join(', ') +
    (selectedDates.length > 3 ? ` and ${selectedDates.length - 3} more` : '');
  const ok = await confirmDialog({
    title: `Delete ${plural(selectedDates.length, 'snapshot')}?`,
    body: `This cannot be undone. Selected months: ${summary}.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  await performWriteAction({
    msgId: 'snap-msg',
    button: btn,
    busyText: 'Removing...',
    keepDisabledOnSuccess: true,
    errorPrefix: 'Delete failed: ',
    action: async () => {
      const previous = state.snaps;
      const selected = new Set(selectedDates);
      state.snaps = state.snaps.filter((s) => !selected.has(s.date));
      try {
        await saveSnapshots(state.snaps);
        const snapCachedDel = await setCachedSnapshots(state.snaps);
        scheduleUpload();
        if (!snapCachedDel) showCacheWriteWarning();
        renderAll();
      } catch (err) {
        state.snaps = previous;
        throw err;
      }
    },
    successMessage: `${plural(selectedDates.length, 'snapshot')} deleted.`,
  });
}

export function computePdOrThrow(txs: Transaction[]): PortfolioData | null {
  if (!txs.length) return null;
  return computePD(txs, { method: getCostBasisMethod() });
}

export async function persistTransactionsState(nextPd: PortfolioData | null): Promise<void> {
  state.txs = await loadTransactions();
  state.pd = nextPd;
  const txCached = await setCachedTransactions(state.txs);
  const aggCached = nextPd ? await setCachedAggregates(nextPd) : true;
  const hashCached = nextPd
    ? await setInputsHash(
        computeInputsHash(state.txs, getCostBasisMethod(), holdingsSignature(getHoldings())),
      )
    : true;
  if (!txCached || !aggCached || !hashCached) showCacheWriteWarning();
}

/** Keeps the dialog, and what was typed, open while a write would be refused. */
const writeProblem = (ledger: Transaction[]): string | null =>
  isSyncBusy() ? 'A sync or save is in progress. Try again in a moment.' : ledgerProblem(ledger);

export async function addManualTransaction(): Promise<void> {
  if (!(await ensureWriteAccess('tx-msg', 'Adding a transaction next.'))) return;
  try {
    const suggestions = buildAppSecuritySuggestions(state.txs);
    const draft = await transactionDialog({
      suggestions,
      currencySuggestions: accountCurrencyList(
        getAccounts(),
        state.txs.map((t) => t.currency),
      ),
      check: (next) => writeProblem([...state.txs, next]),
    });
    if (!draft) return;
    const candidate = [...state.txs, draft].sort((a, b) => a.date.localeCompare(b.date));
    const nextPd = computePdOrThrow(candidate);
    await performWriteAction({
      msgId: 'tx-msg',
      action: async () => {
        await insertTransaction(draft);
        scheduleUpload();
        await persistTransactionsState(nextPd);
        renderAll();
      },
      successMessage: 'Transaction added.',
    });
  } catch (err) {
    showMsg('tx-msg', 'Error: ' + (err as Error).message, false);
  }
}

export async function editManualTransaction(rowId: bigint): Promise<void> {
  if (!(await ensureWriteAccess('tx-msg', 'Opening the transaction next.'))) return;
  const existing = state.txs.find((t) => t.rowId === rowId);
  if (!existing) {
    showMsg('tx-msg', 'Transaction not found.', false);
    return;
  }

  try {
    const suggestions = buildAppSecuritySuggestions(state.txs);
    const draft = await transactionDialog({
      existing,
      suggestions,
      check: (next) => writeProblem(state.txs.map((t) => (t.rowId === rowId ? next : t))),
      currencySuggestions: accountCurrencyList(
        getAccounts(),
        state.txs.map((t) => t.currency),
      ),
    });
    if (!draft) return;
    const candidate = state.txs.map((t) => (t.rowId === rowId ? { ...draft, rowId } : t));
    const nextPd = computePdOrThrow(candidate);
    await performWriteAction({
      msgId: 'tx-msg',
      action: async () => {
        await updateTransaction(rowId, draft);
        scheduleUpload();
        await persistTransactionsState(nextPd);
        renderAll();
      },
      successMessage: 'Transaction updated.',
    });
  } catch (err) {
    showMsg('tx-msg', 'Error: ' + (err as Error).message, false);
  }
}

export async function delManualTransaction(rowId: bigint, btn?: HTMLButtonElement): Promise<void> {
  if (!(await ensureWriteAccess('tx-msg', 'Deleting the transaction next.'))) return;
  const tx = state.txs.find((t) => t.rowId === rowId);
  if (!tx) {
    showMsg('tx-msg', 'Transaction not found.', false);
    return;
  }

  const ok = await confirmDialog({
    title: `Delete transaction on ${fmtDay(tx.date)}?`,
    body: `${tx.type} ${tx.isin || tx.name || ''}`.trim() || 'This cannot be undone.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  const candidate = state.txs.filter((t) => t.rowId !== rowId);
  const problem = ledgerProblem(candidate);
  if (problem) {
    notify(`Not deleted. ${problem}`, { variant: 'error' });
    return;
  }
  const nextPd = computePdOrThrow(candidate);
  await performWriteAction({
    msgId: 'tx-msg',
    button: btn,
    busyText: 'Deleting...',
    keepDisabledOnSuccess: true,
    errorPrefix: 'Delete failed: ',
    action: async () => {
      await deleteTransaction(rowId);
      scheduleUpload();
      await persistTransactionsState(nextPd);
      renderAll();
    },
    successMessage: 'Transaction deleted.',
  });
}

export async function delTransactionsBulk(
  rowIds: bigint[],
  btn?: HTMLButtonElement,
): Promise<void> {
  if (!(await ensureWriteAccess('tx-msg', 'Deleting your transactions next.'))) return;
  const selectedKeys = new Set(rowIds.map((id) => id.toString()));
  const selectedTxs = state.txs.filter((tx) => tx.rowId && selectedKeys.has(tx.rowId.toString()));
  const uniqueIds = [
    ...new Map(selectedTxs.map((tx) => [tx.rowId!.toString(), tx.rowId!])).values(),
  ];
  if (!uniqueIds.length) return;
  const summaryItems = selectedTxs
    .slice(0, 3)
    .map((tx) => `${tx.date} ${tx.type}`)
    .join(', ');
  const summary =
    summaryItems + (selectedTxs.length > 3 ? ` and ${selectedTxs.length - 3} more` : '');
  const deleteKeys = new Set(uniqueIds.map((id) => id.toString()));
  const candidate = state.txs.filter((tx) => !tx.rowId || !deleteKeys.has(tx.rowId.toString()));
  const problem = ledgerProblem(candidate);
  if (problem) {
    notify(`Nothing deleted. ${problem}`, { variant: 'error' });
    return;
  }
  const nextPd = computePdOrThrow(candidate);
  const ok = await confirmDialog({
    title: `Delete ${plural(uniqueIds.length, 'transaction')}?`,
    body: `This cannot be undone. Selected transactions: ${summary}.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  await performWriteAction({
    msgId: 'tx-msg',
    button: btn,
    busyText: 'Deleting...',
    keepDisabledOnSuccess: true,
    errorPrefix: 'Delete failed: ',
    action: async () => {
      await deleteTransactions(uniqueIds);
      await persistTransactionsState(nextPd);
      scheduleUpload();
      renderAll();
    },
    successMessage: `${plural(uniqueIds.length, 'transaction')} deleted.`,
  });
}

/** `state.snaps` is sorted, so the first hit per key is its earliest month. */
function firstSavedMonths(): Record<string, string> {
  const first: Record<string, string> = {};
  for (const snap of state.snaps)
    for (const [key, value] of Object.entries(snap))
      if (typeof value === 'number') first[key] ??= snap.date.slice(0, 7);
  return first;
}

/** The last snapshot before `month`: a gap is never filled from a later one. */
function snapshotBefore(month: string): Snapshot | undefined {
  return state.snaps.filter((s) => s.date.slice(0, 7) < month).at(-1);
}

function prefillSnapForm(month: string): Snapshot {
  const latest = snapshotBefore(month);
  const prefill: Snapshot = { date: month };
  if (!latest) return prefill;

  for (const a of getACCTS()) {
    const account = getAccounts().find((account) => (account.id || account.key) === a.key);
    if (account && isAccountClosedInMonth(account, prefill.date)) {
      prefill[a.key] = 0;
      continue;
    }
    if (
      account?.closedPeriods?.some(
        (period) =>
          period.closedFromMonth > String(latest.date).slice(0, 7) &&
          period.closedFromMonth <= prefill.date,
      )
    )
      continue;
    const value = latest[a.key];
    if (typeof value === 'number') prefill[a.key] = value;
  }

  for (const [key, val] of Object.entries(latest)) {
    const parsed = parsePositionKey(key);
    if (parsed && typeof val === 'number') {
      const account = getAccounts().find((a) => (a.id || a.key) === parsed.accountId);
      if (
        account &&
        !isAccountClosedInMonth(account, prefill.date) &&
        !(account.closedPeriods || []).some(
          (period) =>
            period.closedFromMonth > String(latest.date).slice(0, 7) &&
            period.closedFromMonth <= prefill.date,
        )
      )
        prefill[key] = val;
      continue;
    }
  }
  return prefill;
}
