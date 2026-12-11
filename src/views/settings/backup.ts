import { exportBackup, restoreFromBackup } from '../../app/bridge';
import { getSettings } from '../../store/config';
import type { Settings } from '../../types';
import { isBackupStale } from '../../backup/exportImport';
import { settingsCardHeader, toastResult, errorText, withCardGuard } from './shared';
import { refreshBackupData } from '../settings';

// ── Backup & restore ──────────────────────────────────────

export function backupNudgeHtml(settings: Settings): string {
  const lastBackupAt = settings['last_backup_at'];
  const stale = isBackupStale(lastBackupAt ?? undefined);
  if (!stale) return '';
  const nudgeText = !lastBackupAt
    ? 'No backup yet. Takes just a few seconds, worth doing now.'
    : "It's been over 30 days since your last backup. A quick export keeps your data safe.";
  return `<p class="u-margin-bottom-p75rem u-color-ink-2 note">${nudgeText}</p>`;
}

export function renderBackupCard(): string {
  return `
    <div class="card card-collapsible" id="settings-card-backup" data-card-key="backup">
      ${settingsCardHeader('backup', 'Backup &amp; restore', 'Export a copy or restore your data')}
      <div class="card-body">
        <p class="u-margin-bottom-p85rem note">Export your data as one file you can keep somewhere safe and restore later.</p>
        <div id="settings-backup-nudge">${backupNudgeHtml(getSettings())}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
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
    const btn = root.querySelector('#btn-restore-backup') as HTMLButtonElement;
    try {
      const result = await withCardGuard('backup', btn, () => restoreFromBackup(file), {
        busyText: 'Restoring...',
      });
      if (result === 'cancelled') {
        toastResult('backup-msg', 'Restore cancelled.', 'info');
      } else if (result === 'done') {
        toastResult('backup-msg', 'Restore complete.', 'success');
      }
    } catch (err) {
      toastResult('backup-msg', 'Restore failed: ' + errorText(err), 'error');
    }
  });
}
