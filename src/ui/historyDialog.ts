import { t } from '../i18n';
import type { ChangeArea } from '../model/configChanges';
import { historyTableHtml, type HistoryItem } from '../views/settings/history';
import { bindChipGroup, chipButtonsHtml, chipGroupHtml } from './filterBar';
import { createDialogController, openDialogShell } from './modalShell';

const AREAS: ChangeArea[] = ['Accounts', 'Holdings', 'Planning', 'Backup', 'Other'];

const _dialog = createDialogController(false, { overlaySelector: '.history-dialog-overlay' });

export function historyDialog(items: HistoryItem[]): void {
  _dialog.begin(() => {});

  const filters = [
    'All',
    ...AREAS.filter((area) => area !== 'Other' || items.some((item) => item.area === area)),
  ];
  const chips = (value: string) => ({
    attr: 'area',
    ariaLabel: t.settings.history.filterLabel,
    chips: filters.map((name) => ({ value: name, label: t.settings.history.areas[name] })),
    value,
  });
  const overlay = document.createElement('div');
  overlay.className = 'dialog-overlay history-dialog-overlay';
  overlay.innerHTML = `
    <div class="dialog-card history-card" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <div class="dialog-header"><div class="dialog-title" id="history-title">${t.settings.history.title}</div></div>
      <div class="history-filters">${chipGroupHtml(chips('All'))}</div>
      <div class="dialog-body"><div class="js-history-rows"></div></div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-sm btn-ghost js-history-close">${t.common.close}</button>
      </div>
    </div>`;

  const rows = overlay.querySelector<HTMLElement>('.js-history-rows')!;
  const show = (area: string): void => {
    const shown = area === 'All' ? items : items.filter((item) => item.area === area);
    rows.innerHTML = shown.length
      ? historyTableHtml(shown, true)
      : `<p class="note">${t.settings.history.noneInArea}</p>`;
  };
  show('All');

  const bar = overlay.querySelector<HTMLElement>('.history-filters')!;
  bindChipGroup(bar, 'area', (area) => {
    bar.querySelector('.filter-chips')!.innerHTML = chipButtonsHtml(chips(area));
    show(area);
  });

  openDialogShell(_dialog, {
    overlay,
    onDismiss: () => _dialog.dismiss(false),
    onCancel: () => _dialog.dismiss(false),
    cancelSelector: '.js-history-close',
    initialFocusSelector: '.js-history-close',
  });
}
