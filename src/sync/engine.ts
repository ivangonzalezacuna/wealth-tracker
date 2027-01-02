import { t } from '../i18n';

import {
  exportDb,
  importDb,
  summarizeDb,
  buildEmptyDb,
  unseenResetId,
  assertNotNewer,
  NewerDataError,
  loadSyncedCopy,
  saveSyncedCopy,
  RESET_KEY,
  type DbSummary,
} from '../db/connection';
import { NeedsAuthError } from '../auth/errors';
import {
  setMeta,
  setLastSyncTimestamp,
  getLastSyncTimestamp,
  setDriveVersion,
  getDriveVersion,
  getLastLocalChangeTimestamp,
  setLastLocalChangeTimestamp,
  hasUnsyncedFlag,
  setUnsyncedFlag,
  getDeviceOnlyKeys,
  clearDeviceOnlyKeys,
} from '../db/repositories/meta';
import { downloadDbFile, uploadDbFile, findDbFile, getCloudModifiedTime } from './drive';
import { isBusy } from './lock';
import { recordSyncError, type SyncStep } from './lastError';
import { dropQueuedMonths, keepMonth, keepPoint, noteUpload } from './restorePoints';
import { diffCopies, mergeCopies, type MergeResult, type Side } from './merge';

let _uploadTimer: ReturnType<typeof setTimeout> | null = null;
let _syncing = false;
let _onSyncStatusChange: ((status: SyncStatus, detail?: string) => void) | null = null;
let _pendingConflict: SyncConflict | null = null;
let _onPendingChange: ((pending: boolean) => void) | null = null;
let _status: SyncStatus = 'idle';
let _error = '';
let _localChangeWrite: Promise<void> = Promise.resolve();
let _changeGeneration = 0;
let _uploadRequested = false;
let _onDataReset: (() => Promise<void>) | null = null;
let _hasCopy = false;
let _mayMerge = () => true;
let _deferred = false;
let _summarized = '';
let _driveNewer = false;
let _onMerged: (() => Promise<void>) | null = null;

const UPLOAD_DEBOUNCE_MS = 5_000;

export type SyncStatus =
  | 'idle'
  | 'pending'
  | 'syncing'
  | 'uploading'
  | 'downloading'
  | 'conflict'
  | 'error'
  | 'done';

interface SyncConflict {
  source: 'pull' | 'push';
  cloudModifiedTime: string;
  lastSyncedAt: string | null;
  lastLocalChangeAt: string | null;
  /** Both copies can be compared value by value. */
  reviewable?: boolean;
}

export class SyncConflictError extends Error {
  readonly conflict: SyncConflict;

  constructor(conflict: SyncConflict) {
    super(t.misc.driveConflict);
    this.name = 'SyncConflictError';
    this.conflict = conflict;
  }
}

export function onSyncStatus(fn: (status: SyncStatus, detail?: string) => void): void {
  _onSyncStatusChange = fn;
}

export function onDataReset(fn: () => Promise<void>): void {
  _onDataReset = fn;
}

export function setMergeGate(mayMerge: () => boolean): void {
  _mayMerge = mayMerge;
}

export function onDataMerged(fn: () => Promise<void>): void {
  _onMerged = fn;
}

export function isDriveNewer(): boolean {
  return _driveNewer;
}

async function assertReadable(data: Uint8Array): Promise<void> {
  try {
    await assertNotNewer(data);
    _driveNewer = false;
  } catch (err) {
    if (err instanceof NewerDataError) _driveNewer = true;
    throw err;
  }
}

export function getPendingSyncConflict(): SyncConflict | null {
  return _pendingConflict;
}

export function hasPendingChanges(): boolean {
  return _uploadRequested;
}

/** An upload that a reload would drop. */
export function isUploadQueued(): boolean {
  return _uploadTimer !== null;
}

export function onPendingChange(fn: (pending: boolean) => void): void {
  _onPendingChange = fn;
}

function setPending(pending: boolean): void {
  if (_uploadRequested === pending) return;
  _uploadRequested = pending;
  _onPendingChange?.(pending);
}

