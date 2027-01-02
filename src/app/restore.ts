import { t } from '../i18n';
import { renderSettings } from '../views/settings';
import { ss } from '../views/settings/state';
import { forgetDeviceData, forgetPlanningSettings } from '../views/networth';
import { ledgerProblem } from '../model/ledgerError';
import { registerBridge, type Applied, type RestoreRunner } from './bridge';
import { isSignedIn } from '../auth/google';
import {
  loadSnapshots,
  loadTransactions,
  saveImportMeta,
  loadImportMeta,
  restoreAllData,
  logConfigChanges,
  getDriveVersion,
  setDriveVersion,
  loadAllFxRates,
  restoreAllFxRates,
} from '../db';
import {
  scheduleUpload,
  cancelPendingUpload,
  getPendingSyncConflict,
  overwriteCloudWithLocal,
  markLocalChange,
  isDriveNewer,
  deleteAllData as deleteEverywhere,
  onDataMerged,
  onDataReset,
  setMergeGate,
  getSyncStatus,
  getSyncError,
} from '../sync/engine';
import { destroyDb } from '../db/connection';
import { confirmDialog } from '../ui/confirmDialog';
import { SCHEMA_VERSION } from '../db/schema';
import {
  keepPoint,
  readPoint,
  clearPointQueue,
  deleteAllPoints,
  pointName,
  type RestorePoint,
} from '../sync/restorePoints';
import {
  loadConfig,
  getCostBasisMethod,
  getHoldings,
  getAccounts,
  getSettings,
  setSetting,
  clearPendingRetiredIds,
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
import { closeAllModals } from '../ui/modalShell';
import { closeCsvImportPreview } from '../ui/csvImportPanel';
import { type SyncStatus } from '../ui/headerStatus';
import { app, SYNC_CHANGED } from './state';
import { isDevelopment } from '../env';
import {
  state,
  _conflictRecovery,
  setSyncing,
  allowSyncWrite,
  refreshConflictAccess,
  renderAll,
  showCacheWriteWarning,
  registerConfigListener,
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
          computeInputsHash(txs, getCostBasisMethod(), holdingsSignature(getHoldings())),
        )
      : Promise.resolve(true),
  ]);
  if (cached.some((saved) => saved === false)) {
    showCacheWriteWarning();
    if (opts.requireCache) throw new Error(t.misc.cacheNotSaved);
  }
}

export function openSyncConflictResolver(): Promise<void> {
  return _conflictRecovery.open();
}
registerBridge({
  openSyncConflictResolver,
  hasSyncConflict: () => !!getPendingSyncConflict(),
});

export async function restoreFromBackup(
  file: File,
  run: RestoreRunner = (apply) => apply(),
): Promise<'cancelled' | 'busy' | Applied> {
  if (!isSignedIn()) throw new Error(t.misc.connectFirst);
  // A conflict with newer data cannot be settled first, so replacing skips that gate.
  const replaceNewer = isDriveNewer();
  if (!replaceNewer && !allowSyncWrite()) return 'cancelled';
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error(t.misc.notJson);
  }
  const parsed = validateBackup(raw);
  if (!parsed) throw new Error(t.misc.notBackup);
  return compareAndApply(migrateBackup(parsed), { fileName: file.name }, run);
}
registerBridge({ restoreFromBackup });

