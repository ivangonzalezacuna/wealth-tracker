import { t } from '../i18n';
import { esc, showMsg } from '../utils';
import type { Account } from '../types';
import type { SnapshotMapping } from '../import/snapshotMapping';
import { dialogHeaderHtml } from './dialogParts';
import { createDialogController, openDialogShell } from './modalShell';
import { confirmDiscard } from './discardDialog';
import {
  readSnapshotMappingFields,
  snapshotMappingFields,
  wireSnapshotMappingFields,
} from './snapshotMappingFields';

interface ImporterDialogOptions {
  type: string;
  label: string;
  status: string;
  accounts: () => Account[];
  mapping?: SnapshotMapping;
  issue: string;
  onSave: (mapping: SnapshotMapping, button: HTMLButtonElement) => Promise<void>;
  onReset: (button: HTMLButtonElement) => Promise<boolean>;
}

const _dialog = createDialogController<void>(undefined, {
  overlaySelector: '.importer-dialog-overlay',
});

export function importerDialog(opts: ImporterDialogOptions): Promise<void> {
  return new Promise<void>((resolve) => {
    _dialog.begin(resolve);
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay settings-dialog-overlay importer-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'importer-dialog-title');
    const canReset = !!(opts.mapping || opts.issue);
    overlay.innerHTML = `
      <div class="dialog-card">
        ${dialogHeaderHtml({ titleId: 'importer-dialog-title', title: opts.label, subtitle: opts.status })}
        <div class="dialog-fields">
          ${opts.issue ? `<p class="dialog-error" role="alert">${esc(opts.issue)}</p>` : ''}
          ${snapshotMappingFields(opts.accounts(), 'settings-statement', opts.mapping, opts.type)}
          <span id="importer-dialog-msg" class="form-msg" role="status"></span>
        </div>
        <div class="dialog-actions">
          ${canReset ? `<button type="button" class="btn btn-sm btn-danger dialog-remove js-importer-reset">${t.dialogs.importer.reset}</button>` : ''}
          <button type="button" class="btn btn-sm btn-ghost js-importer-cancel">${t.common.cancel}</button>
          <button type="button" class="btn btn-sm btn-primary js-importer-save">${t.common.save}</button>
        </div>
      </div>`;
    wireSnapshotMappingFields(overlay);

    const save = overlay.querySelector<HTMLButtonElement>('.js-importer-save')!;
    const values = () =>
      Array.from(overlay.querySelectorAll('select'), (field) => field.value).join('|');
    const initial = values();
    const refresh = () => (save.disabled = !!opts.mapping && values() === initial);
    overlay.addEventListener('change', refresh);
    refresh();

    const busy = () => overlay.getAttribute('aria-busy') === 'true';
    const close = () => {
      if (!busy()) _dialog.dismiss();
    };
    const run = async (action: () => Promise<boolean>) => {
      if (busy()) return;
      overlay.setAttribute('aria-busy', 'true');
      try {
        const done = await action();
        overlay.removeAttribute('aria-busy');
        if (done && overlay.isConnected) close();
      } catch (error) {
        overlay.removeAttribute('aria-busy');
        showMsg('importer-dialog-msg', (error as Error).message, false);
      }
    };
    const submit = () => {
      if (save.disabled) return;
      void run(async () => {
        const mapping = readSnapshotMappingFields(overlay, opts.accounts(), opts.type);
        await opts.onSave(mapping, save);
        return true;
      });
    };

    openDialogShell(_dialog, {
      overlay,
      onDismiss: close,
      onCancel: close,
      onSubmit: submit,
      cancelSelector: '.js-importer-cancel',
      submitSelector: '.js-importer-save',
      initialFocusSelector: 'select',
      confirmDiscard,
    });
    const reset = overlay.querySelector<HTMLButtonElement>('.js-importer-reset');
    reset?.addEventListener('click', () => void run(() => opts.onReset(reset)));
  });
}
