import { t } from '../i18n';
import {
  getPendingSyncConflict,
  getSyncError,
  isSyncing,
  keepLocalAfterReset,
  overwriteCloudWithLocal,
  replaceLocalWithCloud,
  summarizeCloudCopy,
  summarizeLocalCopy,
} from './engine';
import { isBusy } from './lock';
import { conflictDialog, type ConflictChoice } from '../ui/conflictDialog';
import { choiceDialog, confirmDialog } from '../ui/confirmDialog';
import type { SyncStatus } from '../ui/headerStatus';
import { formatDateTime } from '../dateFormat';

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
  const when = (iso: string) => formatDateTime(new Date(iso));
  const date = when(conflict.cloudModifiedTime);
  const local = choice === 'keep-local';
  const text = t.misc.confirm;
  return {
    title: local ? text.overwriteTitle : text.replaceTitle,
    body: local
      ? text.overwriteBody(date)
      : conflict.lastSyncedAt
        ? text.replaceBodySince(when(conflict.lastSyncedAt), date)
        : text.replaceBody(date),
    warning: exported ? undefined : text.noBackup,
    confirmLabel: local ? text.overwrite : text.replace,
    cancelLabel: text.back,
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

  async function apply(local: boolean, resetId = ''): Promise<void> {
    if (isBusy() || isSyncing()) throw new Error(t.misc.syncBusy);
    options.setBusy(true);
    options.setStatus(local ? 'checking' : 'downloading');
    try {
      const keep = () => (resetId ? keepLocalAfterReset(resetId) : overwriteCloudWithLocal());
      const succeeded = await (local ? keep() : replaceLocalWithCloud());
      if (!succeeded) throw new Error(getSyncError() || t.misc.syncIncomplete);
      refreshRequired = true;
      exported = false;
      await finishRefresh();
    } finally {
      options.setBusy(false);
    }
  }

  /** True deletes here, false keeps this device's data, null decides later. */
  async function askReset(conflict: Conflict): Promise<boolean | null> {
    const text = t.misc.confirm;
    for (;;) {
      const remove = await choiceDialog({
        title: text.resetTitle,
        body: text.resetBody,
        confirmLabel: text.resetDelete,
        cancelLabel: text.resetKeep,
        danger: true,
        onExport: exportCopy,
      });
      if (remove === null) return null;
      if (!remove) {
        if (await confirmDialog(confirmation('keep-local', conflict, exported))) return false;
        continue;
      }
      const sure = await confirmDialog({
        title: t.dialogs.deleteAll.sureTitle,
        body: text.resetSureBody,
        warning: exported ? undefined : text.noBackup,
        confirmLabel: text.resetDelete,
        cancelLabel: text.back,
        danger: true,
      });
      if (sure) return true;
    }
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
      const summaries = conflict && {
        local: summarizeLocalCopy().catch(() => null),
        cloud: summarizeCloudCopy().catch(() => null),
      };
      if (summaries) options.setBusy(true);
      const cloud = await summaries?.cloud;
      if (summaries) {
        options.setBusy(false);
        options.setStatus('conflict');
      }
      const resetId =
        cloud?.resetId && cloud.resetId !== (await summaries!.local)?.resetId ? cloud.resetId : '';
      if (conflict && resetId) {
        const remove = await askReset(conflict);
        if (remove !== null) await apply(!remove, resetId);
        return;
      }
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
        await apply(local);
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