async function restoreFromPoint(
  point: RestorePoint,
  run: RestoreRunner = (apply) => apply(),
  /** Runs once the point is read; false means the person has moved on. */
  opened: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<'cancelled' | 'busy' | Applied> {
  if (!isSignedIn()) throw new Error(t.misc.connectFirst);
  if (!allowSyncWrite()) return 'cancelled';
  if (point.schema > SCHEMA_VERSION) throw new Error(t.settings.points.newer);
  const backup = await readPoint(point);
  if (!(await opened())) return 'cancelled';
  // The point is not a file the person holds, so it says nothing about their last export.
  const { last_backup_at: _old, ...settings } = backup.data.settings;
  const current = getSettings()['last_backup_at'];
  backup.data.settings = current ? { ...settings, last_backup_at: current } : settings;
  return compareAndApply(backup, { fileName: pointName(point), point: true }, run);
}
registerBridge({ restoreFromPoint });

async function compareAndApply(
  backup: BackupFile,
  source: { fileName: string; point?: boolean },
  run: RestoreRunner,
): Promise<'cancelled' | 'busy' | Applied> {
  // Reject a ledger the app cannot compute before replacing anything.
  const problem = ledgerProblem(backup.data.transactions);
  if (problem) throw new Error(t.misc.cannotRestore(problem));

  const ok = await restoreDialog({
    ...source,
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
  const replaceNewer = isDriveNewer();
  const s = t.settings.newerDrive;
  const sure = replaceNewer
    ? await confirmDialog({
        title: s.sureTitle,
        body: s.sureBody,
        typeToConfirm: s.confirmWord,
        confirmLabel: s.sureConfirm,
        danger: true,
      })
    : allowSyncWrite();
  if (!sure) return 'cancelled';
  const applied = await run(async () => {
    await keepPoint('restore');
    return applyBackup(backup, replaceNewer, !source.point);
  });
  return applied ?? 'busy';
}

async function applyBackup(
  backup: BackupFile,
  replaceNewer: boolean,
  markExported: boolean,
): Promise<Applied> {
  setSyncing(true);
  // Never push stale data.
  cancelPendingUpload();
  try {
    const { accounts, holdings, settings, snapshots, transactions, importMeta, fxRates } =
      backup.data;

    await restoreAllData({ accounts, holdings, settings, snapshots, transactions });

    // restoreAllFxRates deletes first; [] would wipe the cache.
    if (fxRates && fxRates.length > 0) {
      await restoreAllFxRates(fxRates);
    }

    await loadConfig();
    forgetPlanningSettings();
    await logConfigChanges([{ area: 'Backup', text: ['restored'] }]);

    const rawCollapse = settings['ui_collapse_state'];
    if (rawCollapse) {
      try {
        const parsedCollapse = JSON.parse(rawCollapse);
        if (parsedCollapse && typeof parsedCollapse === 'object') {
          replaceCollapseState(parsedCollapse);
          await setCollapseState(parsedCollapse);
        }
      } catch {}
    }

    if (importMeta.last_import) await saveImportMeta(importMeta.last_import);
    // A device that never finished a sync lets Drive win, which would undo the restore.
    if (!(await getDriveVersion())) await setDriveVersion('restored');
    markLocalChange();
    const uploaded = await overwriteCloudWithLocal(replaceNewer);
    // A later upload would be refused again while Drive is still newer.
    if (!uploaded && !replaceNewer) scheduleUpload();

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
            computeInputsHash(transactions, getCostBasisMethod(), holdingsSignature(getHoldings())),
          )
        : Promise.resolve(),
    ]);
    if (markExported) {
      await setSetting('last_backup_at', new Date().toISOString(), { log: false });
    }
    // A device whose first sync was refused is not listening for edits yet.
    registerConfigListener();
    renderSettings();
    renderAll();
    if (uploaded) return 'done';
    return replaceNewer ? 'not-replaced' : 'not-uploaded';
  } finally {
    setSyncing(false);
    app._lastSyncAt = Date.now();
  }
}

// Drafts would write deleted rows back, and Discard is disabled mid-sync.
function dropDrafts(): void {
  closeCsvImportPreview();
  closeAllModals();
  document.getElementById('settings-content')?.replaceChildren();
  ss._accountSettingsPatch = {};
  ss._lifecycleDirty = false;
}

function forgetStoredCopies(): Promise<void> {
  forgetDeviceData();
  clearPendingRetiredIds();
  return clearCache();
}

/** For an account switch. The caller must reload afterwards. */
export async function removeDeviceData(): Promise<void> {
  dropDrafts();
  cancelPendingUpload();
  await forgetStoredCopies();
  await destroyDb();
}

onDataReset(async () => {
  dropDrafts();
  await clearPointQueue();
  await forgetStoredCopies();
});

setMergeGate(() => !document.querySelector('.dialog-overlay:not([hidden])'));

onDataMerged(async () => {
  await refreshStateFromLocalDb({ clearCaches: true });
  renderAll();
});

export async function deleteAllData(): Promise<boolean> {
  if (!allowSyncWrite()) return false;
  setSyncing(true);
  try {
    if (!(await deleteEverywhere())) return false;
    await deleteAllPoints();
    await refreshStateFromLocalDb({ clearCaches: true });
    renderSettings();
    renderAll();
    return true;
  } finally {
    setSyncing(false);
    app._lastSyncAt = Date.now();
  }
}
registerBridge({ deleteAllData });

export function setSyncStatus(status: SyncStatus, msg = '') {
  if (status === 'ok' && !msg) app._lastSyncOkAt = Date.now();
  app._syncStatus = status;
  app._syncStatusMsg = msg;
  refreshConflictAccess();
  document.dispatchEvent(new Event(SYNC_CHANGED));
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
