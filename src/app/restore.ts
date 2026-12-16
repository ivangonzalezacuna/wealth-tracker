import { renderSettings } from '../views/settings';
import { forgetPlanningSettings } from '../views/networth';
import { ledgerProblem } from '../model/ledgerError';
import { registerBridge } from './bridge';
import { isSignedIn } from '../auth/google';
import {
  loadSnapshots,
  loadTransactions,
  saveImportMeta,
  loadImportMeta,
  restoreAllData,
  logConfigChange,
  clearSyncMetadata,
  loadAllFxRates,
  restoreAllFxRates,
} from '../db';
import {
  scheduleUpload,
  cancelPendingUpload,
  getPendingSyncConflict,
  overwriteCloudWithLocal,
  markLocalChange,
  getSyncStatus,
  getSyncError,
} from '../sync/engine';
import {
  loadConfig,
  getCostBasisMethod,
  getHoldings,
  getAccounts,
  getSettings,
  setSetting,
} from '../store/config';
import {
  buildBackup,
  backupFilename,
  validateBackup,
  summarizeData,
  type BackupFile,
  migrateBackup,
} from '../backup/exportImport';
import { computePD } from '../portfolio';
import {
  clearCache,
  setCachedConfig,
  setCachedSnapshots,
  setCachedTransactions,
  setCachedAggregates,
  setCachedImportMeta,
  setInputsHash,
  computeInputsHash,
  holdingsSignature,
  setCollapseState,
} from '../cache/db';
import { replaceCollapseState } from '../ui/collapseState';
import { restoreCollapseFromSettings } from '../ui/collapseSync';
import { restoreDialog } from '../ui/restoreDialog';
import { type SyncStatus } from '../ui/headerStatus';
import { app } from './state';
import { isDevelopment } from '../env';
import {
  state,
  _conflictRecovery,
  setSyncing,
  allowSyncWrite,
  refreshConflictAccess,
  renderAll,
  showCacheWriteWarning,
} from '../main';

export async function exportBackup(): Promise<void> {
  const fxRates = await loadAllFxRates();
  const backup = buildBackup(
    {
      accounts: getAccounts(),
      holdings: getHoldings(),
      settings: getSettings(),
      snapshots: state.snaps,
      transactions: state.txs,
      importMeta: state.importMeta,
      fxRates,
    },
    isDevelopment(),
  );
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFilename(new Date(), isDevelopment());
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  await setSetting('last_backup_at', new Date().toISOString());
}
registerBridge({ exportBackup });

export async function refreshStateFromLocalDb(
  opts: { clearCaches?: boolean; requireCache?: boolean } = {},
): Promise<void> {
  if (opts.clearCaches) await clearCache();

  await loadConfig();
  forgetPlanningSettings();
  restoreCollapseFromSettings();
  const [snaps, txs, meta] = await Promise.all([
    loadSnapshots(),
    loadTransactions(),
    loadImportMeta(),
  ]);
  state.snaps = snaps;
  state.txs = txs;
  state.importMeta = meta;
  state.pd = txs.length ? computePD(txs, { method: getCostBasisMethod() }) : null;
  state.cacheLoaded = true;

  const cached = await Promise.all([
    setCachedConfig({
      accounts: getAccounts(),
      holdings: getHoldings(),
      settings: getSettings(),
    }),
    setCachedSnapshots(snaps),
    setCachedTransactions(txs),
    setCachedImportMeta(meta),
    state.pd ? setCachedAggregates(state.pd) : Promise.resolve(true),
    state.pd
      ? setInputsHash(
          computeInputsHash(
            txs.length,
            txs[txs.length - 1]?.date || '',
            getCostBasisMethod(),
            holdingsSignature(getHoldings()),
          ),
        )
      : Promise.resolve(true),
  ]);
  if (cached.some((saved) => saved === false)) {
    showCacheWriteWarning();
    if (opts.requireCache)
      throw new Error('Local cache could not be saved. Retry updating local data.');
  }
}

export function openSyncConflictResolver(): Promise<void> {
  return _conflictRecovery.open();
}
registerBridge({
  openSyncConflictResolver,
  hasSyncConflict: () => !!getPendingSyncConflict(),
});

type RestoreRunner = (apply: () => Promise<true>) => Promise<true | undefined>;

