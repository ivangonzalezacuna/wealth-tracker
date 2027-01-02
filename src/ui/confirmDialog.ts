import { bindExportButton, exportRowHtml } from './exportButton';
import { t } from '../i18n';
import { esc } from '../utils';
import { createDialogController, openDialogShell } from './modalShell';

const _dialog = createDialogController<boolean | null>(null, {
  overlaySelector: '.confirm-overlay',
});

interface ConfirmOptions {
  title: string;
  /** Trusted markup shown above the body. */
  detailsHtml?: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  warning?: string;
  typeToConfirm?: string;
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
    overlay.className = 'dialog-overlay confirm-overlay';
    overlay.innerHTML = `
      <div class="dialog-card dialog-sm" tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <div class="dialog-header"><div class="dialog-title" id="confirm-title">${esc(opts.title)}</div></div>
        <div class="dialog-body">
        ${opts.detailsHtml ?? ''}
        ${opts.body ? `<div class="confirm-body">${esc(opts.body)}</div>` : ''}
        ${opts.warning ? `<p class="dialog-warning">${esc(opts.warning)}</p>` : ''}
        ${
          opts.typeToConfirm
            ? `<label class="dialog-field"><span class="form-label">${esc(t.dialogs.typeToConfirm(opts.typeToConfirm))}</span>
               <input type="text" class="form-input js-confirm-word" autocomplete="off" autocapitalize="characters"></label>`
            : ''
        }
        ${opts.onExport ? exportRowHtml(t.dialogs.deleteAll.exportFirst) : ''}
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-confirm-cancel">${esc(opts.cancelLabel || t.common.cancel)}</button>
          <button class="btn btn-sm ${opts.danger ? 'btn-danger' : 'btn-primary'} js-confirm-ok">${esc(opts.confirmLabel || t.common.confirm)}</button>
        </div>
      </div>`;
    if (opts.onExport) bindExportButton(overlay, opts.onExport);
    const word = overlay.querySelector<HTMLInputElement>('.js-confirm-word');
    const ok = overlay.querySelector<HTMLButtonElement>('.js-confirm-ok')!;
    if (word) {
      ok.disabled = true;
      word.addEventListener(
        'input',
        () => (ok.disabled = word.value.trim().toUpperCase() !== opts.typeToConfirm),
      );
    }
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(null),
      onCancel: () => _dismiss(false),
      onSubmit: () => {
        if (!ok.disabled) _dismiss(true);
      },
      cancelSelector: '.js-confirm-cancel',
      submitSelector: '.js-confirm-ok',
      // Dialogs can open without a tap, where a focused button shows a ring on phones.
      initialFocusSelector: '.dialog-card',
    });
  });
}

function _dismiss(result: boolean | null): void {
  _dialog.dismiss(result);
}