/** The flag holds when this clock is behind Drive's and the timestamps mislead. */
async function hasStoredChanges(
  changedAt: string | null,
  syncedAt: string | null,
): Promise<boolean> {
  return (await hasUnsyncedFlag()) || hasUnsyncedLocalChanges(changedAt, syncedAt);
}

const readStoredChanges = async () =>
  hasStoredChanges(await getLastLocalChangeTimestamp(), await getLastSyncTimestamp());

export async function loadPendingState(): Promise<boolean> {
  _hasCopy = !!(await loadSyncedCopy().catch(() => null));
  setPending(await readStoredChanges());
  return _uploadRequested;
}

export function getSyncStatus(): SyncStatus {
  return _status;
}

export function getSyncError(): string {
  return _error;
}

function setStatus(s: SyncStatus, detail?: string): void {
  _status = s;
  _error = s === 'error' ? (detail ?? _error) : '';
  if (s === 'error') _onSyncStatusChange?.(s, _error);
  else _onSyncStatusChange?.(s);
}

function reportError(context: string, err: unknown, step: SyncStep): void {
  console.error(context, err);
  recordSyncError(err, step);
  _error = err instanceof Error ? err.message : String(err);
  setStatus('error');
}

function clearPendingConflict(): void {
  _pendingConflict = null;
}

function raiseConflict(conflict: SyncConflict): never {
  _pendingConflict = conflict;
  cancelPendingUpload();
  setStatus('conflict');
  throw new SyncConflictError(conflict);
}

export async function hasPendingLocalChanges(): Promise<boolean> {
  await _localChangeWrite;
  return _uploadRequested || (await readStoredChanges());
}

function hasUnsyncedLocalChanges(
  lastLocalChangeAt: string | null,
  lastSyncedAt: string | null,
): boolean {
  return (
    !!lastLocalChangeAt && (!lastSyncedAt || new Date(lastLocalChangeAt) > new Date(lastSyncedAt))
  );
}

async function finalizeSuccessfulSync(
  modifiedTime: string,
  syncStartedAt: string,
  generation: number,
  opts: { discardLocalChanges?: boolean; onDrive?: Uint8Array } = {},
): Promise<void> {
  await _localChangeWrite;
  if (opts.onDrive) await keepSyncedCopy(opts.onDrive, modifiedTime);
  await setLastSyncTimestamp(modifiedTime);
  await setDriveVersion(modifiedTime);
  const latestLocalChangeAt = await getLastLocalChangeTimestamp();
  const unchanged =
    generation === _changeGeneration &&
    (opts.discardLocalChanges ||
      !latestLocalChangeAt ||
      new Date(latestLocalChangeAt) <= new Date(syncStartedAt));
  if (unchanged) {
    await setLastLocalChangeTimestamp(modifiedTime);
  }
  const settled = unchanged && generation === _changeGeneration;
  if (settled) {
    await setUnsyncedFlag(false);
    await clearDeviceOnlyKeys();
  }
  setPending(!settled);
  clearPendingConflict();
  _driveNewer = false;
  setStatus(settled ? 'done' : 'pending');
}

/** Without the copy the next collision only offers whole copies, so a failure is not fatal. */
async function keepSyncedCopy(data: Uint8Array, version: string): Promise<void> {
  try {
    await saveSyncedCopy(data, version);
    _hasCopy = true;
  } catch (err) {
    console.warn('[sync] synced copy not saved:', err);
  }
}

export function hasSyncedCopy(): boolean {
  return _hasCopy;
}

/** A device that was already in step before copies were kept gets one here. */
async function keepCopyIfInStep(version: string): Promise<void> {
  const data = exportDb();
  // Settings kept only on this device are not on Drive, so they must not enter the copy.
  if (!data || (await hasPendingLocalChanges()) || (await getDeviceOnlyKeys()).length) return;
  if ((await loadSyncedCopy().catch(() => null))?.version !== version) {
    await keepSyncedCopy(data, version);
  }
}

