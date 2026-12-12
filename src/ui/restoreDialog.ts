import type { BackupSummary } from '../backup/exportImport';
import { formatEnglishDateTime } from '../dateFormat';
import { esc } from '../utils';
import { bindExportButton } from './exportButton';
import { createDialogController, DIALOG_BUTTON_FOCUSABLES, openDialogShell } from './modalShell';

interface RestoreDialogOptions {
  fileName: string;
  exportedAt: Date;
  device: BackupSummary;
  file: BackupSummary;
  developmentFile: boolean;
  onExport: () => Promise<void>;
}

const ROWS: [keyof BackupSummary, string][] = [
  ['accounts', 'Accounts'],
  ['holdings', 'Holdings'],
  ['snapshots', 'Snapshots'],
  ['transactions', 'Transactions'],
  ['properties', 'Properties'],
  ['latestSnapshot', 'Latest snapshot'],
];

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

    const developmentNote = opts.developmentFile
      ? '<p class="dialog-warning js-restore-dev">This file was exported from a development build.</p>'
      : '';
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay restore-overlay';
    overlay.innerHTML = `
      <div class="dialog-card choice-card" role="alertdialog" aria-modal="true" aria-labelledby="restore-title">
        <div class="dialog-title" id="restore-title">Restore from backup?</div>
        <div class="restore-columns">
          <div class="restore-source">
            <div class="restore-file"><strong>${esc(opts.fileName)}</strong>Exported ${esc(formatEnglishDateTime(opts.exportedAt))}</div>
            <p class="dialog-warning">Replaces everything on this device <strong>and the copy in Google Drive</strong>.</p>
            ${developmentNote}
          </div>
          <table class="restore-table">
            <thead><tr><td></td><th scope="col">This device</th><th scope="col">Backup file</th></tr></thead>
            <tbody>${comparisonRows(opts.device, opts.file)}</tbody>
          </table>
        </div>
        <div class="choice-export">
          <button type="button" class="btn btn-sm btn-ghost js-export">Export current data first</button>
          <span class="js-export-status" role="status"></span>
        </div>
        <div class="dialog-actions choice-actions">
          <button type="button" class="btn btn-sm btn-ghost js-restore-cancel">Cancel</button>
          <button type="button" class="btn btn-sm btn-danger js-restore-ok">Replace my data</button>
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
      focusablesSelector: DIALOG_BUTTON_FOCUSABLES,
      initialFocusSelector: '.js-restore-cancel',
    });
  });
}
