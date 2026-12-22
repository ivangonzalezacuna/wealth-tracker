import type { ChangeArea } from '../model/configChanges';
import { historyTableHtml, type HistoryItem } from '../views/settings/history';
import { createDialogController, openDialogShell } from './modalShell';

const AREAS: ChangeArea[] = ['Accounts', 'Holdings', 'Planning', 'Backup', 'Other'];

const _dialog = createDialogController(false, { overlaySelector: '.history-dialog-overlay' });

export function historyDialog(items: HistoryItem[]): void {
  _dialog.begin(() => {});

  // "Other" is offered only when something falls under it.
  const filters = [
    'All',
    ...AREAS.filter((area) => area !== 'Other' || items.some((item) => item.area === area)),
  ];
  const overlay = document.createElement('div');
  overlay.className = 'dialog-overlay history-dialog-overlay';
  overlay.innerHTML = `
    <div class="dialog-card history-card" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <div class="dialog-title" id="history-title">Change history</div>
      <div class="range-toggle segmented filter-chips history-filters" role="group" aria-label="Filter changes">
        ${filters
          .map(
            (name, i) =>
              `<button type="button" class="btn btn-sm btn-ghost${i ? '' : ' active'}" data-area="${name}" aria-pressed="${!i}">${name}</button>`,
          )
          .join('')}
      </div>
      <div class="js-history-rows"></div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-sm btn-ghost js-history-close">Close</button>
      </div>
    </div>`;

  const rows = overlay.querySelector<HTMLElement>('.js-history-rows')!;
  const show = (area: string): void => {
    const shown = area === 'All' ? items : items.filter((item) => item.area === area);
    rows.innerHTML = shown.length
      ? historyTableHtml(shown, true)
      : '<p class="note">No changes in this area.</p>';
  };
  show('All');

  overlay.querySelector('.history-filters')!.addEventListener('click', (event) => {
    const chip = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-area]');
    if (!chip) return;
    for (const other of overlay.querySelectorAll<HTMLButtonElement>('[data-area]')) {
      other.classList.toggle('active', other === chip);
      other.setAttribute('aria-pressed', String(other === chip));
    }
    show(chip.dataset.area!);
  });

  openDialogShell(_dialog, {
    overlay,
    onDismiss: () => _dialog.dismiss(false),
    onCancel: () => _dialog.dismiss(false),
    cancelSelector: '.js-history-close',
    initialFocusSelector: '.js-history-close',
  });
}
