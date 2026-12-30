import { t } from '../i18n';
import type { ConflictRow, PendingRow, ReviewRow } from '../sync/describe';
import type { Side } from '../sync/merge';
import { esc } from '../utils';
import { bindExportButton } from './exportButton';
import { createDialogController, openDialogShell } from './modalShell';

const _conflicts = createDialogController<Record<string, Side> | null>(null, {
  overlaySelector: '.review-overlay',
});
const _pending = createDialogController<boolean>(false, {
  overlaySelector: '.pending-overlay',
});

const MORE = () =>
  `<button type="button" class="review-more" aria-expanded="false" hidden>${t.compare.showFull}</button>`;
const value = (text: string): string => `<span class="review-text">${esc(text)}</span>`;

function nameHtml({ name, detail }: ReviewRow): string {
  const extra = detail ? ` <span class="review-detail">${esc(detail)}</span>` : '';
  return `<div class="review-name">${esc(name)}${extra}</div>`;
}

function grouped<T extends ReviewRow>(rows: T[], html: (row: T, index: number) => string): string {
  let group = '';
  return rows
    .map((row, index) => {
      const head = row.group === group ? '' : `<div class="review-group">${esc(row.group)}</div>`;
      group = row.group;
      return `${head}<div class="review-row">${html(row, index)}${MORE()}</div>`;
    })
    .join('');
}

/** Long text is clamped, so offer the rest wherever some is actually cut. */
function bindFullText(overlay: HTMLElement): void {
  for (const row of overlay.querySelectorAll<HTMLElement>('.review-row')) {
    const more = row.querySelector<HTMLButtonElement>('.review-more')!;
    more.hidden = ![...row.querySelectorAll('.review-text')].some(
      (el) => el.scrollHeight > el.clientHeight + 1,
    );
    more.addEventListener('click', () => {
      const open = row.classList.toggle('open');
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? t.compare.showLess : t.compare.showFull;
    });
  }
}