/** A version already synced or summarised was readable; any other is checked. */
async function assertMayReplace(cloudTime: string): Promise<void> {
  if (cloudTime === _summarized || cloudTime === (await getDriveVersion())) return;
  const cloud = await downloadDbFile();
  if (cloud) await assertReadable(cloud.data);
}

interface Attempt extends MergeResult {
  generation: number;
  cloud: { data: Uint8Array; modifiedTime: string };
}

/** Null when the copies can only be taken whole. `loud` lets a failure reach the person. */
async function attemptMerge(choices?: Record<string, Side>, loud = false): Promise<Attempt | null> {
  try {
    const synced = await loadSyncedCopy();
    if (!synced || synced.version !== (await getDriveVersion())) return null;
    const cloud = await downloadDbFile();
    if (!cloud) return null;
    await assertReadable(cloud.data);
    if (await unseenResetId(cloud.data)) return null;
    await _localChangeWrite;
    const generation = _changeGeneration;
    const local = exportDb();
    if (!local) return null;
    let merged = await mergeCopies(synced.data, local, cloud.data);
    if (choices) {
      const { conflicts } = merged;
      merged = { ...(await mergeCopies(synced.data, local, cloud.data, choices)), conflicts };
    }
    return { ...merged, generation, cloud };
  } catch (err) {
    if (loud || err instanceof NeedsAuthError || err instanceof NewerDataError) throw err;
    console.warn('[sync] merge not possible:', err);
    return null;
  }
}

/** False when either copy changed meanwhile, so the merge is out of date. */
async function commitMerge(
  { data, generation, cloud }: Attempt,
  mayImport = () => true,
): Promise<boolean> {
  const startedAt = new Date().toISOString();
  const cloudFile = await findDbFile();
  if (!data || cloudFile?.modifiedTime !== cloud.modifiedTime) return false;
  if (generation !== _changeGeneration || !mayImport()) return false;
  // This device first: a failed upload then cannot undo anything done here later.
  await importDb(data, { preserveLocalTransactions: false });
  // Drive's copy is now part of this one, so a failed upload retries as a plain push.
  await keepSyncedCopy(cloud.data, cloud.modifiedTime);
  await setDriveVersion(cloud.modifiedTime);
  await _onMerged?.();
  setStatus('uploading');
  const modifiedTime = await uploadDbFile(data, cloudFile);
  clearPendingConflict();
  await finalizeSuccessfulSync(modifiedTime, startedAt, generation, { onDrive: data });
  void noteUpload(data);
  return true;
}

/** Merges by itself when nothing collides; otherwise records whether values can be reviewed. */
async function mergeQuietly(conflict: SyncConflict): Promise<boolean> {
  const attempt = await attemptMerge();
  if (!attempt) return false;
  conflict.reviewable = attempt.conflicts.length > 0;
  if (conflict.reviewable || !attempt.data) return false;
  // An open dialog may hold values the merge would change underneath it.
  if (await commitMerge(attempt, _mayMerge)) return true;
  _deferred = !_mayMerge();
  _uploadRequested = true;
  setStatus('pending');
  return true;
}

/** The values both sides changed, or null when they cannot be compared. */
export function reviewConflict(): Promise<MergeResult | null> {
  return attemptMerge(undefined, true);
}

/** `shown` guards against the copies having changed while the person was choosing. */
export async function applyReview(
  shown: MergeResult,
  choices: Record<string, Side>,
): Promise<'done' | 'changed' | 'invalid'> {
  if (_syncing) throw new Error(t.misc.syncBusy);
  cancelPendingUpload();
  _syncing = true;
  try {
    const attempt = await attemptMerge(choices, true);
    if (!attempt || JSON.stringify(attempt.conflicts) !== JSON.stringify(shown.conflicts)) {
      return 'changed';
    }
    if (!attempt.data) return 'invalid';
    const picked = Object.values(choices);
    const local = exportDb();
    if (local && picked.includes('cloud')) await keepPoint('conflict', local);
    if (picked.includes('local')) await keepPoint('conflict', attempt.cloud.data);
    return (await commitMerge(attempt)) ? 'done' : 'changed';
  } catch (err) {
    reportError('[sync] applying the choices failed:', err, 'review');
    setStatus('error', err instanceof Error ? err.message : String(err));
    throw err;
  } finally {
    _syncing = false;
    resumeQueuedUpload();
  }
}

