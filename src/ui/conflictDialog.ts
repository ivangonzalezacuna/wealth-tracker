import { formatDateTime, formatMonth } from '../dateFormat';
import type { DbSummary } from '../db';
import { fmtEur2 } from '../utils';
import { t } from '../i18n';
import { bindExportButton } from './exportButton';
import { createDialogController, openDialogShell } from './modalShell';

export type ConflictChoice = 'keep-local' | 'keep-cloud';

interface ConflictDialogOptions {
  localIsEmpty: boolean;
  cloudModifiedTime: string;
  lastSyncedAt: string | null;
  lastLocalChangeAt: string | null;
  selected?: ConflictChoice;
  onExport: () => Promise<void>;
  summaries: Record<'local' | 'cloud', Promise<DbSummary | null>>;
}

const KEEP_LABELS: Record<ConflictChoice, string> = {
  'keep-local': t.dialogs.conflict.keepLocal,
  'keep-cloud': t.dialogs.conflict.keepCloud,
};

const _dialog = createDialogController<ConflictChoice | 'cancel'>('cancel', {
  overlaySelector: '.conflict-overlay',
});

const when = (iso: string | null): string => (iso ? formatDateTime(new Date(iso)) : '');

function summaryHtml({ month, netWorth, snapshots, transactions }: DbSummary): string {
  const counts = t.dialogs.conflict.counts(snapshots, transactions);
  const total = month
    ? `<b>${fmtEur2(netWorth)}</b><span>${t.dialogs.conflict.netWorth(formatMonth(month))}</span>`
    : '';
  return `${total}<span>${counts}</span>`;
}

function choiceCard(choice: ConflictChoice, title: string, lines: string[], disabled = false) {
  return `<button type="button" class="conflict-choice js-conflict-${choice}" data-choice="${choice}" aria-pressed="false"${disabled ? ' disabled' : ''}>
    <strong>${title}</strong><span class="conflict-summary"></span>${lines.map((line) => `<span>${line}</span>`).join('')}
  </button>`;
}

export function conflictDialog(opts: ConflictDialogOptions): Promise<ConflictChoice | 'cancel'> {
  return new Promise((resolve) => {
    _dialog.begin(resolve);

    const body = opts.lastSyncedAt
      ? t.dialogs.conflict.bothSince(when(opts.lastSyncedAt))
      : t.dialogs.conflict.both;
    const changed = (iso: string | null) =>
      iso ? t.dialogs.conflict.changed(when(iso)) : t.dialogs.conflict.unknownTime;
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay conflict-overlay';
    overlay.innerHTML = `
      <div class="dialog-card dialog-sm" tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" aria-describedby="conflict-body">
        <div class="dialog-header"><div class="dialog-title" id="conflict-title">${t.dialogs.conflict.title}</div></div>
        <div class="dialog-body">
        <p class="confirm-body" id="conflict-body">${body}</p>
        <div class="conflict-choices">
          ${choiceCard(
            'keep-local',
            t.dialogs.conflict.thisDevice,
            [
              changed(opts.lastLocalChangeAt),
              opts.localIsEmpty
                ? t.dialogs.conflict.nothingToUpload
                : t.dialogs.conflict.overwrites,
            ],
            opts.localIsEmpty,
          )}
          ${choiceCard('keep-cloud', 'Google Drive', [changed(opts.cloudModifiedTime), t.dialogs.conflict.replaces])}
        </div>
        <div class="choice-export">
          <button type="button" class="btn btn-sm btn-ghost js-export">${t.dialogs.conflict.export}</button>
          <span class="js-export-status" role="status">${t.dialogs.conflict.safety}</span>
        </div>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-sm btn-ghost js-conflict-cancel">${t.dialogs.conflict.later}</button>
          <button type="button" class="btn btn-sm btn-primary js-conflict-ok" disabled>${t.dialogs.conflict.choose}</button>
        </div>
      </div>`;

    const submit = overlay.querySelector<HTMLButtonElement>('.js-conflict-ok')!;
    const cards = [...overlay.querySelectorAll<HTMLButtonElement>('.conflict-choice')];
    let selected: ConflictChoice | null = null;
    const select = (choice: ConflictChoice): void => {
      selected = choice;
      for (const card of cards) {
        card.setAttribute('aria-pressed', String(card.dataset.choice === choice));
      }
      submit.disabled = false;
      submit.textContent = KEEP_LABELS[choice];
    };
    for (const card of cards) {
      card.addEventListener('click', () => select(card.dataset.choice as ConflictChoice));
    }
    if (opts.selected) select(opts.selected);

    const show = async (choice: ConflictChoice, summary: Promise<DbSummary | null>) => {
      const data = await summary;
      const slot = overlay.querySelector(`.js-conflict-${choice} .conflict-summary`)!;
      if (data) slot.innerHTML = summaryHtml(data);
      else if (choice === 'keep-cloud') slot.textContent = t.dialogs.conflict.unreadable;
    };
    void show('keep-local', opts.summaries.local);
    void show('keep-cloud', opts.summaries.cloud);

    bindExportButton(overlay, opts.onExport);
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dialog.dismiss('cancel'),
      onCancel: () => _dialog.dismiss('cancel'),
      onSubmit: () => {
        if (selected) _dialog.dismiss(selected);
      },
      cancelSelector: '.js-conflict-cancel',
      submitSelector: '.js-conflict-ok',
      initialFocusSelector: '.dialog-card',
    });
  });
}
