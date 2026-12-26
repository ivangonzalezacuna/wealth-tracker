import { t } from '../i18n';
import { txTypeCode } from '../views/log';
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
import { fmtMon, showMsg, currentMonth, fmtDay } from '../utils';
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
import { combineDraft } from './combineDraft';
import { validateFinancialData } from '../db/accountData';
import {
  rowsToSnapshot,
  rowsToTransaction,
  snapshotRows,
  transactionFields,
  transactionRows,
} from '../sync/entryRows';
import {
  state,
  ensureCanDraft,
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
    showMsg('snap-msg', t.snapshot.selectMonth, false);
    return false;
  }
  if (date > currentMonth()) {
    showMsg('snap-msg', t.snapshot.futureMonth, false);
    return false;
  }

  const btn = document.getElementById('btn-add-snap') as HTMLButtonElement;
  let cancelled = false;
  const saved = await performWriteAction({
    onCancel: () => (cancelled = true),
    msgId: 'snap-msg',
    button: btn,
    busyText: t.snapshot.saving,
    next: t.snapshot.savingNext(fmtMon(date)),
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
      if (app._activeSection === 'log') showLogView('snapshots');
    },
    successMessage: t.snapshot.saved(fmtMon(date)),
  });
  if (!saved) showLogView('snapshots');
  return cancelled ? ('cancelled' as const) : saved;
}

async function saveMonthlyUpdate(editDate?: string, month?: string, switching = false) {
  if (!switching && !(await ensureCanDraft('snap-msg'))) return showLogView('snapshots');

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
  const opened = new Map(state.snaps.map((s) => [s.date, { ...s }]));
  const openedAccounts = accounts.map((a) => a.id || a.key || '');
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
      if (!(await ensureWriteAccess('snap-msg', t.snapshot.mappingNext)))
        throw new Error(t.snapshot.mappingBlocked);
      await runSynchronizedWrite({ action: () => saveSnapshotMapping(type, mapping) });
    },
    onSave: (typed) => saveDraft(typed, opened.get(typed.date), openedAccounts),
  });
}

/** `opened` is the month as it was when the dialog opened. */
async function saveDraft(
  typed: Snapshot,
  opened: Snapshot | undefined,
  openedAccounts: string[],
): Promise<boolean | 'cancelled'> {
  const { date } = typed;
  let cancelled = false;
  const next = t.snapshot.savingNext(fmtMon(date));
  if (!(await ensureWriteAccess('snap-msg', next, () => (cancelled = true))))
    return cancelled ? 'cancelled' : false;

  // Accounts can change elsewhere even when this month did not.
  const saveIfItFits = (snapshot: Snapshot) => {
    if (fitsTogether(snapshot, openedAccounts)) return saveSnapshot(snapshot);
    notify(t.compare.draftInvalid, { variant: 'error' });
    return false;
  };
  const current = () => state.snaps.find((s) => s.date === date);
  if (anyOrder(current()) === anyOrder(opened)) return saveIfItFits(typed);

  const rows = await combineDraft(snapshotRows(date, opened), snapshotRows(date, typed), () =>
    snapshotRows(date, current()),
  );
  if (!rows) return false;
  const combined = rowsToSnapshot(date, rows);
  if (!combined) {
    notify(t.compare.deletedElsewhere, { variant: 'error' });
    return true;
  }
  return saveIfItFits(combined);
}

