import { t } from '../i18n';
import type { BackupSummary } from '../backup/exportImport';
import { formatDateTime } from '../dateFormat';
import { esc } from '../utils';
import { bindExportButton, exportRowHtml } from './exportButton';
import { createDialogController, openDialogShell } from './modalShell';

interface RestoreDialogOptions {
  fileName: string;
  exportedAt: Date;
  device: BackupSummary;
  file: BackupSummary;
  developmentFile: boolean;
  onExport: () => Promise<void>;
  point?: boolean;
}

const ROWS = Object.entries(t.dialogs.restore.rows) as [keyof BackupSummary, string][];

const _dialog = createDialogController(false, { overlaySelector: '.restore-overlay' });

function comparisonRows(device: BackupSummary, file: BackupSummary): string {
  return ROWS.filter(([key]) => key !== 'properties' || device[key] || file[key])
    .map(([key, label]) => {
      const changed = device[key] === file[key] ? '' : ' class="is-changed"';
      return `<tr><th scope="row">${label}</th><td>${esc(String(device[key]))}</td><td${changed}>${esc(String(file[key]))}</td></tr>`;
    })
    .join('');
}

export function restoreDialog(opts: RestoreDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    _dialog.begin(resolve);
    const text = t.dialogs.restore;

    const developmentNote = opts.developmentFile
      ? `<p class="dialog-warning js-restore-dev">${t.dialogs.restore.developmentFile}</p>`
      : '';
    // An empty device has nothing to keep.
    const { latestSnapshot: _latest, ...counts } = opts.device;
    const keptNote = Object.values(counts).some(Boolean)
      ? `<p class="note">${text.keptFirst}</p>`
      : '';
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay restore-overlay';
    overlay.innerHTML = `
      <div class="dialog-card dialog-sm" role="alertdialog" aria-modal="true" aria-labelledby="restore-title">
        <div class="dialog-header"><div class="dialog-title" id="restore-title">${opts.point ? text.pointTitle : text.title}</div></div>
        <div class="dialog-body">
        <div class="restore-columns">
          <div class="restore-source">
            <div class="restore-file"><strong>${esc(opts.fileName)}</strong>${esc((opts.point ? text.saved : text.exported)(formatDateTime(opts.exportedAt)))}</div>
            <p class="dialog-warning">${t.dialogs.restore.replaces} <strong>${t.dialogs.restore.andDrive}</strong>.</p>
            ${keptNote}
            ${developmentNote}
          </div>
          <table class="restore-table">
            <thead><tr><td></td><th scope="col">${t.dialogs.restore.thisDevice}</th><th scope="col">${opts.point ? text.pointColumn : text.backupFile}</th></tr></thead>
            <tbody>${comparisonRows(opts.device, opts.file)}</tbody>
          </table>
        </div>
        ${exportRowHtml(t.dialogs.restore.exportFirst)}
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-sm btn-ghost js-restore-cancel">${t.common.cancel}</button>
          <button type="button" class="btn btn-sm btn-danger js-restore-ok">${t.dialogs.restore.confirm}</button>
        </div>
      </div>`;

    bindExportButton(overlay, opts.onExport);
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dialog.dismiss(false),
      onCancel: () => _dialog.dismiss(false),
      onSubmit: () => _dialog.dismiss(true),
      cancelSelector: '.js-restore-cancel',
      submitSelector: '.js-restore-ok',
      initialFocusSelector: '.js-restore-cancel',
    });
  });
}