export function markNotReviewable(): void {
  if (_pendingConflict) _pendingConflict.reviewable = false;
}

/** Null when there is no synced copy to compare with. */
export async function listPendingChanges() {
  await _localChangeWrite;
  const synced = await loadSyncedCopy();
  const local = exportDb();
  if (!synced || !local || synced.version !== (await getDriveVersion())) return null;
  return diffCopies(synced.data, local);
}

export function isSyncing(): boolean {
  return _syncing;
}

export async function pullFromCloud(): Promise<boolean> {
  if (_syncing) return false;
  if (_pendingConflict) throw new SyncConflictError(_pendingConflict);
  _syncing = true;
  try {
    setStatus('syncing');
    await _localChangeWrite;
    const cloudTime = await getCloudModifiedTime();
    if (!cloudTime) {
      if (await getLastSyncTimestamp()) setPending(true);
      setStatus((await hasPendingLocalChanges()) ? 'pending' : 'done');
      return false;
    }

    const localTime = await getLastSyncTimestamp();
    const localChangeTime = await getLastLocalChangeTimestamp();
    const storedVersion = await getDriveVersion();

    // Compare Drive versions, not clocks.
    if (storedVersion && storedVersion === cloudTime) {
      await keepCopyIfInStep(cloudTime);
      setStatus((await hasPendingLocalChanges()) ? 'pending' : 'done');
      return false;
    }

    if (localTime && new Date(localTime) >= new Date(cloudTime)) {
      setStatus((await hasPendingLocalChanges()) ? 'pending' : 'done');
      return false;
    }

    // A never-synced device has nothing to overwrite, so Drive wins.
    const neverSynced = !localTime && !storedVersion;
    const hadLocalChanges =
      _uploadRequested || (await hasStoredChanges(localChangeTime, localTime));
    const conflict: SyncConflict = {
      source: 'pull',
      cloudModifiedTime: cloudTime,
      lastSyncedAt: localTime,
      lastLocalChangeAt: localChangeTime,
    };

    // Never silently overwrite unsynced local changes.
    if (!neverSynced && hadLocalChanges) {
      if (await mergeQuietly(conflict)) return true;
      raiseConflict(conflict);
    }

    setStatus('downloading');
    const generation = _changeGeneration;
    const result = await downloadDbFile();
    if (!result) {
      throw new Error(t.misc.driveGone);
    }
    await assertReadable(result.data);

    const reset = !neverSynced && !!(await unseenResetId(result.data));
    const keepSettings = reset ? [] : await getDeviceOnlyKeys();

    // A change made during the download would be lost.
    if (!neverSynced && generation !== _changeGeneration) raiseConflict(conflict);

    // Merging into a synced device would bring back rows deleted elsewhere.
    const kept = await importDb(
      result.data,
      neverSynced
        ? { preserveLocalConfig: false }
        : { preserveLocalTransactions: false, keepSettings },
    );
    if (reset) await _onDataReset?.();
    await finalizeSuccessfulSync(result.modifiedTime, result.modifiedTime, generation, {
      discardLocalChanges: true,
      onDrive: result.data,
    });
    // Kept settings are not on Drive yet, and their device-only marker is now gone.
    if (kept || (neverSynced && hadLocalChanges)) scheduleUpload();
    return true;
  } catch (err) {
    if (err instanceof SyncConflictError) throw err;
    if (err instanceof NeedsAuthError) {
      setStatus('idle');
      throw err;
    }
    reportError('[sync] pull failed:', err, 'pull');
    throw err;
  } finally {
    _syncing = false;
    setStatus(_status);
    resumeQueuedUpload();
  }
}

