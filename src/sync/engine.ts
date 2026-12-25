import { t } from '../i18n';

import {
  exportDb,
  importDb,
  summarizeDb,
  buildEmptyDb,
  unseenResetId,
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

export function getPendingSyncConflict(): SyncConflict | null {
  return _pendingConflict;
}

export function hasPendingChanges(): boolean {
  return _uploadRequested;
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

function reportError(context: string, err: unknown): void {
  console.error(context, err);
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
  opts: { discardLocalChanges?: boolean } = {},
): Promise<void> {
  await _localChangeWrite;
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
  setStatus(settled ? 'done' : 'pending');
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
    if (!neverSynced && hadLocalChanges) raiseConflict(conflict);

    setStatus('downloading');
    const generation = _changeGeneration;
    const result = await downloadDbFile();
    if (!result) {
      throw new Error(t.misc.driveGone);
    }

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
    reportError('[sync] pull failed:', err);
    throw err;
  } finally {
    _syncing = false;
    setStatus(_status);
    resumeQueuedUpload();
  }
}

export async function pushToCloud(
  opts: { skipConflictCheck?: boolean; throwOnError?: boolean } = {},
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
      raiseConflict({
        source: 'push',
        cloudModifiedTime: cloudTime,
        lastSyncedAt: localTime,
        lastLocalChangeAt: localChangeTime,
      });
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

    const data = exportDb();
    if (!data) {
      throw new Error(t.misc.exportFailedForSync);
    }

    const generation = _changeGeneration;
    setStatus('uploading');
    const modifiedTime = await uploadDbFile(data, cloudFile);
    await finalizeSuccessfulSync(modifiedTime, syncStartedAt, generation);
    return true;
  } catch (err) {
    if (err instanceof SyncConflictError) throw err;
    if (err instanceof NeedsAuthError) {
      setStatus('idle');
      return false;
    }
    reportError('[sync] push failed:', err);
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
    if (_syncing || isBusy()) {
      armUpload();
      return;
    }
    void pushToCloud().catch((err: unknown) => {
      if (!(err instanceof SyncConflictError)) reportError('[sync] scheduled upload failed:', err);
    });
  }, UPLOAD_DEBOUNCE_MS);
}

export function markLocalChange(): void {
  _changeGeneration++;
  setPending(true);
  const changedAt = new Date().toISOString();
  const write = async () => {
    await setUnsyncedFlag(true);
    await setLastLocalChangeTimestamp(changedAt);
  };
  _localChangeWrite = _localChangeWrite.then(write, write);
  void _localChangeWrite.catch((err: unknown) =>
    reportError('[sync] local change marker failed:', err),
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
  return result && summarizeDb(result.data);
}

export function summarizeLocalCopy(): Promise<DbSummary | null> {
  const data = exportDb();
  return data ? summarizeDb(data) : Promise.resolve(null);
}

export function overwriteCloudWithLocal(): Promise<boolean> {
  cancelPendingUpload();
  return pushToCloud({ skipConflictCheck: true });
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
    await importDb(result.data, { preserveLocalTransactions: false });
    if (reset) await _onDataReset?.();
    await finalizeSuccessfulSync(result.modifiedTime, result.modifiedTime, generation, {
      discardLocalChanges: true,
    });
    return true;
  } catch (err) {
    reportError('[sync] conflict download failed:', err);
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
    });
    return true;
  } catch (err) {
    reportError('[sync] delete failed:', err);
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
