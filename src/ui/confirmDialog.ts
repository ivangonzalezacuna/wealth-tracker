/** Promise-based confirmation dialog. Resolves true on confirm, false on cancel/dismiss. Single instance. */

import { esc } from '../utils';
import { createDialogController, DIALOG_BUTTON_FOCUSABLES, openDialogShell } from './modalShell';

const _dialog = createDialogController(false, {
  overlaySelector: '.confirm-overlay, .choice-overlay',
});

interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean; // true => confirm button uses .btn-danger styling
  warning?: string;
  sheet?: boolean; // true => bottom sheet on phones instead of a centred box
}

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    _dialog.begin(resolve);

    const overlay = document.createElement('div');
    overlay.className = `dialog-overlay ${opts.sheet ? 'choice-overlay' : 'confirm-overlay'}`;
    overlay.innerHTML = `
      <div class="dialog-card ${opts.sheet ? 'choice-card' : 'confirm-card'}" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <div class="dialog-title confirm-title" id="confirm-title">${esc(opts.title)}</div>
        ${opts.body ? `<div class="confirm-body">${esc(opts.body)}</div>` : ''}
        ${opts.warning ? `<p class="dialog-warning">${esc(opts.warning)}</p>` : ''}
        <div class="${opts.sheet ? 'dialog-actions choice-actions' : 'confirm-actions'}">
          <button class="btn btn-sm btn-ghost js-confirm-cancel">${esc(opts.cancelLabel || 'Cancel')}</button>
          <button class="btn btn-sm ${opts.danger ? 'btn-danger' : 'btn-primary'} js-confirm-ok">${esc(opts.confirmLabel || 'Confirm')}</button>
        </div>
      </div>`;
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(false),
      onCancel: () => _dismiss(false),
      onSubmit: () => _dismiss(true),
      cancelSelector: '.js-confirm-cancel',
      submitSelector: '.js-confirm-ok',
      focusablesSelector: DIALOG_BUTTON_FOCUSABLES,
      initialFocusSelector: '.js-confirm-cancel',
    });
  });
}

function _dismiss(result: boolean): void {
  _dialog.dismiss(result);
}
