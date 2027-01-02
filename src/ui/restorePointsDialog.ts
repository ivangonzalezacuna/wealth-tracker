import { t } from '../i18n';
import { createDialogController, openDialogShell } from './modalShell';
import { whenOverlayHistorySettled } from './overlayHistory';

const _dialog = createDialogController(false, { overlaySelector: '.points-dialog-overlay' });

type PickPoint = (id: string, row: HTMLElement, opened: () => Promise<boolean>) => void;

export function restorePointsDialog(listHtml: string, onRestore: PickPoint): void {
  let closed = false;
  _dialog.begin(() => (closed = true));
  const overlay = document.createElement('div');
  overlay.className = 'dialog-overlay points-dialog-overlay';
  overlay.innerHTML = `
    <div class="dialog-card history-card" role="dialog" aria-modal="true" aria-labelledby="points-title">
      <div class="dialog-header"><div class="dialog-title" id="points-title">${t.settings.points.title}</div></div>
      <div class="dialog-body">${listHtml}</div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-sm btn-ghost js-points-close">${t.common.close}</button>
      </div>
    </div>`;
  overlay.addEventListener('click', (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.js-restore-point');
    if (!row?.dataset.point) return;
    // The list stays while the point is read, so the wait shows where the tap was.
    let left = false;
    onRestore(row.dataset.point, row, async () => {
      if (left) return true;
      if (closed) return false;
      left = true;
      _dialog.dismiss(false);
      await whenOverlayHistorySettled();
      return true;
    });
  });
  openDialogShell(_dialog, {
    overlay,
    onDismiss: () => _dialog.dismiss(false),
    onCancel: () => _dialog.dismiss(false),
    cancelSelector: '.js-points-close',
    initialFocusSelector: '.js-points-close',
  });
}
