import { t } from '../i18n';
/** An export action inside a dialog: the dialog stays open and reports the outcome below it. */
export function bindExportButton(
  overlay: HTMLElement,
  onExport: () => Promise<void>,
  onExported?: () => void,
): void {
  const button = overlay.querySelector<HTMLButtonElement>('.js-export');
  const status = overlay.querySelector<HTMLElement>('.js-export-status');
  if (!button || !status) return;
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = t.dialogs.exporting;
    try {
      await onExport();
      status.textContent = t.dialogs.backupDownloaded;
      onExported?.();
    } catch (error) {
      status.textContent = t.misc.exportFailed(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      button.disabled = false;
    }
  });
}
