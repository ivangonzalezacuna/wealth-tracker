import { t } from '../i18n';
import type { BackupSummary } from '../backup/exportImport';
import { bindExportButton, exportRowHtml } from './exportButton';
import { createDialogController, openDialogShell } from './modalShell';

interface DeleteAllDialogOptions {
  summary: BackupSummary;
  onExport: () => Promise<void>;
}

const _dialog = createDialogController(false, { overlaySelector: '.delete-all-overlay' });

export function deleteAllDialog(opts: DeleteAllDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    _dialog.begin(resolve);

    const { accounts, holdings, snapshots, transactions, properties } = opts.summary;
    const counts = { accounts, holdings, snapshots, transactions, properties };
    const rows = Object.entries(counts)
      .filter(([key, count]) => key !== 'properties' || count)
      .map(
        ([key, count]) =>
          `<tr><th scope="row">${t.dialogs.restore.rows[key as keyof typeof counts]}</th><td>${count}</td></tr>`,
      )
      .join('');
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay restore-overlay delete-all-overlay';
    overlay.innerHTML = `
      <div class="dialog-card dialog-sm" role="alertdialog" aria-modal="true" aria-labelledby="delete-all-title">
        <div class="dialog-header"><div class="dialog-title" id="delete-all-title">${t.dialogs.deleteAll.title}</div></div>
        <div class="dialog-body">
        <div class="restore-columns">
          <div class="restore-source">
            <p class="dialog-warning">${t.dialogs.deleteAll.removes} <strong>${t.dialogs.deleteAll.andDrive}</strong>.</p>
            <p class="u-ink-2 note">${t.dialogs.deleteAll.otherDevices}</p>
          </div>
          <table class="restore-table">
            <thead><tr><td></td><th scope="col">${t.dialogs.deleteAll.column}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${exportRowHtml(t.dialogs.deleteAll.exportFirst)}
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-sm btn-ghost js-delete-cancel">${t.common.cancel}</button>
          <button type="button" class="btn btn-sm btn-danger js-delete-ok">${t.dialogs.deleteAll.next}</button>
        </div>
      </div>`;

    bindExportButton(overlay, opts.onExport);
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dialog.dismiss(false),
      onCancel: () => _dialog.dismiss(false),
      onSubmit: () => _dialog.dismiss(true),
      cancelSelector: '.js-delete-cancel',
      submitSelector: '.js-delete-ok',
      initialFocusSelector: '.js-delete-cancel',
    });
  });
}
