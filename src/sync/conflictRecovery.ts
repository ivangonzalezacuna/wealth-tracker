import { t } from '../i18n';
import {
  applyReview,
  getPendingSyncConflict,
  getSyncError,
  markNotReviewable,
  reviewConflict,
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
import { conflictReviewDialog } from '../ui/reviewDialog';
import { describeConflicts } from './describe';

interface RecoveryOptions {
  localIsEmpty: () => Promise<boolean>;
  backup: () => Promise<void>;
  refresh: () => Promise<void>;
  setBusy: (busy: boolean) => void;
  /** Signs in again when the token ran out; false if that did not happen. */
  connect: () => Promise<boolean>;
  setStatus: (status: SyncStatus, message?: string) => void;
  onComplete: () => void;
  onError: (message: string) => void;
}

type Conflict = NonNullable<ReturnType<typeof getPendingSyncConflict>>;

function confirmation(choice: ConflictChoice, conflict: Conflict, exported: boolean, keeps = true) {
  const when = (iso: string) => formatDateTime(new Date(iso));
  const date = when(conflict.cloudModifiedTime);
  const local = choice === 'keep-local';
  const text = t.misc.confirm;
  return {
    title: local ? text.overwriteTitle : text.replaceTitle,
    body: local
      ? (keeps ? text.overwriteBody : text.overwriteResetBody)(date)
      : conflict.lastSyncedAt
        ? text.replaceBodySince(when(conflict.lastSyncedAt), date)
        : text.replaceBody(date),
    warning: exported ? undefined : text.noBackup,
    confirmLabel: local ? text.overwrite : text.replace,
    cancelLabel: text.back,
    danger: true,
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
    if (!(await options.connect())) return;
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
        if (await confirmDialog(confirmation('keep-local', conflict, exported, false)))
          return false;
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

  /** False when only whole copies can be offered. */
  async function review(): Promise<boolean> {
    let notice: string | undefined;
    for (;;) {
      if (!(await options.connect())) return true;
      options.setBusy(true);
      const found = await reviewConflict().finally(() => options.setBusy(false));
      options.setStatus('conflict');
      if (!found) return false;
      let choices = {};
      if (found.conflicts.length) {
        const rows = describeConflicts(found.conflicts, found.sides);
        const picked = await conflictReviewDialog(rows, {
          onExport: exportCopy,
          notice,
          keepsPoint: true,
        });
        if (!picked) return true;
        choices = picked;
      }
      // Asked right after the click, so the sign-in popup is allowed to open.
      if (!(await options.connect())) return true;
      options.setBusy(true);
      try {
        const result = await applyReview(found, choices);
        if (result === 'invalid') {
          markNotReviewable();
          options.onError(t.compare.cannotCombine);
          return false;
        }
        if (result === 'done') {
          refreshRequired = true;
          await finishRefresh();
          return true;
        }
        notice = t.compare.changedAgain;
      } finally {
        options.setBusy(false);
      }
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
      // Before anything reads Drive: a remote reset is only recognised from its copy.
      if (getPendingSyncConflict() && !(await options.connect())) return;
      if (
        getPendingSyncConflict() &&
        getPendingSyncConflict()!.reviewable !== false &&
        (await review())
      )
        return;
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