/** Resolves with a side per conflict, or null when left for later. */
export function conflictReviewDialog(
  rows: ConflictRow[],
  opts: {
    onExport: () => Promise<void>;
    keepsPoint?: boolean;
    notice?: string;
    applyLabel?: string;
    laterLabel?: string;
  },
): Promise<Record<string, Side> | null> {
  return new Promise((resolve) => {
    _conflicts.begin(resolve);
    const r = t.compare;
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay review-overlay';
    const head = (side: Side, label: string) =>
      `<button type="button" class="review-side js-keep-all" data-side="${side}" aria-pressed="false">${label}<small>${r.keepAll}</small></button>`;
    const choice = (index: number, side: Side, label: string, text: string) =>
      `<button type="button" class="review-value" data-index="${index}" data-side="${side}" aria-pressed="false" aria-label="${esc(`${label}: ${text}`)}">${value(text)}</button>`;
    overlay.innerHTML = `
      <div class="dialog-card review-card" tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="review-title" aria-describedby="review-hint">
        <div class="dialog-header">
          <div class="dialog-title" id="review-title">${r.title(rows.length)}</div>
          <p class="review-hint" id="review-hint">${opts.notice ?? r.hint}</p>
        </div>
        <div class="review-scroll">
          <div class="review-columns">
            <span>${r.item}</span><span>${r.wasHeading}</span>
            ${head('local', r.thisDevice)}${head('cloud', r.drive)}
          </div>
          ${grouped(
            rows,
            (row, i) => `<div class="review-pair">
              <div class="review-line">${nameHtml(row)}<span class="review-was"><span class="review-was-label">${r.was} </span>${esc(row.was)}</span></div>
              ${choice(i, 'local', r.thisDevice, row.local)}${choice(i, 'cloud', r.drive, row.cloud)}
            </div>`,
          )}
        </div>
        <div class="choice-export">
          <button type="button" class="btn btn-sm btn-ghost js-export">${r.export}</button>
          <span class="js-export-status" role="status"></span>
        </div>
        ${opts.keepsPoint ? `<p class="note">${r.keptFirst}</p>` : ''}
        <div class="dialog-actions">
          <span class="review-count" role="status"></span>
          <button type="button" class="btn btn-sm btn-ghost js-review-later">${opts.laterLabel ?? r.later}</button>
          <button type="button" class="btn btn-sm btn-primary js-review-apply" disabled>${opts.applyLabel ?? r.apply}</button>
        </div>
      </div>`;

    const chosen: (Side | undefined)[] = rows.map(() => undefined);
    const apply = overlay.querySelector<HTMLButtonElement>('.js-review-apply')!;
    const values = [...overlay.querySelectorAll<HTMLButtonElement>('.review-value')];
    const heads = [...overlay.querySelectorAll<HTMLButtonElement>('.js-keep-all')];
    const paint = (): void => {
      for (const el of values) {
        el.setAttribute(
          'aria-pressed',
          String(chosen[Number(el.dataset.index)] === el.dataset.side),
        );
      }
      for (const el of heads) {
        el.setAttribute('aria-pressed', String(chosen.every((side) => side === el.dataset.side)));
      }
      const done = chosen.filter(Boolean).length;
      overlay.querySelector('.review-count')!.textContent = r.chosen(done, rows.length);
      apply.disabled = done < rows.length;
    };
    for (const el of values) {
      el.addEventListener('click', () => {
        chosen[Number(el.dataset.index)] = el.dataset.side as Side;
        paint();
      });
    }
    for (const el of heads) {
      el.addEventListener('click', () => {
        chosen.fill(el.dataset.side as Side);
        paint();
      });
    }
    bindExportButton(overlay, opts.onExport);
    openDialogShell(_conflicts, {
      overlay,
      onDismiss: () => _conflicts.dismiss(null),
      onCancel: () => _conflicts.dismiss(null),
      onSubmit: () => {
        if (!apply.disabled) {
          _conflicts.dismiss(Object.fromEntries(rows.map((row, i) => [row.id, chosen[i]!])));
        }
      },
      cancelSelector: '.js-review-later',
      submitSelector: '.js-review-apply',
      initialFocusSelector: '.review-card',
    });
    paint();
    bindFullText(overlay);
  });
}

/** Resolves true when the person asks to sync. */
export function pendingChangesDialog(
  rows: PendingRow[],
  syncLabel: string | null,
): Promise<boolean> {
  return new Promise((resolve) => {
    _pending.begin(resolve);
    const r = t.compare;
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay pending-overlay';
    overlay.innerHTML = `
      <div class="dialog-card review-card" role="dialog" aria-modal="true" aria-labelledby="pending-title">
        <div class="dialog-header">
          <div class="dialog-title" id="pending-title">${r.pendingTitle(rows.length)}</div>
          <p class="review-hint">${rows.length ? r.pendingHint : r.pendingNone}</p>
        </div>
        <div class="review-scroll">
          ${grouped(
            rows,
            (row) => `<div class="review-change">${nameHtml(row)}
              <div class="review-change-values"><s class="review-was">${value(row.was)}</s><b>${value(row.now)}</b></div>
            </div>`,
          )}
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-sm btn-ghost js-pending-close">${t.common.close}</button>
          ${syncLabel ? `<button type="button" class="btn btn-sm btn-primary js-pending-sync">${esc(syncLabel)}</button>` : ''}
        </div>
      </div>`;
    openDialogShell(_pending, {
      overlay,
      onDismiss: () => _pending.dismiss(false),
      onCancel: () => _pending.dismiss(false),
      onSubmit: () => _pending.dismiss(true),
      cancelSelector: '.js-pending-close',
      submitSelector: '.js-pending-sync',
      initialFocusSelector: '.js-pending-close',
    });
    bindFullText(overlay);
  });
}
