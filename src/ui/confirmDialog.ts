import { bindExportButton, exportRowHtml } from './exportButton';
import { t } from '../i18n';
import { esc } from '../utils';
import { createDialogController, openDialogShell } from './modalShell';

const _dialog = createDialogController<boolean | null>(null, {
  overlaySelector: '.confirm-overlay, .choice-overlay',
});

interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  warning?: string;
  sheet?: boolean;
  onExport?: () => Promise<void>;
}

export async function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return (await choiceDialog(opts)) === true;
}

/** Null when dismissed, for dialogs whose second button also acts. */
export function choiceDialog(opts: ConfirmOptions): Promise<boolean | null> {
  return new Promise<boolean | null>((resolve) => {
    _dialog.begin((value) => resolve(value));

    const overlay = document.createElement('div');
    overlay.className = `dialog-overlay ${opts.sheet ? 'choice-overlay' : 'confirm-overlay'}`;
    overlay.innerHTML = `
      <div class="dialog-card ${opts.sheet ? 'choice-card' : 'confirm-card'}" tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <div class="dialog-title confirm-title" id="confirm-title">${esc(opts.title)}</div>
        ${opts.body ? `<div class="confirm-body">${esc(opts.body)}</div>` : ''}
        ${opts.warning ? `<p class="dialog-warning">${esc(opts.warning)}</p>` : ''}
        ${opts.onExport ? exportRowHtml(t.dialogs.deleteAll.exportFirst) : ''}
        <div class="${opts.sheet ? 'dialog-actions' : 'confirm-actions'}">
          <button class="btn btn-sm btn-ghost js-confirm-cancel">${esc(opts.cancelLabel || t.common.cancel)}</button>
          <button class="btn btn-sm ${opts.danger ? 'btn-danger' : 'btn-primary'} js-confirm-ok">${esc(opts.confirmLabel || t.common.confirm)}</button>
        </div>
      </div>`;
    if (opts.onExport) bindExportButton(overlay, opts.onExport);
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(null),
      onCancel: () => _dismiss(false),
      onSubmit: () => _dismiss(true),
      cancelSelector: '.js-confirm-cancel',
      submitSelector: '.js-confirm-ok',
      // A sheet can open without a tap, where a focused button shows a ring on phones.
      initialFocusSelector: opts.sheet ? '.choice-card' : '.js-confirm-cancel',
    });
  });
}

function _dismiss(result: boolean | null): void {
  _dialog.dismiss(result);
}
