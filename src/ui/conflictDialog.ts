import { formatEnglishDateTime, formatEnglishMonth } from '../dateFormat';
import type { DbSummary } from '../db';
import { fmtEur2, plural } from '../utils';
import { bindExportButton } from './exportButton';
import { createDialogController, DIALOG_BUTTON_FOCUSABLES, openDialogShell } from './modalShell';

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
  'keep-local': 'Keep this device',
  'keep-cloud': 'Keep Drive copy',
};

const _dialog = createDialogController<ConflictChoice | 'cancel'>('cancel', {
  overlaySelector: '.conflict-overlay',
});

const when = (iso: string | null): string => (iso ? formatEnglishDateTime(new Date(iso)) : '');

function summaryHtml({ month, netWorth, snapshots, transactions }: DbSummary): string {
  const counts = `${plural(snapshots, 'snapshot')} · ${plural(transactions, 'transaction')}`;
  const total = month
    ? `<b>${fmtEur2(netWorth)}</b><span>Net worth ${formatEnglishMonth(month)}</span>`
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

    const since = opts.lastSyncedAt ? ` since the last sync (${when(opts.lastSyncedAt)})` : '';
    const changed = (iso: string | null) => (iso ? `Changed ${when(iso)}` : 'Change time unknown');
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay conflict-overlay';
    overlay.innerHTML = `
      <div class="dialog-card choice-card" role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" aria-describedby="conflict-body">
        <div class="dialog-title" id="conflict-title">Which copy do you want to keep?</div>
        <p class="conflict-body" id="conflict-body">This device and Google Drive both changed${since}. Sync is paused until you choose.</p>
        <div class="conflict-choices">
          ${choiceCard(
            'keep-local',
            'This device',
            [
              changed(opts.lastLocalChangeAt),
              opts.localIsEmpty ? 'Nothing to upload: no data here' : 'Overwrites the Drive copy',
            ],
            opts.localIsEmpty,
          )}
          ${choiceCard('keep-cloud', 'Google Drive', [changed(opts.cloudModifiedTime), 'Replaces data on this device'])}
        </div>
        <div class="choice-export">
          <button type="button" class="btn btn-sm btn-outline js-export">Export backup</button>
          <span class="js-export-status" role="status">Keep a safety copy of this device first.</span>
        </div>
        <div class="dialog-actions choice-actions">
          <button type="button" class="btn btn-sm btn-ghost js-conflict-cancel">Decide later</button>
          <button type="button" class="btn btn-sm btn-primary js-conflict-ok" disabled>Choose a copy</button>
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
      else if (choice === 'keep-cloud') slot.textContent = 'Could not read this copy';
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
      focusablesSelector: DIALOG_BUTTON_FOCUSABLES,
      initialFocusSelector: '.js-export',
    });
  });
}