function fitsTogether(snapshot: Snapshot, openedAccounts: string[]): boolean {
  const accounts = getAccounts();
  const kept = new Set(accounts.map((a) => a.id || a.key || ''));
  const gone = new Set(openedAccounts.filter((id) => !kept.has(id)));
  const usesGone = Object.entries(snapshot).some(
    ([key, value]) => value && gone.has(parsePositionKey(key)?.accountId ?? key),
  );
  if (usesGone) return false;
  try {
    const others = state.snaps.filter((s) => s.date !== snapshot.date);
    validateFinancialData({ accounts, settings: getSettings(), snapshots: [...others, snapshot] });
    return true;
  } catch {
    return false;
  }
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

function watchSnapshots(dates: string[]): () => boolean {
  const read = () =>
    JSON.stringify(dates.map((date) => anyOrder(state.snaps.find((s) => s.date === date))));
  const before = read();
  return () => read() === before;
}

function refuseDelete(): void {
  notify(t.compare.changedBeforeDelete, { variant: 'error' });
}

export async function delSnap(date: string, btn?: HTMLButtonElement) {
  if (!(await ensureCanDraft('snap-msg'))) return;
  const unchanged = watchSnapshots([date]);
  const ok = await confirmDialog({
    title: t.snapshot.deleteTitle(fmtMon(date)),
    body: t.snapshot.cannotUndo,
    confirmLabel: t.common.delete,
    danger: true,
  });
  if (!ok) return;
  if (!(await ensureWriteAccess('snap-msg', t.snapshot.deletingNext(fmtMon(date))))) return;
  if (!unchanged()) return refuseDelete();
  await performWriteAction({
    msgId: 'snap-msg',
    button: btn,
    busyText: t.snapshot.removing,
    keepDisabledOnSuccess: true,
    errorPrefix: t.snapshot.deleteFailed,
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
    successMessage: t.snapshot.deleted(fmtMon(date)),
  });
}

export async function delSnapsBulk(dates: string[], btn?: HTMLButtonElement) {
  if (!(await ensureCanDraft('snap-msg'))) return;
  const existingDates = new Set(state.snaps.map((s) => s.date));
  const selectedDates = [...new Set(dates)].sort().filter((date) => existingDates.has(date));
  if (!selectedDates.length) return;
  const unchanged = watchSnapshots(selectedDates);
  const summaryItems = selectedDates.slice(0, 3).map((date) => fmtMon(date));
  const summary = t.snapshot.listWithMore(summaryItems.join(', '), selectedDates.length - 3);
  const ok = await confirmDialog({
    title: t.snapshot.deleteManyTitle(selectedDates.length),
    body: t.snapshot.deleteManyBody(summary),
    confirmLabel: t.common.delete,
    danger: true,
  });
  if (!ok) return;
  if (!(await ensureWriteAccess('snap-msg', t.snapshot.deletingManyNext))) return;
  if (!unchanged()) return refuseDelete();
  await performWriteAction({
    msgId: 'snap-msg',
    button: btn,
    busyText: t.snapshot.removing,
    keepDisabledOnSuccess: true,
    errorPrefix: t.snapshot.deleteFailed,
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
    successMessage: t.snapshot.deletedMany(selectedDates.length),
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

const writeProblem = (ledger: Transaction[]): string | null =>
  isSyncBusy() ? t.shell.write.busy : ledgerProblem(ledger);

const txContent = (tx: Transaction | undefined) => tx && JSON.stringify(transactionFields(tx));

/** Row ids can change when newer data arrives; the transaction's own id does not. */
function txFinder(known: Transaction): () => Transaction | undefined {
  const content = txContent(known);
  return () => state.txs.find((tx) => (known.id ? tx.id === known.id : txContent(tx) === content));
}

export async function addManualTransaction(): Promise<void> {
  if (!(await ensureCanDraft('tx-msg'))) return;
  const commit = async (draft: Transaction): Promise<boolean | string> => {
    if (!(await ensureWriteAccess('tx-msg', t.txActions.addingNext))) return false;
    const candidate = [...state.txs, draft].sort((a, b) => a.date.localeCompare(b.date));
    const problem = writeProblem(candidate);
    if (problem) return problem;
    const nextPd = computePdOrThrow(candidate);
    return performWriteAction({
      msgId: 'tx-msg',
      action: async () => {
        await insertTransaction(draft);
        scheduleUpload();
        await persistTransactionsState(nextPd);
        renderAll();
      },
      successMessage: t.txActions.added,
    });
  };
  try {
    await transactionDialog({
      suggestions: buildAppSecuritySuggestions(state.txs),
      currencySuggestions: accountCurrencyList(
        getAccounts(),
        state.txs.map((t) => t.currency),
      ),
      check: (next) => writeProblem([...state.txs, next]),
      commit: reportingErrors(commit),
    });
  } catch (err) {
    showMsg('tx-msg', t.common.errorWith((err as Error).message), false);
  }
}

function reportingErrors(commit: (draft: Transaction) => Promise<boolean | string>) {
  return async (draft: Transaction) => {
    try {
      return await commit(draft);
    } catch (err) {
      showMsg('tx-msg', t.common.errorWith((err as Error).message), false);
      return false;
    }
  };
}

const anyOrder = (snap: Snapshot | undefined) => JSON.stringify(Object.entries(snap ?? {}).sort());

export async function editManualTransaction(rowId: bigint): Promise<void> {
  if (!(await ensureCanDraft('tx-msg'))) return;
  const found = state.txs.find((t) => t.rowId === rowId);
  if (!found) {
    showMsg('tx-msg', t.txActions.notFound, false);
    return;
  }

  const existing = { ...found };
  const find = txFinder(existing);
  const replaced = (next: Transaction) => {
    const current = find();
    return current
      ? state.txs.map((tx) => (tx === current ? { ...next, rowId: current.rowId } : tx))
      : [...state.txs, next];
  };
  const commit = async (draft: Transaction): Promise<boolean | string> => {
    if (!(await ensureWriteAccess('tx-msg', t.txActions.updatingNext))) return false;
    let next = draft;
    if (txContent(find()) !== txContent(existing)) {
      // The form shows 1 for a rate that was never stored; that is not an edit.
      const typed =
        !existing.fxRate && draft.fxRate === 1 ? { ...draft, fxRate: existing.fxRate } : draft;
      const key = existing.id;
      const rows = await combineDraft(
        transactionRows(key, existing),
        transactionRows(key, typed),
        () => transactionRows(key, find()),
      );
      if (!rows) return false;
      const combined = rowsToTransaction(key, rows);
      if (!combined) {
        notify(t.compare.deletedElsewhere, { variant: 'error' });
        return true;
      }
      next = combined;
    }
    const current = find();
    const candidate = replaced(next);
    const problem = writeProblem(candidate);
    if (problem) return problem;
    const nextPd = computePdOrThrow(candidate);
    return performWriteAction({
      msgId: 'tx-msg',
      action: async () => {
        if (current?.rowId != null) await updateTransaction(current.rowId, next);
        else await insertTransaction(next);
        scheduleUpload();
        await persistTransactionsState(nextPd);
        renderAll();
      },
      successMessage: t.txActions.updated,
    });
  };
  try {
    await transactionDialog({
      existing,
      suggestions: buildAppSecuritySuggestions(state.txs),
      check: (next) => writeProblem(replaced(next)),
      currencySuggestions: accountCurrencyList(
        getAccounts(),
        state.txs.map((t) => t.currency),
      ),
      commit: reportingErrors(commit),
    });
  } catch (err) {
    showMsg('tx-msg', t.common.errorWith((err as Error).message), false);
  }
}

export async function delManualTransaction(rowId: bigint, btn?: HTMLButtonElement): Promise<void> {
  if (!(await ensureCanDraft('tx-msg'))) return;
  const tx = state.txs.find((t) => t.rowId === rowId);
  if (!tx) {
    showMsg('tx-msg', t.txActions.notFound, false);
    return;
  }

  const find = txFinder(tx);
  const content = txContent(tx);
  const ok = await confirmDialog({
    title: t.txActions.deleteTitle(fmtDay(tx.date)),
    body: `${txTypeCode(tx.type)} ${tx.isin || tx.name || ''}`.trim() || t.snapshot.cannotUndo,
    confirmLabel: t.common.delete,
    danger: true,
  });
  if (!ok) return;
  if (!(await ensureWriteAccess('tx-msg', t.txActions.deletingNext))) return;
  const current = find();
  if (current?.rowId == null || txContent(current) !== content) return refuseDelete();
  const currentId = current.rowId;
  const candidate = state.txs.filter((t) => t !== current);
  const problem = ledgerProblem(candidate);
  if (problem) {
    notify(t.txActions.notDeleted(problem), { variant: 'error' });
    return;
  }
  const nextPd = computePdOrThrow(candidate);
  await performWriteAction({
    msgId: 'tx-msg',
    button: btn,
    busyText: t.txActions.deleting,
    keepDisabledOnSuccess: true,
    errorPrefix: t.snapshot.deleteFailed,
    action: async () => {
      await deleteTransaction(currentId);
      scheduleUpload();
      await persistTransactionsState(nextPd);
      renderAll();
    },
    successMessage: t.txActions.deleted,
  });
}

export async function delTransactionsBulk(
  rowIds: bigint[],
  btn?: HTMLButtonElement,
): Promise<void> {
  if (!(await ensureCanDraft('tx-msg'))) return;
  const selectedKeys = new Set(rowIds.map((id) => id.toString()));
  const selectedTxs = state.txs.filter((tx) => tx.rowId && selectedKeys.has(tx.rowId.toString()));
  const uniqueIds = [
    ...new Map(selectedTxs.map((tx) => [tx.rowId!.toString(), tx.rowId!])).values(),
  ];
  if (!uniqueIds.length) return;
  const summaryItems = selectedTxs
    .slice(0, 3)
    .map((tx) => `${tx.date} ${txTypeCode(tx.type)}`)
    .join(', ');
  const summary = t.snapshot.listWithMore(summaryItems, selectedTxs.length - 3);
  const watched = selectedTxs.map((tx) => ({ find: txFinder(tx), content: txContent(tx) }));
  const ok = await confirmDialog({
    title: t.txActions.deleteManyTitle(uniqueIds.length),
    body: t.txActions.deleteManyBody(summary),
    confirmLabel: t.common.delete,
    danger: true,
  });
  if (!ok) return;
  if (!(await ensureWriteAccess('tx-msg', t.txActions.deletingManyNext))) return;
  const current = watched.map(({ find, content }) => {
    const tx = find();
    return txContent(tx) === content ? tx : undefined;
  });
  if (current.some((tx) => tx?.rowId == null)) return refuseDelete();
  const currentIds = current.map((tx) => tx!.rowId!);
  const deleted = new Set(current);
  const candidate = state.txs.filter((tx) => !deleted.has(tx));
  const problem = ledgerProblem(candidate);
  if (problem) {
    notify(t.txActions.nothingDeleted(problem), { variant: 'error' });
    return;
  }
  const nextPd = computePdOrThrow(candidate);
  await performWriteAction({
    msgId: 'tx-msg',
    button: btn,
    busyText: t.txActions.deleting,
    keepDisabledOnSuccess: true,
    errorPrefix: t.snapshot.deleteFailed,
    action: async () => {
      await deleteTransactions(currentIds);
      await persistTransactionsState(nextPd);
      scheduleUpload();
      renderAll();
    },
    successMessage: t.txActions.deletedMany(uniqueIds.length),
  });
}

function firstSavedMonths(): Record<string, string> {
  const first: Record<string, string> = {};
  for (const snap of state.snaps)
    for (const [key, value] of Object.entries(snap))
      if (typeof value === 'number') first[key] ??= snap.date.slice(0, 7);
  return first;
}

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
