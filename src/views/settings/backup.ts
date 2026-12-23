import { connectForEdit, exportBackup, needsConnect, restoreFromBackup } from '../../app/bridge';
import { confirmDialog } from '../../ui/confirmDialog';
import { getSettings } from '../../store/config';
import type { Settings } from '../../types';
import { backupFilename, isBackupStale } from '../../backup/exportImport';
import { formatEnglishDate } from '../../dateFormat';
import { isDevelopment } from '../../env';
import { settingsCardHeader, toastResult, errorText, withCardGuard } from './shared';
import { refreshBackupData } from '../settings';

export function backupStatusHtml(settings: Settings): string {
  const lastBackupAt = settings['last_backup_at'] ?? undefined;
  const lines: string[] = [];
  if (isBackupStale(lastBackupAt)) {
    lines.push(
      lastBackupAt
        ? "It's been over 30 days since your last backup. A quick export keeps your data safe."
        : 'No backup yet. Takes just a few seconds, worth doing now.',
    );
  }
  const last = formatEnglishDate(new Date(lastBackupAt ?? ''));
  if (last) lines.push(`Last backup: ${last}`);
  if (isDevelopment()) lines.push(`Saves as ${backupFilename(new Date(), true)}`);
  return lines.map((line) => `<p class="u-mb-4 u-ink-2 note">${line}</p>`).join('');
}

export function renderBackupCard(): string {
  return `
    <div class="card card-collapsible" id="settings-card-backup" data-card-key="backup">
      ${settingsCardHeader('backup', 'Backup &amp; restore', 'Export a copy or restore your data')}
      <div class="card-body">
        <p class="u-mb-4 note">Export your data as one file you can keep somewhere safe and restore later.</p>
        <div id="settings-backup-status">${backupStatusHtml(getSettings())}</div>
        <div class="inline-actions">
          <button class="btn btn-outline btn-sm" id="btn-export-backup">Export backup</button>
          <button class="btn btn-ghost btn-sm" id="btn-restore-backup">Restore from file\u2026</button>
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
        busyText: 'Exporting...',
        allowDuringConflict: true,
      });
      refreshBackupData();
      toastResult('backup-msg', 'Backup downloaded.', 'success');
    } catch (err) {
      toastResult('backup-msg', 'Export failed: ' + errorText(err), 'error');
    }
  });
  const fileInput = root.querySelector('#backup-file-input') as HTMLInputElement | null;
  root.querySelector('#btn-restore-backup')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      // The file picker used up the tap, so signing in needs one of its own.
      if (needsConnect()) {
        const ok = await confirmDialog({
          title: 'Restore from file',
          body: `Connect to Google to compare ${file.name} with your data.`,
          confirmLabel: 'Connect and continue',
        });
        if (!ok || !(await connectForEdit('backup-msg', 'Comparing your backup next.'))) return;
      }
      const btn = document.querySelector('#btn-restore-backup') as HTMLButtonElement;
      const result = await restoreFromBackup(file, (apply) =>
        withCardGuard('backup', btn, apply, { busyText: 'Restoring...' }),
      );
      if (result === 'busy') {
        toastResult('backup-msg', 'A sync or save is in progress. Try again.', 'error');
      } else if (result === 'cancelled') {
        toastResult('backup-msg', 'Restore cancelled.', 'info');
      } else if (result === 'done') {
        toastResult('backup-msg', 'Restore complete.', 'success');
      }
    } catch (err) {
      toastResult('backup-msg', 'Restore failed: ' + errorText(err), 'error');
    }
  });
}
