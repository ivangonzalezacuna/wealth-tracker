import { t } from '../i18n';
export function exportRowHtml(label: string): string {
  return `<div class="choice-export">
          <button type="button" class="btn btn-sm btn-ghost js-export">${label}</button>
          <span class="js-export-status" role="status"></span>
        </div>`;
}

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