export async function pushToCloud(
  opts: { skipConflictCheck?: boolean; throwOnError?: boolean; replaceNewer?: boolean } = {},
): Promise<boolean> {
  if (_syncing) return false;
  if (_pendingConflict && !opts.skipConflictCheck) throw new SyncConflictError(_pendingConflict);
  cancelPendingUpload();
  _syncing = true;
  try {
    setStatus('syncing');
    await _localChangeWrite;
    const syncStartedAt = new Date().toISOString();
    const localTime = await getLastSyncTimestamp();
    const localChangeTime = await getLastLocalChangeTimestamp();
    const storedVersion = await getDriveVersion();
    const cloudFile = await findDbFile();
    const cloudTime = cloudFile?.modifiedTime ?? null;
    const neverSynced = !storedVersion && !localTime;
    const hadLocalChanges = await hasStoredChanges(localChangeTime, localTime);
    if (
      !opts.skipConflictCheck &&
      cloudTime &&
      // Never overwrite a Drive copy this device has not seen.
      (neverSynced || ((_uploadRequested || hadLocalChanges) && storedVersion !== cloudTime))
    ) {
      const conflict: SyncConflict = {
        source: 'push',
        cloudModifiedTime: cloudTime,
        lastSyncedAt: localTime,
        lastLocalChangeAt: localChangeTime,
      };
      if (!neverSynced && (await mergeQuietly(conflict))) return true;
      raiseConflict(conflict);
    }

    // Uploading now would undo another device's changes.
    if (
      !opts.skipConflictCheck &&
      cloudTime &&
      storedVersion !== cloudTime &&
      !_uploadRequested &&
      !hadLocalChanges
    ) {
      setStatus('done');
      return true;
    }

    if (cloudTime && !opts.replaceNewer) await assertMayReplace(cloudTime);

    const data = exportDb();
    if (!data) {
      throw new Error(t.misc.exportFailedForSync);
    }

    const generation = _changeGeneration;
    setStatus('uploading');
    const modifiedTime = await uploadDbFile(data, cloudFile);
    await finalizeSuccessfulSync(modifiedTime, syncStartedAt, generation, { onDrive: data });
    void noteUpload(data);
    return true;
  } catch (err) {
    if (err instanceof SyncConflictError) throw err;
    if (err instanceof NeedsAuthError) {
      setStatus('idle');
      return false;
    }
    reportError('[sync] push failed:', err, 'push');
    if (opts.throwOnError) throw err;
    return false;
  } finally {
    _syncing = false;
    setStatus(_status);
    resumeQueuedUpload();
  }
}

export function scheduleUpload(): void {
  markLocalChange();
  if (_pendingConflict) {
    setStatus('conflict');
    return;
  }
  if (!_syncing) setStatus('pending');
  armUpload();
}

function armUpload(): void {
  if (_uploadTimer) clearTimeout(_uploadTimer);
  _uploadTimer = setTimeout(() => {
    _uploadTimer = null;
    if (_pendingConflict) return;
    // Waiting out an open dialog here avoids downloading again every few seconds.
    if (_syncing || isBusy() || (_deferred && !_mayMerge())) {
      armUpload();
      return;
    }
    _deferred = false;
    void pushToCloud().catch((err: unknown) => {
      if (!(err instanceof SyncConflictError))
        reportError('[sync] scheduled upload failed:', err, 'push');
    });
  }, UPLOAD_DEBOUNCE_MS);
}

export function markLocalChange(): void {
  void keepMonth();
  _changeGeneration++;
  setPending(true);
  const changedAt = new Date().toISOString();
  const write = async () => {
    await setUnsyncedFlag(true);
    await setLastLocalChangeTimestamp(changedAt);
  };
  _localChangeWrite = _localChangeWrite.then(write, write);
  void _localChangeWrite.catch((err: unknown) =>
    reportError('[sync] local change marker failed:', err, 'mark'),
  );
}

function resumeQueuedUpload(): void {
  if (_uploadRequested && !_uploadTimer && !_pendingConflict && _status === 'pending') armUpload();
}

export function cancelPendingUpload(): void {
  if (_uploadTimer) {
    clearTimeout(_uploadTimer);
    _uploadTimer = null;
  }
}

