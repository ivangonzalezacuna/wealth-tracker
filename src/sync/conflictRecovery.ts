import {
  getPendingSyncConflict,
  getSyncError,
  isSyncing,
  overwriteCloudWithLocal,
  replaceLocalWithCloud,
  summarizeCloudCopy,
  summarizeLocalCopy,
} from './engine';
import { isBusy } from './lock';
import { conflictDialog, type ConflictChoice } from '../ui/conflictDialog';
import { confirmDialog } from '../ui/confirmDialog';
import type { SyncStatus } from '../ui/headerStatus';
import { formatEnglishDateTime } from '../dateFormat';

interface RecoveryOptions {
  localIsEmpty: () => Promise<boolean>;
  backup: () => Promise<void>;
  refresh: () => Promise<void>;
  setBusy: (busy: boolean) => void;
  setStatus: (status: SyncStatus, message?: string) => void;
  onComplete: () => void;
  onError: (message: string) => void;
}

type Conflict = NonNullable<ReturnType<typeof getPendingSyncConflict>>;

function confirmation(choice: ConflictChoice, conflict: Conflict, exported: boolean) {
  const when = (iso: string) => formatEnglishDateTime(new Date(iso));
  const drive = `Google Drive copy from ${when(conflict.cloudModifiedTime)}`;
  const lost = conflict.lastSyncedAt
    ? `Changes made here since ${when(conflict.lastSyncedAt)}`
    : 'Unsynced changes on this device';
  const local = choice === 'keep-local';
  return {
    title: local ? 'Overwrite the Drive copy?' : 'Replace data on this device?',
    body: local
      ? `The ${drive} will be discarded. This device's data takes its place.`
      : `${lost} will be lost. The ${drive} takes their place.`,
    warning: exported ? undefined : 'No backup exported while resolving this conflict.',
    confirmLabel: local ? 'Overwrite Drive' : 'Replace device data',
    cancelLabel: 'Back',
    danger: true,
    sheet: true,
  };
}

export function createConflictRecovery(options: RecoveryOptions) {
  let active: Promise<void> | null = null;
  let refreshRequired = false;
  let exported = false;

  async function exportCopy(): Promise<void> {
    await options.backup();
    exported = true;
  }

  async function finishRefresh(): Promise<void> {
    options.setStatus('refreshing');
    await options.refresh();
    refreshRequired = false;
    options.onComplete();
  }

  async function run(): Promise<void> {
    try {
      if (refreshRequired) {
        options.setBusy(true);
        try {
          await finishRefresh();
        } finally {
          options.setBusy(false);
        }
        return;
      }
      let selected: ConflictChoice | undefined;
      let conflict = getPendingSyncConflict();
      // A figure that cannot be read only leaves its card without numbers.
      const summaries = conflict && {
        local: summarizeLocalCopy().catch(() => null),
        cloud: summarizeCloudCopy().catch(() => null),
      };
      while (conflict) {
        const choice = await conflictDialog({
          ...conflict,
          summaries: summaries!,
          localIsEmpty: await options.localIsEmpty(),
          selected,
          onExport: exportCopy,
        });
        if (choice === 'cancel') return;
        selected = choice;
        const local = choice === 'keep-local';
        if (!(await confirmDialog(confirmation(choice, conflict, exported)))) {
          conflict = getPendingSyncConflict();
          continue;
        }
        if (isBusy() || isSyncing()) throw new Error('A sync or save is in progress. Try again.');
        options.setBusy(true);
        options.setStatus(local ? 'checking' : 'downloading');
        try {
          const succeeded = await (local ? overwriteCloudWithLocal() : replaceLocalWithCloud());
          if (!succeeded) throw new Error(getSyncError() || 'Sync did not complete. Try again.');
          refreshRequired = true;
          exported = false;
          await finishRefresh();
        } finally {
          options.setBusy(false);
        }
        return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      options.setStatus('error', message);
      options.onError(message);
    }
  }

  return {
    needsRefresh: () => refreshRequired,
    isOpen: () => active !== null,
    open(): Promise<void> {
      if (active) return active;
      if (isBusy() || isSyncing()) return Promise.resolve();
      active = run().finally(() => {
        active = null;
      });
      return active;
    },
  };
}
