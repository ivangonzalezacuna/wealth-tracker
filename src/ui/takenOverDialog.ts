import { t } from '../i18n';
import { createDialogController, openDialogShell } from './modalShell';

const _dialog = createDialogController(undefined, { overlaySelector: '.taken-over-overlay' });

/** Has one way out: taking the database back. */
export function takenOverDialog(): Promise<void> {
  return new Promise((resolve) => {
    _dialog.begin(resolve);
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay taken-over-overlay';
    overlay.innerHTML = `
      <div class="dialog-card dialog-sm" tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="taken-over-title">
        <div class="dialog-header"><div class="dialog-title" id="taken-over-title">${t.shell.takenOver.title}</div></div>
        <div class="dialog-body"><div class="confirm-body">${t.shell.takenOver.body}</div></div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-sm btn-primary js-use-here">${t.shell.takenOver.confirm}</button>
        </div>
      </div>`;
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => {},
      onSubmit: () => _dialog.dismiss(undefined),
      submitSelector: '.js-use-here',
      initialFocusSelector: '.dialog-card',
    });
  });
}