/** Reads and confirms the file first; `run` then wraps the write in the caller's busy lock. */
export async function restoreFromBackup(
  file: File,
  run: RestoreRunner = (apply) => apply(),
): Promise<'cancelled' | 'busy' | 'done'> {
  if (!isSignedIn())
    throw new Error('Connect to Google first: select the sync status at the top of the page.');
  if (!allowSyncWrite()) return 'cancelled';
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const parsed = validateBackup(raw);
  if (!parsed) throw new Error('That file is not a recognized Wealth Tracker backup.');
  const backup = migrateBackup(parsed);
  // A ledger the app cannot compute must be rejected before anything is replaced.
  const problem = ledgerProblem(backup.data.transactions);
  if (problem) throw new Error(`This backup cannot be restored. ${problem}`);

  const ok = await restoreDialog({
    fileName: file.name,
    exportedAt: new Date(backup.exportedAt),
    device: summarizeData({
      accounts: getAccounts(),
      holdings: getHoldings(),
      settings: getSettings(),
      snapshots: state.snaps,
      transactions: state.txs,
    }),
    file: summarizeData(backup.data),
    developmentFile: backup.build === 'development' && !isDevelopment(),
    onExport: exportBackup,
  });
  if (!ok) return 'cancelled';
  if (!allowSyncWrite()) return 'cancelled';
  const applied = await run(() => applyBackup(backup));
  return applied ? 'done' : 'busy';
}
registerBridge({ restoreFromBackup });

async function applyBackup(backup: BackupFile): Promise<true> {
  setSyncing(true);
  // Cancel any in-flight pre-restore upload so stale data is never pushed.
  cancelPendingUpload();
  try {
    const { accounts, holdings, settings, snapshots, transactions, importMeta, fxRates } =
      backup.data;

    // Replace core financial data atomically; auxiliary metadata is restored below.
    await restoreAllData({ accounts, holdings, settings, snapshots, transactions });

    // Restore FX rate cache (non-critical; failures are tolerated).
    // Only call when there are rates to restore, restoreAllFxRates always
    // runs DELETE FROM fx_rates first, so passing [] would wipe the cache.
    if (fxRates && fxRates.length > 0) {
      await restoreAllFxRates(fxRates);
    }

    // Reload in-memory config store from the freshly written SQLite tables.
    await loadConfig();
    forgetPlanningSettings();
    await logConfigChange('Restore', 'restored from backup');

    // Reapply collapse/expand UI state from the backup
    const rawCollapse = settings['ui_collapse_state'];
    if (rawCollapse) {
      try {
        const parsedCollapse = JSON.parse(rawCollapse);
        if (parsedCollapse && typeof parsedCollapse === 'object') {
          replaceCollapseState(parsedCollapse);
          await setCollapseState(parsedCollapse);
        }
      } catch {
        /* malformed; leave current collapse state as-is */
      }
    }

    if (importMeta.last_import) await saveImportMeta(importMeta.last_import);
    // The restored data replaces Drive by design, so overwrite it explicitly.
    await clearSyncMetadata();
    markLocalChange();
    if (!(await overwriteCloudWithLocal())) scheduleUpload();

    // The same order a reload would give, whatever order the file has.
    state.snaps = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
    state.txs = await loadTransactions();
    state.importMeta = importMeta;
    state.pd = transactions.length
      ? computePD(transactions, { method: getCostBasisMethod() })
      : null;

    await Promise.all([
      setCachedConfig({
        accounts: getAccounts(),
        holdings: getHoldings(),
        settings: getSettings(),
      }),
      setCachedSnapshots(snapshots),
      setCachedTransactions(transactions),
      setCachedImportMeta(importMeta),
      state.pd ? setCachedAggregates(state.pd) : Promise.resolve(),
      state.pd
        ? setInputsHash(
            computeInputsHash(
              transactions.length,
              transactions[transactions.length - 1]?.date || '',
              getCostBasisMethod(),
              holdingsSignature(getHoldings()),
            ),
          )
        : Promise.resolve(),
    ]);
    await setSetting('last_backup_at', new Date().toISOString());
    // Unsaved Settings edits belong to the replaced data: rebuild the cards without them.
    renderSettings();
    renderAll();
    return true;
  } finally {
    setSyncing(false);
    app._lastSyncAt = Date.now();
  }
}

export function setSyncStatus(status: SyncStatus, msg = '') {
  // "ok" with a message (e.g. "Back online") is a state change, not a completed sync.
  if (status === 'ok' && !msg) app._lastSyncOkAt = Date.now();
  app._syncStatus = status;
  app._syncStatusMsg = msg;
  refreshConflictAccess();
}

export function settleSyncStatus(): void {
  const status = getSyncStatus();
  if (getPendingSyncConflict()) {
    setSyncStatus(status === 'error' ? 'error' : 'conflict', getSyncError());
  } else if (status === 'pending') {
    setSyncStatus('pending');
  } else if (status === 'error') {
    setSyncStatus('error', getSyncError());
  } else {
    setSyncStatus('ok');
  }
}