export async function summarizeCloudCopy(): Promise<DbSummary | null> {
  const result = await downloadDbFile();
  if (!result) return null;
  await assertReadable(result.data);
  const summary = await summarizeDb(result.data);
  _summarized = result.modifiedTime;
  return summary;
}

export function summarizeLocalCopy(): Promise<DbSummary | null> {
  const data = exportDb();
  return data ? summarizeDb(data) : Promise.resolve(null);
}

export async function overwriteCloudWithLocal(replaceNewer = false): Promise<boolean> {
  cancelPendingUpload();
  // Newer data cannot be read here, so replacing it must not depend on keeping it.
  if (_pendingConflict && !replaceNewer) {
    // Drive's copy is not overwritten unless it could be read and kept first.
    try {
      const cloud = await downloadDbFile();
      if (cloud) await keepPoint('conflict', cloud.data);
    } catch (err) {
      if (err instanceof NeedsAuthError) setStatus('idle');
      else reportError('[sync] Drive copy not kept:', err, 'download');
      return false;
    }
  }
  return pushToCloud({ skipConflictCheck: true, replaceNewer });
}

export async function replaceLocalWithCloud(): Promise<boolean> {
  if (_syncing) return false;
  cancelPendingUpload();
  _syncing = true;
  try {
    await _localChangeWrite;
    setStatus('downloading');
    const generation = _changeGeneration;
    const result = await downloadDbFile();
    if (!result) {
      throw new Error(t.misc.driveUnavailable);
    }
    const reset = !!(await unseenResetId(result.data));
    // After a reset the local copy is deleted data, which must not live on in a point.
    const local = reset ? null : exportDb();
    if (local) await keepPoint('conflict', local);
    if (_uploadRequested) await dropQueuedMonths();
    await importDb(result.data, { preserveLocalTransactions: false });
    if (reset) await _onDataReset?.();
    await finalizeSuccessfulSync(result.modifiedTime, result.modifiedTime, generation, {
      discardLocalChanges: true,
      onDrive: result.data,
    });
    return true;
  } catch (err) {
    reportError('[sync] conflict download failed:', err, 'download');
    throw err;
  } finally {
    _syncing = false;
    setStatus(_status);
    resumeQueuedUpload();
  }
}

/** A failed upload may still have reached Drive, so ask Drive before saying it did not. */
async function uploadEmptyDb(data: Uint8Array): Promise<string> {
  const fileId = await findDbFile();
  if (fileId) await assertMayReplace(fileId.modifiedTime);
  try {
    return await uploadDbFile(data, fileId);
  } catch (err) {
    const cloud = await downloadDbFile().catch(() => {
      throw new Error(t.misc.deleteUnconfirmed);
    });
    const sent = await unseenResetId(data);
    if (!cloud || (await unseenResetId(cloud.data)) !== sent) throw err;
    return cloud.modifiedTime;
  }
}

/** Drive goes first, so a failed upload leaves everything in place. */
export async function deleteAllData(): Promise<boolean> {
  if (_syncing) return false;
  cancelPendingUpload();
  _syncing = true;
  try {
    await _localChangeWrite;
    setStatus('uploading');
    const generation = _changeGeneration;
    const data = await buildEmptyDb(crypto.randomUUID());
    const modifiedTime = await uploadEmptyDb(data);
    await importDb(data, { preserveLocalTransactions: false });
    await _onDataReset?.();
    await finalizeSuccessfulSync(modifiedTime, modifiedTime, generation, {
      discardLocalChanges: true,
      onDrive: data,
    });
    return true;
  } catch (err) {
    reportError('[sync] delete failed:', err, 'delete');
    throw err;
  } finally {
    _syncing = false;
    setStatus(_status);
    resumeQueuedUpload();
  }
}

/** Takes over the reset id first, so the upload is not seen as older than the reset. */
export async function keepLocalAfterReset(resetId: string): Promise<boolean> {
  await setMeta(RESET_KEY, resetId);
  return overwriteCloudWithLocal();
}
