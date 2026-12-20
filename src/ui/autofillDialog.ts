import { esc } from '../utils';
import { isValidShortName, SHORT_NAME_HINT } from '../model/holdings';
import type { Proposal } from '../model/holdingsAutofill';
import { KINDS } from '../model/holdingKinds';
import type { HoldingDetails } from '../types';
import { createDialogController, openDialogShell } from './modalShell';
import { confirmDiscard } from './discardDialog';

type AutofillRow = Proposal & {
  shortName: string;
  details: HoldingDetails;
};

const _dialog = createDialogController<AutofillRow[] | null>(null, {
  overlaySelector: '.af-overlay',
});

const badge = (active: boolean) =>
  `<span class="badge ${active ? 'b-active' : 'b-closed'}">${active ? 'Active' : 'Closed'}</span>`;

export function autofillDialog(rows: AutofillRow[], names: string[]) {
  const existing = names.map((n) => n.toLowerCase());
  return new Promise<AutofillRow[] | null>((resolve) => {
    _dialog.begin(resolve);
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay af-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'af-title');
    overlay.innerHTML = `
      <div class="dialog-card af-card" tabindex="-1">
        <div class="dialog-title" id="af-title">Add from transactions</div>
        <div class="af-toolbar">
          <span class="log-panel-meta">${rows.length} not listed · ${existing.length} listed, unchanged</span>
          <button type="button" class="btn btn-ghost btn-sm js-af-all">Select all</button>
          <button type="button" class="btn btn-ghost btn-sm js-af-none">Clear</button>
        </div>
        <p class="note af-hint">Select a status to switch it, or a row to rename it.</p>
        <div class="af-head" aria-hidden="true"><span></span><span>Name</span><span>Short name</span><span>Position</span><span>Status</span></div>
        <ul class="af-list">${rows
          .map(
            (r, i) => `
          <li class="af-row" data-i="${i}">
            <input type="checkbox" class="af-check" ${r.selected ? 'checked' : ''} aria-label="Add ${esc(r.name || r.isin)}">
            <button type="button" class="af-summary" aria-expanded="false" aria-controls="af-edit-${i}">
              <span class="af-name">${esc(r.name || r.isin)}<small>${esc(r.isin)} · ${esc(KINDS[r.details.kind].label)}</small></span>
              <span class="af-short-text">${esc(r.shortName)}</span>
              <span class="af-reason">${esc(r.reason)}</span>
            </button>
            <label class="af-status">
              <input type="checkbox" class="af-active" ${r.active ? 'checked' : ''} aria-label="${esc(r.name || r.isin)} is active">
              ${badge(r.active)}
            </label>
            <div class="af-edit" id="af-edit-${i}" hidden>
              <input type="text" class="form-input form-input-sm af-short" maxlength="10" value="${esc(r.shortName)}" aria-label="Short name for ${esc(r.isin)}">
              <span class="dialog-error dialog-error-compact af-err" role="status"></span>
            </div>
          </li>`,
          )
          .join('')}</ul>
        <div class="dialog-actions af-actions">
          <b class="af-count"></b>
          <button type="button" class="btn btn-sm btn-ghost js-af-cancel">Cancel</button>
          <button type="button" class="btn btn-sm btn-primary js-af-ok"></button>
        </div>
      </div>`;
    const items = [...overlay.querySelectorAll<HTMLElement>('.af-row')];
    const ok = overlay.querySelector<HTMLButtonElement>('.js-af-ok')!;
    const q = <T extends Element = HTMLElement>(el: Element, sel: string) =>
      el.querySelector<T>(sel)!;
    const open = (li: HTMLElement, show: boolean) => {
      q(li, '.af-edit').hidden = !show;
      q(li, '.af-summary').setAttribute('aria-expanded', String(show));
    };
    const check = () => {
      let count = 0;
      let bad = 0;
      const seen = new Set(existing);
      for (const li of items) {
        const on = q<HTMLInputElement>(li, '.af-check').checked;
        const name = q<HTMLInputElement>(li, '.af-short').value.trim();
        let error = '';
        if (on && !isValidShortName(name)) error = SHORT_NAME_HINT;
        else if (on && seen.has(name.toLowerCase())) error = 'This short name is already used.';
        if (on) seen.add(name.toLowerCase());
        q(li, '.af-err').textContent = error;
        q(li, '.af-short-text').textContent = name;
        li.classList.toggle('is-off', !on);
        if (error) open(li, true);
        if (on) count++;
        if (error) bad++;
      }
      overlay.querySelector('.af-count')!.textContent = `${count} selected`;
      ok.textContent = count ? `Add ${count} to draft` : 'Add to draft';
      ok.disabled = !count || !!bad;
    };
    overlay.addEventListener('input', check);
    overlay.addEventListener('click', (e) => {
      const t = e.target as Element;
      const li = t.closest<HTMLElement>('.af-row');
      const all = t.closest('.js-af-all');
      if (all || t.closest('.js-af-none')) {
        for (const item of items) q<HTMLInputElement>(item, '.af-check').checked = !!all;
        check();
      } else if (li && t.closest('.af-summary')) {
        const show = !!q(li, '.af-edit').hidden;
        for (const item of items) if (!q(item, '.af-err').textContent) open(item, false);
        open(li, show || !!q(li, '.af-err').textContent);
      }
    });
    overlay.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.matches('.af-active')) box.nextElementSibling!.outerHTML = badge(box.checked);
    });
    const submit = () => {
      if (ok.disabled) return;
      _dialog.dismiss(
        items.flatMap((li, i) =>
          q<HTMLInputElement>(li, '.af-check').checked
            ? [
                {
                  ...rows[i],
                  shortName: q<HTMLInputElement>(li, '.af-short').value.trim(),
                  active: q<HTMLInputElement>(li, '.af-active').checked,
                },
              ]
            : [],
        ),
      );
    };
    check();
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dialog.dismiss(null),
      onCancel: () => _dialog.dismiss(null),
      onSubmit: submit,
      cancelSelector: '.js-af-cancel',
      confirmDiscard,
      submitSelector: '.js-af-ok',
      initialFocusSelector: '.js-af-cancel',
    });
    // Cancel is hidden on narrow screens; focus must not stay on the page behind.
    if (!overlay.contains(document.activeElement)) q(overlay, '.af-card').focus();
  });
}
