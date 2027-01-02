import { esc } from '../../utils';
import { t } from '../../i18n';
import { connectForEdit, exportBackup, needsConnect, restoreFromBackup } from '../../app/bridge';
import { confirmDialog } from '../../ui/confirmDialog';
import { getSettings } from '../../store/config';
import type { Settings } from '../../types';
import { backupFilename, isBackupStale } from '../../backup/exportImport';
import { formatDate } from '../../dateFormat';
import { isDevelopment } from '../../env';
import { settingsCardHeader, toastResult, errorText, withCardGuard } from './shared';
import { refreshBackupData } from '../settings';

export function backupStatusHtml(settings: Settings): string {
  const lastBackupAt = settings['last_backup_at'] ?? undefined;
  const lines: string[] = [];
  if (isBackupStale(lastBackupAt)) {
    lines.push(lastBackupAt ? t.settings.backup.stale : t.settings.backup.none);
  }
  const last = formatDate(new Date(lastBackupAt ?? ''));
  if (last) lines.push(t.settings.backup.last(last));
  if (isDevelopment()) lines.push(t.settings.backup.savesAs(backupFilename(new Date(), true)));
  return lines.map((line) => `<p class="u-ink-2 note">${line}</p>`).join('');
}

export function renderBackupCard(): string {
  return `
    <div class="card card-collapsible" id="settings-card-backup" data-card-key="backup">
      ${settingsCardHeader('backup', esc(t.settings.backup.title), t.settings.backup.summary)}
      <div class="card-body">
        <div id="settings-backup-status">${backupStatusHtml(getSettings())}</div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-export-backup">${t.settings.backup.export}</button>
          <button class="btn btn-ghost btn-sm" id="btn-restore-backup">${t.settings.backup.restore}</button>
          <input type="file" id="backup-file-input" accept="application/json" style="display:none">
        </div>
      </div>
    </div>`;
}

export function attachBackupListeners(root: HTMLElement): void {
  root.querySelector('#btn-export-backup')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-export-backup') as HTMLButtonElement;
    try {
      await withCardGuard('backup', btn, () => exportBackup(), {
        busyText: t.settings.backup.exporting,
        allowDuringConflict: true,
      });
      refreshBackupData();
      toastResult('backup-msg', t.settings.backup.downloaded, 'success');
    } catch (err) {
      toastResult('backup-msg', t.settings.backup.exportFailed(errorText(err)), 'error');
    }
  });
  const fileInput = root.querySelector('#backup-file-input') as HTMLInputElement | null;
  root.querySelector('#btn-restore-backup')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) void restoreFromFile(file);
  });
}

export async function restoreFromFile(file: File): Promise<void> {
  try {
    // The file picker used up the tap; signing in needs a new one.
    if (needsConnect()) {
      const ok = await confirmDialog({
        title: t.settings.backup.connectTitle,
        body: t.settings.backup.connectBody(file.name),
        confirmLabel: t.settings.backup.connectConfirm,
      });
      if (!ok || !(await connectForEdit('backup-msg', t.settings.backup.comparingNext))) return;
    }
    const btn =
      document.querySelector<HTMLButtonElement>('#btn-restore-backup') ??
      document.createElement('button');
    const result = await restoreFromBackup(file, (apply) =>
      withCardGuard('backup', btn, apply, {
        busyText: t.settings.backup.restoring,
        allowDuringConflict: true,
      }),
    );
    if (result === 'busy') {
      toastResult('backup-msg', t.settings.backup.busy, 'error');
    } else if (result === 'cancelled') {
      toastResult('backup-msg', t.settings.backup.cancelled, 'info');
    } else if (result === 'not-replaced') {
      toastResult('backup-msg', t.settings.newerDrive.notReplaced, 'error');
    } else if (result === 'not-uploaded') {
      toastResult('backup-msg', t.settings.backup.notUploaded, 'info');
    } else if (result === 'done') {
      toastResult('backup-msg', t.settings.backup.complete, 'success');
    }
  } catch (err) {
    toastResult('backup-msg', t.settings.backup.restoreFailed(errorText(err)), 'error');
  }
}
