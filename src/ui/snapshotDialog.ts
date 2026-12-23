import {
  formatNumberInput,
  numberError,
  numberKey,
  parseNumberInput,
  UNCLEAR_NUMBER,
} from '../number';
import { DEFAULT_ITEM_COLOR } from '../colors';
import { normalizeSnapshotReview, type SnapshotReviewResult } from '../model/snapshotFx';
import { isValidISIN, normalizeISIN } from '../model/isin';
import { isAccountClosedInMonth } from '../model/accounts';
import {
  positionKey,
  parsePositionKey,
  validateSnapshotPositions,
  accountsWithStaleEtfValues,
} from '../model/snapshotPositions';
import { attachCombobox, type ComboboxHandle } from './combobox';
import { infoTip, attachInfoTips } from './infoTip';
import { attachEtfPopovers } from './etfPopover';
import { fmtDay, currentMonth, fmtEur2, fmtMoney2, fmtMon, safeColor, esc, plural } from '../utils';
import { lastLoggableMonth, shiftMonth } from '../model/monthCalendar';
import type { Account, Holding, PortfolioData, Snapshot } from '../types';
import { mountSnapshotImport } from './snapshotImportPanel';
import { validateStatementMonth } from '../import/snapshotDraft';
import { DELETE_ICON, ROW_DISCLOSURE_ICON } from '../views/icons';
import { ACCOUNT_TYPES, shortAccountType } from '../model/accountTypes';
import { chipButtonsHtml } from './filterBar';
import type { SnapshotMapping } from '../import/snapshotMapping';
import { trackSnapshotFieldStatus, type SnapshotFieldStatus } from './snapshotFieldStatus';
import {
  createSnapshotImportDraft,
  importReviews,
  importReviewSummary,
} from './snapshotImportDraft';
import { renderSnapshotReviewList } from './snapshotReview';
import { ratesHtml } from './snapshotRates';
import {
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { currencyUnit, suffixed } from './dialogParts';
import { confirmDiscard } from './discardDialog';

let _activeOpts: SnapshotDialogOptions | null = null;
let _reviewed: Snapshot | null = null;
let _busy = false;
let _saving = false;
let _disposeImport: (() => void) | undefined;
let _comboboxes: ComboboxHandle[] = [];
const _representedEtfKeys = new WeakMap<HTMLElement, Set<string>>();
const _fieldStatuses = new WeakMap<HTMLElement, () => Map<string, SnapshotFieldStatus>>();
/** Set while an arrow switches months: the direction to focus in the next dialog. */
let _steppedBy = 0;
const _dialog = createDialogController<Snapshot | null>(null, {
  overlaySelector: '.snap-dialog-overlay',
  reset: () => {
    _disposeImport?.();
    _disposeImport = undefined;
    for (const combo of _comboboxes) combo.close();
    _comboboxes = [];
    _activeOpts = null;
    _reviewed = null;
    _busy = false;
    _saving = false;
  },
});

export interface SnapshotDialogOptions {
  existing?: Snapshot;
  accounts: Account[];
  holdings: PortfolioData['etfs'];
  configHoldings?: Holding[];
  prefill?: Snapshot;
  mode?: 'add' | 'edit';
  existingMonths?: string[];
  /** First saved month per account key, to set aside accounts that did not exist yet. */
  firstMonths?: Record<string, string>;
  /** Choosing another month opens that month instead. */
  onSwitchMonth?: (month: string) => void;
  copiedFromMonth?: string;
  /** The saved month before this one, to point out likely typos. */
  previousFor?: (date: string) => Snapshot | undefined;
  importAccounts?: () => Account[];
  importMapping?: (type: string) => SnapshotMapping | undefined;
  onSaveImportMapping?: (type: string, mapping: SnapshotMapping) => Promise<void>;
  onReview?: (draft: Snapshot, currencies: Record<string, string>) => Promise<SnapshotReviewResult>;
  /** Return false when persistence was rejected; the review stays open for retry. */
  onSave?: (snapshot: Snapshot) => Promise<boolean | 'cancelled'>;
  onFxPrefetchMonth?: (yearMonth: string) => Promise<SnapshotDialogFxPrefetchResult>;
}

export interface SnapshotDialogFxPrefetchResult {
  needed: boolean;
  disabled: boolean;
  attempted: number;
  resolved: number;
  failed: number;
  /** Resolved rates keyed by base currency (base → rate to the reporting currency). */
  rates: Record<string, number>;
}

export function snapshotDialog(opts: SnapshotDialogOptions): Promise<Snapshot | null> {
  return new Promise<Snapshot | null>((resolve) => {
    // Opening over another month swaps the content in place, keeping the scroll position.
    const open = _dialog.overlay();
    const scrollTop = open?.querySelector('.dialog-card')?.scrollTop ?? 0;
    open?.querySelector('.info-tip')?.dispatchEvent(new Event('blur'));
    _dialog.begin(resolve);
    _activeOpts = opts;
    const accounts = _getDialogAccounts(opts.accounts);
    const primary = accounts.find((acct) => acct.showEtfBreakdown);
    let importBusy = false;
    const draft = opts.existing || opts.prefill;
    const mode = opts.mode || (opts.existing ? 'edit' : 'add');
    const title = mode === 'edit' && draft ? 'Edit snapshot' : 'Add snapshot';

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay snap-dialog-overlay';
    overlay.classList.toggle('is-swapped', !!open);
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'snap-dialog-title');
    overlay.innerHTML = `
      <div class="dialog-card snap-dialog-card">
        <div class="dialog-header snapd-header">
          <div class="dialog-title" id="snap-dialog-title">${title}</div>
          <div class="snapd-months">
            <button type="button" class="btn btn-ghost btn-sm month-strip-nav" data-month-step="-1" aria-label="Previous month">‹</button>
            <span class="snapd-month">
              <span class="btn btn-ghost btn-sm" aria-hidden="true"></span>
              <input type="month" id="snapd-date" class="form-input" aria-label="Month"
                value="${esc(draft?.date || lastLoggableMonth())}" max="${lastLoggableMonth()}" aria-describedby="snapd-month-note snapd-date-err">
            </span>
            <button type="button" class="btn btn-ghost btn-sm month-strip-nav" data-month-step="1" aria-label="Next month">›</button>
          </div>
          <span class="dialog-error dialog-error-compact" id="snapd-date-err"></span>
        </div>
        <div class="dialog-fields dialog-fields-relaxed">
          ${opts.accounts.length ? '<aside class="snapd-live" aria-label="Summary of this snapshot"></aside>' : ''}
          <div class="note snapd-field-note${opts.accounts.length ? ' sr-only' : ''}" id="snapd-month-note"></div>
          <div class="snap-pdf-import"></div>
          ${_fxRowHtml(
            accounts.some((a) => a.currency !== 'EUR'),
            !!draft,
            !!opts.onFxPrefetchMonth,
          )}
          ${_renderAccountFields(opts.accounts, opts.holdings, opts.configHoldings || [], draft)}
          <div class="dialog-field" id="snapd-notes-field">
            <label class="form-label" for="snapd-notes">Notes (optional)</label>
            <input type="text" id="snapd-notes" class="form-input"
              value="${esc(draft?.notes || '')}" placeholder="e.g. catch-up done, got raise...">
          </div>
          <div class="dialog-error" id="snapd-review-err" role="alert"></div>
        </div>
        <div class="snapd-review" hidden tabindex="-1"></div>
        <div class="dialog-error snapd-save-error" id="snapd-save-err" role="alert" tabindex="-1" hidden></div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-snapd-cancel">Cancel</button>
          <button class="btn btn-sm btn-ghost js-snapd-back" hidden>Back to edit</button>
          <button class="btn btn-sm btn-primary js-snapd-submit">Review</button>
        </div>
      </div>`;

    _representedEtfKeys.set(
      overlay,
      new Set(
        Array.from(overlay.querySelectorAll<HTMLInputElement>('[data-etf-isin]')).map((input) =>
          positionKey(input.dataset.acctKey!, input.dataset.etfIsin!),
        ),
      ),
    );
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(null),
      onCancel: () => _dismiss(null),
      onSubmit: () => {
        if (!importBusy) void _submit();
      },
      cancelSelector: '.js-snapd-cancel',
      confirmDiscard,
      submitSelector: '.js-snapd-submit',
      initialFocusSelector: '#snapd-date',
    });
    if (scrollTop) overlay.querySelector('.dialog-card')!.scrollTop = scrollTop;
    attachInfoTips(overlay);
    attachEtfPopovers(overlay, 'data-pop-isin');
    overlay.querySelector('.js-snapd-back')?.addEventListener('click', () => {
      if (_saving) return;
      _reviewed = null;
      (overlay.querySelector('#snapd-save-err') as HTMLElement).hidden = true;
      (overlay.querySelector('.dialog-fields') as HTMLElement).hidden = false;
      (overlay.querySelector('.dialog-header') as HTMLElement).hidden = false;
      (overlay.querySelector('.snapd-review') as HTMLElement).hidden = true;
      (overlay.querySelector('.js-snapd-back') as HTMLElement).hidden = true;
      (overlay.querySelector('.js-snapd-submit') as HTMLElement).textContent = 'Review';
      (overlay.querySelector('#snapd-date') as HTMLElement).focus();
    });
    /** Set by anything that reopening on another month would lose. */
    let typed = false;
    overlay.addEventListener('click', (e) => {
      const remove = (e.target as HTMLElement).closest('.js-snapd-remove') as HTMLElement | null;
      if (remove) {
        const row = remove.closest('.snap-etf-extra')!;
        const key = remove.dataset.acctKey || '';
        const group = row.parentElement!;
        const rows = Array.from(group.querySelectorAll('.snap-etf-extra'));
        const next = rows[rows.indexOf(row) + 1] || rows[rows.indexOf(row) - 1];
        row.remove();
        typed = true;
        updateCrossAccountCues();
        _updateRecon(key);
        (
          next?.querySelector<HTMLElement>('[data-extra-isin], [data-etf-isin]') ||
          overlay.querySelector<HTMLElement>(
            `.js-snapd-extra[data-acct-key="${key}"]:not([hidden]), [data-add-existing][data-acct-key="${key}"]`,
          )
        )?.focus();
        return;
      }
      const add = (e.target as HTMLElement).closest<HTMLElement>('.js-snapd-extra');
      if (add) {
        const search = add.nextElementSibling as HTMLElement;
        add.hidden = true;
        search.hidden = false;
        search.querySelector('input')!.focus();
        return;
      }
      const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-eur]');
      if (chip) {
        const box = overlay.querySelector<HTMLInputElement>('#snapd-eur')!;
        if (box.checked !== (chip.dataset.eur === '1')) box.click();
        return;
      }
      const step = (e.target as HTMLElement).closest<HTMLElement>('[data-month-step]');
      if (step) {
        if (!_busy) stepMonth(Number(step.dataset.monthStep));
        return;
      }
      const btn = (e.target as HTMLElement).closest('.snap-etf-toggle') as HTMLElement | null;
      if (!btn) return;
      const acctKey = btn.dataset.acctKey;
      if (!acctKey) return;
      _setSectionOpen(acctKey, btn.getAttribute('aria-expanded') !== 'true');
    });
    overlay.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      // An emptied field no longer stands for the amount it was converted from.
      if (!target.value.trim()) delete target.dataset.converted;
      if (target.dataset.pdfCurrency && !target.value.trim()) {
        delete target.dataset.pdfCurrency;
        delete target.dataset.pdfDate;
        target.removeAttribute('aria-description');
        updateUnits();
      }
      fieldStatus.refresh(target);
      _markUnreadable(overlay, target);
      updateCrossAccountCues();
      const acctKey = target.dataset.acctKey || target.dataset.accountKey || '';
      if (acctKey) _updateRecon(acctKey);
      const acctKeyForHint = target.dataset.accountKey || '';
      if (acctKeyForHint)
        _updateFxHint(
          overlay,
          acctKeyForHint,
          target.value,
          (overlay.querySelector('#snapd-eur') as HTMLInputElement | null)?.checked ? {} : fxRates,
        );
    });
    const fxStatusEl = overlay.querySelector('#snapd-fx-status') as HTMLElement | null;
    const prefetchCache = new Map<string, SnapshotDialogFxPrefetchResult>();
    let prefetchRequestSeq = 0;
    let fxRates: Record<string, number> = {};
    const fieldCurrency = (field: HTMLInputElement) =>
      field.dataset.currency ||
      accounts.find((a) => a.key === field.dataset.acctKey)?.currency ||
      primary?.currency ||
      'EUR';
    const updateCrossAccountCues = () => {
      const positions = Array.from(overlay.querySelectorAll<HTMLInputElement>('[data-etf-isin]'));
      const accountSets = new Map<string, Set<string>>();
      const rows = positions.map((input) => {
        const row = input.closest('.snap-etf-row')!;
        const isin = normalizeISIN(
          row.querySelector<HTMLInputElement>('[data-extra-isin]')?.value ||
            input.dataset.etfIsin ||
            '',
        );
        if (isin && input.value.trim()) {
          let ids = accountSets.get(isin);
          if (!ids) {
            ids = new Set();
            accountSets.set(isin, ids);
          }
          ids.add(input.dataset.acctKey!);
        }
        return { input, row, isin };
      });
      for (const { input, row, isin } of rows) {
        const ids = accountSets.get(isin);
        const others = (ids?.size || 0) - Number(!!ids?.has(input.dataset.acctKey!));
        let cue = row.querySelector<HTMLElement>('[data-cross-account]');
        if (!others) {
          cue?.remove();
          continue;
        }
        if (!cue) {
          cue = document.createElement('span');
          cue.className = 'info-tip snap-etf-shared';
          cue.tabIndex = 0;
          cue.dataset.crossAccount = '';
          (row.querySelector('.snap-etf-meta') || row).append(cue);
        }
        const labels = opts.accounts
          .filter(
            (account) =>
              ids?.has(account.id || account.key || '') &&
              (account.id || account.key) !== input.dataset.acctKey,
          )
          .map((account) => account.label)
          .join(', ');
        cue.textContent = `+${others}`;
        cue.dataset.tip = `Also recorded in: ${labels}`;
        cue.setAttribute('aria-label', cue.dataset.tip);
      }
      for (const account of opts.accounts) {
        const key = account.id || account.key;
        const count = overlay.querySelector(
          `.snap-etf-toggle[data-acct-key="${key}"] .snap-etf-count`,
        );
        const length = overlay.querySelectorAll(`#snapd-etf-section-${key} [data-etf-isin]`).length;
        if (count) count.textContent = plural(length, 'holding');
      }
      attachInfoTips(overlay);
      attachEtfPopovers(overlay, 'data-pop-isin');
    };
    const refreshEligibility = () => {
      const month = overlay.querySelector<HTMLInputElement>('#snapd-date')?.value || '';
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
      for (const account of opts.accounts) {
        const key = account.id || account.key || '';
        const closed = isAccountClosedInMonth(account, month);
        const total = overlay.querySelector<HTMLInputElement>(`#snapd-acc-${key}`);
        if (!total) continue;
        const wrapper = total.closest<HTMLElement>('.snap-dialog-account')!;
        if (closed && !total.value.trim()) total.value = '0';
        total.readOnly = closed && parseAmountStrict(total.value) === 0;
        const holdingInputs = Array.from(
          wrapper.querySelectorAll<HTMLInputElement>('[data-etf-isin]'),
        );
        for (const input of holdingInputs)
          input.readOnly = closed && (!input.value.trim() || parseAmountStrict(input.value) === 0);
        for (const control of wrapper.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
          '.js-snapd-extra, [data-add-existing], .combo-toggle',
        ))
          control.disabled = closed;
        const idle = total.readOnly && holdingInputs.every((input) => input.readOnly);
        const unopened =
          !closed && (opts.firstMonths?.[key] ?? '') > month && draft?.[key] === undefined;
        let note = wrapper.querySelector<HTMLElement>('[data-closed-note]');
        if (!note && closed) {
          note = document.createElement('p');
          note.className = 'note';
          note.dataset.closedNote = '';
          wrapper.prepend(note);
        }
        if (note) {
          const since = account.closedPeriods?.filter((p) => p.closedFromMonth <= month).at(-1);
          note.hidden = !closed;
          note.textContent = !idle
            ? 'Closed for this month · balance and holding values must be zero. Clear or move any retained nonzero values explicitly.'
            : `Closed ${fmtMon(since!.closedFromMonth)} · saved as 0`;
        }
        wrapper.classList.toggle('is-idle', idle);
        const toggle = wrapper.querySelector<HTMLButtonElement>('.snap-etf-toggle');
        if (toggle) toggle.disabled = idle;
        const target = idle
          ? overlay.querySelector('[data-fold="closed"] > div')!
          : unopened
            ? overlay.querySelector('[data-fold="unopened"] > div')!
            : overlay.querySelector(`[data-group="${wrapper.dataset.type}"]`)!;
        wrapper.toggleAttribute('data-unopened', unopened);
        if (wrapper.parentElement !== target) {
          // Keep the configured order inside whichever list the account moves to.
          const after = Array.from(
            target.querySelectorAll<HTMLElement>('.snap-dialog-account'),
          ).find((other) => Number(other.dataset.order) > Number(wrapper.dataset.order));
          target.insertBefore(wrapper, after ?? null);
        }
        if (unopened && total.value.trim()) wrapper.closest('details')!.open = true;
      }
      for (const fold of overlay.querySelectorAll<HTMLElement>('[data-fold]'))
        fold.querySelector('[data-fold-count]')!.textContent = String(
          fold.querySelectorAll('.snap-dialog-account').length,
        );
      fieldStatus.refresh();
    };
    const trackedStatus = trackSnapshotFieldStatus(
      overlay,
      draft,
      !opts.existing && mode !== 'edit' ? opts.copiedFromMonth : undefined,
      (input) =>
        input.dataset.pdfCurrency ||
        (overlay.querySelector<HTMLInputElement>('#snapd-eur')?.checked
          ? 'EUR'
          : fieldCurrency(input)),
      parseAmountStrict,
    );
    const fieldStatus = {
      statuses: trackedStatus.statuses,
      refresh: (input?: HTMLInputElement) => {
        trackedStatus.refresh(input);
        updateLive();
      },
    };
    /** Net worth, change and review count for the values typed so far. */
    const updateLive = () => {
      const live = overlay.querySelector<HTMLElement>('.snapd-live');
      if (!live) return;
      const monthNote = overlay.querySelector('#snapd-month-note')!.textContent!;
      const eur = overlay.querySelector<HTMLInputElement>('#snapd-eur')?.checked;
      const fields = Array.from(overlay.querySelectorAll<HTMLInputElement>('[data-account-key]'));
      let total = 0;
      let unconverted = false;
      let filled = 0;
      let copied = 0;
      let unreadable = 0;
      let counted = 0;
      const groups = new Map<Element, number>();
      for (const field of fields) {
        const status = field.dataset.fieldStatus;
        const account = field.closest<HTMLElement>('.snap-dialog-account')!;
        // Closed accounts and ones not opened yet need no review unless filled in.
        const listed =
          !account.classList.contains('is-idle') &&
          (!account.hasAttribute('data-unopened') || !!field.value.trim());
        if (listed) counted++;
        if (listed && status === 'copied') copied++;
        const value = field.value.trim() ? parseAmountStrict(field.value) : NaN;
        if (!Number.isFinite(value)) {
          if (field.value.trim()) unreadable++;
          continue;
        }
        if (listed && status !== 'copied') filled++;
        const currency = eur || field.dataset.pdfCurrency ? 'EUR' : fieldCurrency(field);
        const rate = currency === 'EUR' ? 1 : fxRates[currency];
        const group = account.closest('[data-group]');
        if (rate) {
          const holdings = account.querySelectorAll<HTMLInputElement>('[data-etf-isin]');
          const inEur = exactEuros(field, holdings).get(field) ?? value * rate;
          total += inEur;
          if (group) groups.set(group, (groups.get(group) || 0) + inEur);
        } else {
          unconverted = true;
          if (group) groups.set(group, NaN);
        }
      }
      for (const group of overlay.querySelectorAll('[data-group]')) {
        const sum = groups.get(group) ?? 0;
        group.querySelector('[data-group-total]')!.textContent = Number.isNaN(sum)
          ? '-'
          : fmtEur2(sum);
      }
      const from = !opts.existing && mode !== 'edit' ? opts.copiedFromMonth : undefined;
      // A change only means something against an earlier month.
      const month = overlay.querySelector<HTMLInputElement>('#snapd-date')?.value || '';
      const delta =
        from && from < month && opts.prefill
          ? total -
            fields.reduce((sum, f) => sum + (Number(opts.prefill![f.dataset.accountKey!]) || 0), 0)
          : null;
      const tone = delta && delta > 0 ? 'pos' : delta && delta < 0 ? 'neg' : '';
      const noTotal = unconverted || unreadable > 0;
      live.classList.toggle('is-invalid', unreadable > 0);
      live.innerHTML = `<span class="note snapd-live-label">${unreadable ? `Fix ${unreadable} field${unreadable === 1 ? '' : 's'} to see the total` : 'Net worth'} ${infoTip(monthNote)}</span>
        <strong class="snapd-live-total">${noTotal ? '-' : fmtEur2(total)}</strong>
        ${unconverted ? '<span class="note">Converted to EUR in Review.</span>' : ''}
        ${delta === null || noTotal ? '' : `<span class="${tone}">${delta > 0 ? '+' : ''}${fmtEur2(delta)} vs ${esc(fmtMon(from!))}</span>`}
        <div class="goal-progress-bar" aria-hidden="true"><div class="goal-progress-fill" style="width:${(filled / (counted || 1)) * 100}%"></div></div>
        <span class="note">${filled} of ${counted} reviewed</span>
        ${copied ? `<span class="snapd-live-copied">${copied} copied value${copied === 1 ? '' : 's'} to check</span>` : ''}`;
      attachInfoTips(live);
    };
    _fieldStatuses.set(overlay, fieldStatus.statuses);
    for (const input of overlay.querySelectorAll<HTMLInputElement>('[data-account-key]')) {
      _markUnreadable(overlay, input);
    }
    overlay.querySelector('#snapd-date')?.addEventListener('change', updateLive);
    const foreignFields = () =>
      Array.from(
        overlay.querySelectorAll<HTMLInputElement>('[data-account-key], [data-etf-isin]'),
      ).filter(
        (field) =>
          field.value.trim() &&
          !field.readOnly &&
          !field.dataset.pdfCurrency &&
          fieldCurrency(field) !== 'EUR',
      );
    const hasRate = (field: HTMLInputElement) => {
      const rate = fxRates[fieldCurrency(field)];
      return Number.isFinite(rate) && rate > 0;
    };
    const convertFields = (fields: HTMLInputElement[], toEur: boolean) => {
      for (const field of fields) {
        // An untouched conversion goes back to the exact previous figure.
        if (numberKey(field.value, 'money') === numberKey(field.dataset.converted ?? '', 'money')) {
          field.value = field.dataset.original!;
          delete field.dataset.converted;
          continue;
        }
        const value = parseAmountStrict(field.value);
        if (!Number.isFinite(value)) continue;
        const rate = fxRates[fieldCurrency(field)];
        const converted = toEur ? value * rate : value / rate;
        field.dataset.original = field.value;
        field.dataset.eur = String(toEur ? converted : value);
        field.value = formatNumberInput(Math.round(converted * 100) / 100, 'money');
        field.dataset.converted = field.value;
      }
    };
    const triggerFxPrefetch = (yearMonth: string): void => {
      ++prefetchRequestSeq;
      fxRates = {};
      _updateAllFxHints(overlay, fxRates);
      updateLive();
      if (!opts.onFxPrefetchMonth || !fxStatusEl || !yearMonth) return;
      const cached = prefetchCache.get(yearMonth);
      if (cached) {
        fxRates = cached.rates || {};
        renderFxPrefetchStatus(fxStatusEl, cached);
        _updateAllFxHints(overlay, fxRates);
        updateLive();
        return;
      }
      fxStatusEl.classList.remove('snapd-fx-status--warn');
      // Without the currency switch there is no row to show it in.
      fxStatusEl.classList.toggle('sr-only', !fxStatusEl.closest('.snapd-currency-help'));
      fxStatusEl.textContent = 'Fetching rates…';
      const requestSeq = prefetchRequestSeq;
      void opts
        .onFxPrefetchMonth(yearMonth)
        .then((result) => {
          prefetchCache.set(yearMonth, result);
          if (requestSeq !== prefetchRequestSeq || _dialog.overlay() !== overlay) return;
          fxRates = result.rates || {};
          renderFxPrefetchStatus(fxStatusEl, result);
          _updateAllFxHints(overlay, fxRates);
          updateLive();
        })
        .catch(() => {
          if (requestSeq !== prefetchRequestSeq || _dialog.overlay() !== overlay) return;
          fxStatusEl.classList.remove('sr-only');
          fxStatusEl.classList.add('snapd-fx-status--warn');
          fxStatusEl.innerHTML =
            '<strong>⚠ FX rate fetch failed.</strong> Please enter values already converted to EUR before saving to ensure accuracy.';
        });
    };
    const monthInput = overlay.querySelector('#snapd-date') as HTMLInputElement | null;
    const monthLabel = overlay.querySelector('.snapd-month > .btn')!;
    // Desktop Firefox and Safari have no month picker: show the text field itself.
    overlay
      .querySelector('.snapd-month')!
      .classList.toggle('is-text', monthInput?.type !== 'month');
    monthInput?.addEventListener('click', () => {
      try {
        monthInput.showPicker?.();
      } catch {
        // Already open, or not allowed here: the native control still works.
      }
    });
    const updateMonthControls = () => {
      const month = monthInput?.value || '';
      monthLabel.textContent = month ? fmtMon(month) : 'Month';
      overlay.querySelector<HTMLButtonElement>('[data-month-step="1"]')!.disabled =
        month >= lastLoggableMonth();
      const saved =
        !!opts.existingMonths?.includes(month) || (mode === 'edit' && month === draft?.date);
      overlay.querySelector('#snap-dialog-title')!.textContent = saved
        ? 'Edit snapshot'
        : 'Add snapshot';
    };
    const stepMonth = (by: number) => {
      const from = /^\d{4}-\d{2}$/.test(monthInput!.value)
        ? monthInput!.value
        : lastLoggableMonth();
      monthInput!.value = shiftMonth(from, by);
      // Read by the dialog that opens for the other month, to keep focus on the arrow.
      _steppedBy = by;
      if (!switchMonth()) monthInput!.dispatchEvent(new Event('change', { bubbles: true }));
      if (_dialog.overlay() === overlay) _steppedBy = 0;
    };
    const updateMonthNote = () => {
      const month = monthInput?.value || '';
      updateMonthControls();
      const end = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
      const savedNote =
        mode === 'edit' && month === lastLoggableMonth()
          ? `${fmtMon(month)} is saved. ${fmtMon(currentMonth())} can be added from 1 ${fmtMon(shiftMonth(currentMonth(), 1)).slice(0, 3)}.`
          : '';
      (overlay.querySelector('#snapd-month-note') as HTMLElement).textContent =
        savedNote ||
        `Month-end balances as of ${fmtDay(`${month}-${end}`)}.${
          mode !== 'edit' && opts.existingMonths?.includes(month)
            ? ' This month is already saved, saving replaces it.'
            : ''
        }`;
    };
    let redating = false;
    // Neither the month nor the currency switch is an edit that reopening would lose.
    overlay.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      typed ||= target !== monthInput && target.id !== 'snapd-eur';
    });
    // An imported statement fills the fields without typing.
    overlay.addEventListener(
      'change',
      (e) => (typed ||= (e.target as HTMLInputElement).type === 'file'),
    );
    const switchMonth = () => {
      const next = monthInput!.value;
      // A year typed digit by digit passes through values like 0002-08.
      const complete = /^\d{4}-\d{2}$/.test(next) && next >= '1970' && next < currentMonth();
      if (redating || !opts.onSwitchMonth || !complete || next === draft?.date) return false;
      if (typed) {
        monthInput!.value = draft!.date;
        updateMonthControls();
        makeDialogHelpers(overlay).setErr(
          'snapd-date',
          'Save or close this month before choosing another.',
        );
      } else {
        opts.onSwitchMonth(next);
      }
      return true;
    };
    // Without a month picker (desktop Firefox and Safari) 'change' only arrives on leaving the
    // field, where reopening would swallow the click that left it.
    monthInput?.addEventListener('input', () => {
      updateMonthControls();
      if (monthInput.type !== 'month') switchMonth();
    });
    monthInput?.addEventListener('change', () => {
      if (monthInput.type === 'month' && switchMonth()) return;
      updateMonthControls();
      const modeInput = overlay.querySelector('#snapd-eur') as HTMLInputElement | null;
      if (modeInput && !modeInput.checked && Object.keys(fxRates).length) {
        const fields = foreignFields();
        if (fields.every(hasRate)) {
          convertFields(fields, true);
          modeInput.checked = true;
          updateCurrencyLabels();
          (overlay.querySelector('#snapd-review-err') as HTMLElement).textContent =
            'Month changed. Draft converted to explicit EUR using the previous month’s rates. Check balances or switch back to native currency after the new month’s rates load.';
        }
      }
      updateMonthNote();
      makeDialogHelpers(overlay).setErr(
        'snapd-date',
        monthInput.value >= currentMonth() ? 'Choose a completed month.' : '',
      );
      refreshEligibility();
      updateCrossAccountCues();
      triggerFxPrefetch(monthInput.value.trim());
    });
    updateMonthNote();
    if (_steppedBy) {
      const arrow = (by: number) =>
        overlay.querySelector<HTMLButtonElement>(`[data-month-step="${by}"]`)!;
      (arrow(_steppedBy).disabled ? arrow(-_steppedBy) : arrow(_steppedBy)).focus();
      _steppedBy = 0;
    }
    const eurMode = overlay.querySelector('#snapd-eur') as HTMLInputElement | null;
    const shownCurrency = (input: HTMLInputElement) =>
      input.dataset.pdfCurrency || (eurMode?.checked ? 'EUR' : fieldCurrency(input));
    const updateUnits = () => {
      for (const input of overlay.querySelectorAll<HTMLInputElement>('.input-suffix > input')) {
        const unit = currencyUnit(shownCurrency(input));
        input.nextElementSibling!.textContent = unit;
        input.parentElement!.style.setProperty('--unit-chars', String(unit.length));
      }
    };
    const updateCurrencyLabels = () => {
      for (const acct of accounts) {
        const code = `(${eurMode?.checked ? 'EUR' : acct.currency})`;
        const label = overlay.querySelector(`label[for="snapd-acc-${acct.key}"] [data-ccy]`);
        if (label) label.textContent = code;
      }
      updateUnits();
      for (const chip of overlay.querySelectorAll<HTMLElement>('[data-eur]')) {
        const on = (chip.dataset.eur === '1') === !!eurMode?.checked;
        chip.classList.toggle('active', on);
        chip.setAttribute('aria-pressed', String(on));
      }
      _updateAllFxHints(overlay, eurMode?.checked ? {} : fxRates);
      fieldStatus.refresh();
    };
    eurMode?.addEventListener('change', () => {
      const fields = foreignFields();
      if (!fields.every(hasRate)) {
        eurMode.checked = !eurMode.checked;
        (overlay.querySelector('#snapd-review-err') as HTMLElement).textContent =
          'FX unavailable. Clear foreign values to enter explicitly converted EUR amounts, or retry Review / change month to fetch rates.';
        return;
      }
      convertFields(fields, eurMode.checked);
      updateCurrencyLabels();
      for (const acct of accounts) _updateRecon(acct.key);
    });
    refreshEligibility();
    updateCurrencyLabels();
    updateCrossAccountCues();
    {
      const catalogue = new Map([
        ...Object.values(opts.holdings || {}).map((h) => [h.isin, h.name] as const),
        ...(opts.configHoldings || []).map((h) => [h.isin, h.name] as const),
      ]);
      for (const input of overlay.querySelectorAll<HTMLInputElement>('[data-add-existing]')) {
        const key = input.dataset.acctKey!;
        _comboboxes.push(
          attachCombobox(
            input,
            [...catalogue]
              .filter(([isin]) => isValidISIN(isin))
              .map(([isin, name]) => ({ value: isin, hint: name })),
          ),
        );
        input.addEventListener('change', () => {
          const isin = normalizeISIN(input.value);
          const error = input.closest('.snapd-add-search')!.querySelector('.dialog-error')!;
          error.textContent = '';
          if (!isValidISIN(isin)) {
            if (isin) error.textContent = 'Pick a holding from the list or enter a full ISIN.';
            return;
          }
          const section = overlay.querySelector(`#snapd-etf-section-${key}`)!;
          const existing = section.querySelector<HTMLInputElement>(`[data-etf-isin="${isin}"]`);
          input.value = '';
          if (existing) {
            existing.focus();
            return;
          }
          const row = document.createElement('div');
          row.className = 'snap-etf-row snap-etf-extra';
          row.innerHTML = _renderManualEtfFields(key, isin);
          const usual = _usualEtfIsins(opts.configHoldings || [], opts.holdings).has(isin);
          section.querySelector(usual ? '[data-usual-etfs]' : '[data-other-etfs]')!.append(row);
          updateUnits();
          fieldStatus.refresh();
          refreshEligibility();
          updateCrossAccountCues();
          row.querySelector<HTMLInputElement>('[data-etf-isin]')!.focus();
        });
      }
      refreshEligibility();
    }
    if (monthInput) triggerFxPrefetch(monthInput.value.trim());

    for (const acct of accounts) {
      _updateRecon(acct.key);
    }
    const importDraft = createSnapshotImportDraft(
      overlay,
      primary?.key,
      shownCurrency,
      () => {
        updateUnits();
        for (const acct of accounts) _updateRecon(acct.key);
        _updateAllFxHints(overlay, eurMode?.checked ? {} : fxRates);
        fieldStatus.refresh();
        refreshEligibility();
        updateCrossAccountCues();
      },
      (isin, accountId) => {
        const row = document.createElement('div');
        row.className = 'snap-etf-row snap-etf-extra';
        row.innerHTML = _renderManualEtfFields(accountId || primary!.key, isin);
        return row;
      },
      (key) => accounts.find((account) => account.key === key)?.label || key,
    );
    const importHost = overlay.querySelector<HTMLElement>('.snap-pdf-import')!;
    _disposeImport = mountSnapshotImport(importHost, {
      accounts: () => opts.importAccounts?.() || opts.accounts,
      mapping: (type) => opts.importMapping?.(type),
      saveMapping: async (type, mapping) => {
        if (!opts.onSaveImportMapping)
          throw new Error('Mapping persistence is unavailable. Use manual entry.');
        await opts.onSaveImportMapping(type, mapping);
      },
      busy: (busy) => {
        importBusy = busy;
        const button = overlay.querySelector<HTMLButtonElement>('.js-snapd-submit');
        if (button) button.disabled = busy;
      },
      undo: importDraft.undo,
      apply: importDraft.apply,
      month: () => monthInput?.value || '',
      selectMonth: (month) => {
        if (!monthInput) return;
        monthInput.value = month;
        // A statement re-dates the month being edited instead of opening the other one.
        redating = mode === 'edit';
        monthInput.dispatchEvent(new Event('change', { bubbles: true }));
        redating = false;
      },
    });
  });
}

/** The entry currency switch with the rate status beside it, so loading does not move the list. */
function _fxRowHtml(foreign: boolean, eur: boolean, prefetch: boolean): string {
  const status = prefetch
    ? `<span class="note snapd-field-note${foreign ? '' : ' sr-only'}" id="snapd-fx-status" aria-live="polite"></span>`
    : '';
  return foreign ? _currencyHtml(eur, status) : status;
}

function _currencyHtml(eur: boolean, status: string): string {
  const chips = chipButtonsHtml({
    attr: 'eur',
    value: eur ? '1' : '0',
    chips: [
      { value: '1', label: 'EUR' },
      { value: '0', label: 'Account currency' },
    ],
  });
  return `<div class="snapd-currency-help">
    <div class="range-toggle segmented" role="group" aria-label="Entry currency">${chips}</div>
    <input type="checkbox" id="snapd-eur" hidden ${eur ? 'checked' : ''}>
    ${infoTip('Account currency uses each account’s native currency. Stored values are EUR. Switching converts the draft only when FX rates are available.')}
    <div class="snapd-fx-rates"></div>
    ${status}
  </div>`;
}

function _renderAccountFields(
  accounts: Account[],
  holdings: PortfolioData['etfs'],
  configHoldings: Holding[],
  draft?: Snapshot,
): string {
  const dialogAccounts = _getDialogAccounts(accounts);
  if (dialogAccounts.length === 0) {
    return '<div class="u-fs-7 note">No accounts configured yet. You can still save the month and note.</div>';
  }
  const fields = dialogAccounts.map((acct, order) => {
    const value = draft?.[acct.key];
    const id = `snapd-acc-${esc(acct.key)}`;
    // The unit inside the field shows the currency; the code is kept for screen readers.
    const name = `${esc(acct.label)} <span class="sr-only" data-ccy>(${esc(acct.currency)})</span>`;
    const hint =
      acct.currency !== 'EUR'
        ? `<span id="${id}-fx" class="note snapd-fx-hint" style="display:none" aria-live="polite"></span>`
        : '';
    const nameCell = acct.showEtfBreakdown
      ? `<div class="snapd-name">
          <button type="button" class="snap-etf-toggle" data-acct-key="${esc(acct.key)}" aria-expanded="false" aria-controls="snapd-etf-section-${esc(acct.key)}">
            ${ROW_DISCLOSURE_ICON}<span><span class="form-label">${esc(acct.label)}</span><span class="snapd-subline"><small class="note snap-etf-count"></small>${hint}</span></span>
          </button>
          <label class="sr-only" for="${id}">${name}</label>
        </div>`
      : `<div class="snapd-name"><label class="form-label" for="${id}">${name}</label>${hint}</div>`;
    return {
      type: acct.type,
      html: `
        <div class="snap-dialog-account" role="group" aria-label="${esc(acct.label)}" data-type="${esc(acct.type)}" data-order="${order}">
          <div class="dialog-field">
            ${nameCell}
            ${suffixed(
              `<input type="text" inputmode="decimal" id="${id}"
              data-account-key="${esc(acct.key)}"
              data-number="money"
              data-currency="${esc(acct.currency)}"
              class="form-input"
              aria-describedby="${id}-err${acct.showEtfBreakdown ? ` snapd-etf-${esc(acct.key)}-err` : ''}"
              value="${esc(prefillText(value))}"
              placeholder="total value">`,
              '',
            )}
            <span class="dialog-error dialog-error-compact" id="${id}-err"></span>
          </div>
          ${acct.showEtfBreakdown ? _renderEtfBreakdown(acct.key, holdings, configHoldings, draft) : ''}
        </div>`,
    };
  });
  const known = ACCOUNT_TYPES.map((t) => t.value);
  const types = [...new Set([...known, ...fields.map((f) => f.type)])];
  const groups = types
    .filter((type) => fields.some((f) => f.type === type))
    .map(
      (type) => `<div class="snapd-group" data-group="${esc(type)}">
        <div class="snapd-group-head"><span class="section-label">${esc(shortAccountType(type) || 'Other')}</span><span class="note" data-group-total></span></div>
        ${fields
          .filter((f) => f.type === type)
          .map((f) => f.html)
          .join('')}
      </div>`,
    );
  const fold = (name: string, title: string) =>
    `<details class="hold-detail-accounts snapd-fold" data-fold="${name}"><summary>${ROW_DISCLOSURE_ICON}${title} · <span data-fold-count></span></summary><div></div></details>`;
  return `${groups.join('')}${fold('unopened', 'Not opened yet')}${fold('closed', 'Closed accounts')}`;
}

function _usualEtfIsins(configHoldings: Holding[], holdings: PortfolioData['etfs']): Set<string> {
  const held = Object.values(holdings || {}).filter((pos) => !pos.exited && pos.shares >= 1e-6);
  return new Set(
    configHoldings
      .filter(
        (holding) =>
          holding.active &&
          ((holding.targetPct ?? 0) > 0 || held.some((pos) => pos.isin === holding.isin)),
      )
      .map((holding) => holding.isin),
  );
}

function _renderEtfBreakdown(
  acctKey: string,
  holdings: PortfolioData['etfs'],
  configHoldings: Holding[],
  draft?: Snapshot,
): string {
  const valueKey = (isin: string) =>
    isValidISIN(isin) ? positionKey(acctKey, isin) : `position:${acctKey}:${isin}`;
  const activeIsins = _usualEtfIsins(configHoldings, holdings);
  const rows = new Map<string, { isin: string; name: string; shortName: string; color: string }>(
    Object.values(holdings || {})
      .filter(
        (pos) =>
          (!pos.exited && pos.shares >= 1e-6) || typeof draft?.[valueKey(pos.isin)] === 'number',
      )
      .map((pos) => [pos.isin, pos]),
  );
  for (const h of configHoldings) {
    if (!rows.has(h.isin)) rows.set(h.isin, h);
  }
  for (const key of Object.keys(draft || {})) {
    const position = parsePositionKey(key);
    const isin = position?.accountId === acctKey ? position.isin : '';
    if (isin && typeof draft?.[key] === 'number') {
      if (!rows.has(isin))
        rows.set(isin, { isin, name: isin, shortName: isin, color: DEFAULT_ITEM_COLOR });
    }
  }
  for (const [isin] of rows) if (typeof draft?.[valueKey(isin)] !== 'number') rows.delete(isin);
  const contributing = Array.from(rows.values()).filter((pos) => activeIsins.has(pos.isin));
  const other = Array.from(rows.values()).filter((pos) => !activeIsins.has(pos.isin));
  const knownIsins = new Set([
    ...configHoldings.map((h) => h.isin),
    ...Object.values(holdings || {}).map((h) => h.isin),
  ]);
  const existingRows = other.filter((pos) => knownIsins.has(pos.isin));
  const manualRows = other.filter((pos) => !knownIsins.has(pos.isin));

  const getName = (isin: string, fallbackName: string, shortName: string): string => {
    const cfg = configHoldings.find((h) => h.isin === isin);
    return cfg?.name || fallbackName || shortName;
  };

  const renderRow = (pos: {
    isin: string;
    name: string;
    shortName: string;
    color: string;
  }): string => {
    const value = draft?.[valueKey(pos.isin)];
    if (!knownIsins.has(pos.isin)) {
      return `<div class="snap-etf-row snap-etf-extra">${_renderManualEtfFields(acctKey, pos.isin, value)}</div>`;
    }
    return `
      <div class="snap-etf-row snap-etf-extra">
        <div class="snap-etf-meta">
          <span class="hold-dot" style="background:${safeColor(pos.color)}"></span>
          <div class="snap-etf-name-col" role="button" tabindex="0"
               data-pop-isin="${esc(pos.isin)}" data-pop-name="${esc(pos.name || getName(pos.isin, pos.name, pos.shortName))}">
            <span class="snap-etf-name">${esc(getName(pos.isin, pos.name, pos.shortName))}</span>
            <span class="snap-etf-isin">${esc(pos.isin)}</span>
          </div>
        </div>
        ${suffixed(
          `<input type="text" inputmode="decimal"
               id="snapd-etf-${esc(acctKey)}-${esc(pos.isin)}"
               data-etf-isin="${esc(pos.isin)}"
               data-number="money"
               data-acct-key="${esc(acctKey)}"
               data-position-account="${esc(acctKey)}"
               aria-label="${esc(`${_activeOpts?.accounts.find((a) => (a.id || a.key) === acctKey)?.label || acctKey} · ${pos.isin} · `)}${esc(getName(pos.isin, pos.name, pos.shortName))} holding value"
               class="form-input form-input-sm snap-etf-input"
               value="${esc(prefillText(value))}"
               placeholder="Value">`,
          '',
        )}
        ${_removeButton(acctKey, `Remove holding ${pos.isin}`)}
      </div>`;
  };

  const usualRows = contributing.map(renderRow).join('');
  const otherRows = [...existingRows, ...manualRows].map(renderRow).join('');
  const key = esc(acctKey);
  return `
    <div class="snap-etf-wrap">
      <div class="snap-etf-section" id="snapd-etf-section-${key}" hidden style="display:none">
        <div class="snap-etf-group" data-usual-etfs>${usualRows}</div>
        <div class="snap-etf-group" role="group" aria-label="Other holdings" data-other-etfs data-acct-key="${key}"><div class="snap-etf-group-label">Other holdings</div>${otherRows}</div>
        <div class="snapd-add">
          <button type="button" class="btn btn-sm btn-outline js-snapd-extra" data-acct-key="${key}">Add holding</button>
          <div class="snapd-add-search" hidden>
            <label class="form-label" for="snapd-existing-${key}">Add holding</label>
            <input id="snapd-existing-${key}" class="form-input form-input-sm" data-add-existing data-acct-key="${key}" placeholder="Search name or enter ISIN">
            <p class="note">Snapshot only · blank omits; 0 records zero. Record transfers in Notes.</p>
            <span class="dialog-error dialog-error-compact" role="alert"></span>
          </div>
        </div>
        <div class="snap-etf-recon" id="snapd-etf-recon-${key}" style="display:none">
          <span class="snap-etf-recon-alloc">Allocated <b>-</b></span>
          <span class="snap-etf-recon-remain">Cash or other <b>-</b></span>
        </div>
        <span class="dialog-error dialog-error-compact" id="snapd-etf-${key}-err" role="alert" tabindex="-1"></span>
      </div>
    </div>`;
}

function _removeButton(acctKey: string, label: string): string {
  return `<button type="button" class="btn btn-sm btn-danger btn-icon js-snapd-remove" data-acct-key="${esc(acctKey)}" aria-label="${esc(label)}" title="Remove holding">${DELETE_ICON}</button>`;
}

function _renderManualEtfFields(acctKey: string, isin = '', value?: Snapshot[string]): string {
  const accountLabel = `${_activeOpts?.accounts.find((a) => (a.id || a.key) === acctKey)?.label || acctKey} · `;
  return `<input class="form-input form-input-sm" placeholder="ISIN" aria-label="${esc(accountLabel)}Other holding ISIN" data-extra-isin data-acct-key="${esc(acctKey)}" value="${esc(isin)}">${suffixed(`<input class="form-input form-input-sm snap-etf-input" inputmode="decimal" placeholder="Value" aria-label="${esc(accountLabel)}Other holding value" data-number="money" data-etf-isin="${esc(isin)}" data-acct-key="${esc(acctKey)}" data-position-account="${esc(acctKey)}" value="${esc(prefillText(value))}">`, '')}${_removeButton(acctKey, 'Remove other holding')}`;
}

async function _submit(): Promise<void> {
  const overlay = _dialog.overlay();
  if (!overlay || !_activeOpts || _busy) return;
  if (_reviewed) {
    const snapshot = _reviewed;
    const lifecycleError = _validateLifecycleSnapshot(_activeOpts, snapshot, overlay);
    if (lifecycleError) {
      const error = overlay.querySelector<HTMLElement>('#snapd-save-err')!;
      error.textContent = lifecycleError;
      error.hidden = false;
      error.focus();
      return;
    }
    if (!_activeOpts.onSave) {
      _dismiss(snapshot);
      return;
    }
    const error = overlay.querySelector<HTMLElement>('#snapd-save-err')!;
    const submit = overlay.querySelector<HTMLButtonElement>('.js-snapd-submit')!;
    const controls = Array.from(
      overlay.querySelectorAll<HTMLButtonElement>('.dialog-actions button'),
    );
    _busy = true;
    _saving = true;
    error.hidden = true;
    overlay.setAttribute('aria-busy', 'true');
    for (const control of controls) control.disabled = true;
    submit.textContent = 'Saving…';
    let saved: boolean | 'cancelled' = false;
    try {
      saved = await _activeOpts.onSave(snapshot);
      if (_dialog.overlay() !== overlay) return;
      if (saved === 'cancelled')
        error.textContent =
          'Snapshot was not saved because connecting was cancelled. Your draft is kept.';
      else if (!saved)
        error.textContent =
          'Snapshot was not saved. Your draft is kept. Check the notification, wait for any sync to finish and retry.';
    } catch (err) {
      if (_dialog.overlay() !== overlay) return;
      error.textContent = `Snapshot was not saved. Your draft is kept. ${err instanceof Error ? err.message : 'Retry saving.'}`;
    } finally {
      if (_dialog.overlay() === overlay) {
        _busy = false;
        _saving = false;
        overlay.removeAttribute('aria-busy');
        for (const control of controls) control.disabled = false;
        submit.textContent = 'Save snapshot';
      }
    }
    if (_dialog.overlay() !== overlay) return;
    if (saved === true) _dismiss(snapshot);
    else {
      error.hidden = false;
      error.focus();
    }
    return;
  }
  const opts = _activeOpts;
  const accounts = _getDialogAccounts(opts.accounts);
  const accountByKey = new Map(accounts.map((acct) => [acct.key, acct]));
  const eurMode = !!(overlay.querySelector('#snapd-eur') as HTMLInputElement | null)?.checked;
  const currencies: Record<string, string> = {};
  (overlay.querySelector('#snapd-review-err') as HTMLElement).textContent = '';

  const { setErr } = makeDialogHelpers(overlay);
  const setSectionErr = (acctKey: string, msg: string): void => {
    const el = overlay.querySelector(`#snapd-etf-${acctKey}-err`) as HTMLElement | null;
    if (el) el.textContent = msg;
  };

  setErr('snapd-date', '');
  for (const acct of accounts) {
    setErr(`snapd-acc-${acct.key}`, '');
    setSectionErr(acct.key, '');
    overlay
      .querySelectorAll(`[data-acct-key="${acct.key}"]`)
      .forEach((el) => (el as HTMLElement).removeAttribute('aria-invalid'));
  }

  const date =
    (overlay.querySelector('#snapd-date') as HTMLInputElement | null)?.value.trim() || '';
  if (!date || !/^\d{4}-(0[1-9]|1[0-2])$/.test(date)) {
    setErr('snapd-date', 'Required – use YYYY-MM format.');
  } else if (date >= currentMonth()) {
    setErr('snapd-date', 'Choose a completed month.');
  }
  for (const input of overlay.querySelectorAll<HTMLInputElement>('[data-pdf-date]')) {
    if (!input.value.trim()) continue;
    const error = validateStatementMonth(input.dataset.pdfDate || '', date, currentMonth());
    if (error) setErr('snapd-date', error);
  }

  const snap: Snapshot = {
    ...opts.existing,
    ...opts.prefill,
    date,
    notes: (overlay.querySelector('#snapd-notes') as HTMLInputElement | null)?.value.trim() || '',
  };
  const exact: Record<string, number> = {};
  // Remove original keys so renamed or deleted rows do not survive.
  for (const key of _representedEtfKeys.get(overlay) || []) delete snap[key];
  let valid = !(overlay.querySelector('#snapd-date-err') as HTMLElement | null)?.textContent;
  const monthValid = /^\d{4}-(0[1-9]|1[0-2])$/.test(date);

  for (const acct of accounts) {
    const sourceAccount = opts.accounts.find((a) => (a.id || a.key) === acct.key)!;
    const closed = monthValid && isAccountClosedInMonth(sourceAccount, date);
    const totalInput = overlay.querySelector(`#snapd-acc-${acct.key}`) as HTMLInputElement | null;
    const totalRaw = totalInput?.value.trim() || '';
    const totalVal = parseAmountStrict(totalRaw);
    const wrapper = totalInput?.closest('.snap-dialog-account');
    if (
      !totalRaw &&
      wrapper?.hasAttribute('data-unopened') &&
      Array.from(wrapper.querySelectorAll<HTMLInputElement>('[data-etf-isin]')).every(
        (input) => !input.value.trim(),
      )
    ) {
      delete snap[acct.key];
      continue;
    }
    if (totalRaw === '' || !Number.isFinite(totalVal)) {
      setErr(
        `snapd-acc-${acct.key}`,
        numberError(totalRaw) === UNCLEAR_NUMBER
          ? UNCLEAR_NUMBER
          : 'Enter an explicit finite balance (0 is allowed).',
      );
      valid = false;
    }
    if (closed && totalVal !== 0) {
      setErr(
        `snapd-acc-${acct.key}`,
        'This account is closed in this month. Clear or move the nonzero balance explicitly.',
      );
      valid = false;
    }
    snap[acct.key] = totalVal;
    const untouched = totalInput
      ? exactEuros(totalInput, wrapper!.querySelectorAll<HTMLInputElement>('[data-etf-isin]'))
      : new Map<HTMLInputElement, number>();
    const keepExact = (key: string, input: HTMLInputElement): void => {
      const eur = untouched.get(input);
      if (eur !== undefined) exact[key] = eur;
    };
    if (totalInput) keepExact(acct.key, totalInput);
    currencies[acct.key] =
      closed && totalVal === 0
        ? 'EUR'
        : totalInput?.dataset.pdfCurrency || (eurMode ? 'EUR' : acct.currency);

    const section = overlay.querySelector(`#snapd-etf-section-${acct.key}`) as HTMLElement | null;
    if (!section) continue;

    const inputs = Array.from(section.querySelectorAll<HTMLInputElement>('[data-etf-isin]'));
    let allocated = 0;
    let anySet = false;
    let hasInvalidEtf = false;
    let sameCurrency = true;
    const seen = new Set<string>();
    for (const input of inputs) {
      const raw = input.value.trim();
      const value = parseAmountStrict(raw);
      const extraIsin = input
        .closest('.snap-etf-row')
        ?.querySelector<HTMLInputElement>('[data-extra-isin]');
      const isin = normalizeISIN(extraIsin ? extraIsin.value : input.dataset.etfIsin || '');
      if (extraIsin && !raw && !isin) continue;
      if (!isin || !/^[A-Z0-9]+$/.test(isin) || seen.has(isin) || !isValidISIN(isin)) {
        input.setAttribute('aria-invalid', 'true');
        if (extraIsin) extraIsin.setAttribute('aria-invalid', 'true');
        hasInvalidEtf = true;
        valid = false;
        continue;
      }
      seen.add(isin);
      if (raw !== '' && (!Number.isFinite(value) || value < 0 || (closed && value !== 0))) {
        input.setAttribute('aria-invalid', 'true');
        hasInvalidEtf = true;
        valid = false;
        continue;
      }
      const key = positionKey(acct.key, isin);
      delete snap[key];
      if (raw !== '') {
        anySet = true;
        allocated += value;
        snap[key] = value;
        keepExact(key, input);
        currencies[key] =
          closed && value === 0
            ? 'EUR'
            : input.dataset.pdfCurrency || (eurMode ? 'EUR' : acct.currency);
        if (currencies[key] !== currencies[acct.key]) sameCurrency = false;
      }
    }
    if (hasInvalidEtf) {
      _setSectionOpen(acct.key, true);
      setSectionErr(
        acct.key,
        closed
          ? 'This account is closed in this month. Clear or move nonzero holding values explicitly.'
          : 'Holding values must be finite non-negative numbers; use valid, unique ISINs (no duplicates).',
      );
      continue;
    }
    if (!anySet) continue;
    if (sameCurrency && Number.isFinite(totalVal) && overshoot(totalInput!, inputs) > 0.005) {
      _setSectionOpen(acct.key, true);
      _updateRecon(acct.key);
      // Under the total, which is the field that gets focus.
      setErr(
        `snapd-acc-${acct.key}`,
        `${acct.label}: holding values (${fmtMoney2(allocated, currencies[acct.key]!)}) cannot exceed the account total (${fmtMoney2(totalVal, currencies[acct.key]!)}). Reduce holding values or increase the account total.`,
      );
      totalInput?.setAttribute('aria-invalid', 'true');
      valid = false;
    }
  }

  if (!valid) {
    focusFirstInvalid(overlay);
    // Focus alone only brings the field into view, not the message under it.
    overlay
      .querySelector(
        '.input-suffix:has([aria-invalid="true"]) ~ .dialog-error:not(:empty), [id^="snapd-etf-"][id$="-err"]:not(:empty)',
      )
      ?.scrollIntoView?.({ block: 'nearest' });
    return;
  }

  const submit = overlay.querySelector<HTMLButtonElement>('.js-snapd-submit')!;
  _busy = true;
  submit.disabled = true;
  submit.textContent = 'Preparing review…';
  const draftControls = Array.from(
    overlay.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      '.dialog-fields input, .dialog-fields select, .dialog-fields button',
    ),
  );
  for (const control of draftControls) control.disabled = true;
  try {
    const result = await (opts.onReview || normalizeSnapshotReview)(snap, currencies);
    if (_dialog.overlay() !== overlay) return;
    if (!result.snapshot || result.error) {
      (overlay.querySelector('#snapd-review-err') as HTMLElement).textContent =
        result.error || 'Unable to prepare review. Retry.';
      return;
    }
    Object.assign(result.snapshot, exact);
    const canonicalError = _validateLifecycleSnapshot(opts, result.snapshot, overlay);
    if (canonicalError) {
      (overlay.querySelector('#snapd-review-err') as HTMLElement).textContent = canonicalError;
      return;
    }
    _reviewed = result.snapshot;
    const review = overlay.querySelector<HTMLElement>('.snapd-review')!;
    const replacing = opts.existingMonths?.includes(date) || opts.existing?.date === date;
    const numeric = Object.entries(_reviewed).filter(([, v]) => typeof v === 'number');
    const baseline = Object.entries(opts.prefill || {}).filter(([, v]) => typeof v === 'number');
    const copiedUnchanged =
      !opts.existing &&
      !replacing &&
      opts.mode !== 'edit' &&
      !!opts.copiedFromMonth &&
      opts.copiedFromMonth !== date &&
      !!opts.prefill &&
      numeric.length === baseline.length &&
      baseline.every(([key, value]) => _reviewed![key] === value);
    const staleEtfAccounts =
      !opts.existing && !replacing && opts.mode !== 'edit' && opts.prefill
        ? accountsWithStaleEtfValues(_getDialogAccounts(opts.accounts), _reviewed, opts.prefill)
        : [];
    // A slipped or doubled digit. Zero is left out: it is how closed accounts are recorded.
    const previous = opts.previousFor?.(date);
    const outliers = numeric.filter(([key, value]) => {
      const before = Number(previous?.[key]) || 0;
      const now = Number(value);
      const [low, high] = before < now ? [before, now] : [now, before];
      return low > 0 && high >= 100 && high >= low * 10;
    });
    const sourceReview = importReviews.get(overlay);
    const fieldStatuses = _fieldStatuses.get(overlay)?.();
    const unopened = new Set(
      Array.from(
        overlay.querySelectorAll<HTMLInputElement>('[data-unopened] [data-account-key]'),
        (input) => input.dataset.accountKey!,
      ),
    );
    const missingValues = [...(fieldStatuses || [])].filter(([key, status]) => {
      const account = parsePositionKey(key)?.accountId ?? key;
      const skipped = unopened.has(account) && _reviewed![account] === undefined;
      return status.kind === 'missing' && !skipped;
    }).length;
    const imported = sourceReview
      ? {
          ...sourceReview,
          fields: new Map(
            [...sourceReview.fields].filter(([key]) => typeof _reviewed![key] === 'number'),
          ),
        }
      : undefined;
    const labelFor = (key: string, withAccount = true): string => {
      const position = parsePositionKey(key);
      const isin = position?.isin || '';
      const baseLabel =
        accountByKey.get(key)?.label ||
        opts.configHoldings?.find((h) => h.isin === isin)?.name ||
        imported?.fields.get(key)?.name ||
        (isin ? `Holding ${isin}` : key);
      return position && withAccount
        ? `${accountByKey.get(position.accountId)?.label || position.accountId} · ${baseLabel}`
        : baseLabel;
    };
    const provenance = (key: string): string => {
      if (!imported) return '';
      const source = imported.fields.get(key);
      if (!source) return 'Retained · not verified by this statement';
      const before = source.before
        ? `Previously ${esc(source.before)} ${esc(source.beforeCurrency)} → `
        : 'Added · ';
      return `${before}${_reviewed![key] === source.value ? 'Imported EUR' : 'Edited after import'}`;
    };
    review.innerHTML = `
      <div class="snapd-review-header">
        <div class="dialog-title">Review snapshot: ${esc(fmtMon(date))}</div>
      </div>
      ${outliers.map(([key, value]) => `<p class="snapd-review-warning" role="alert">${esc(labelFor(key))}: ${fmtEur2(Number(value))} is over 10 times ${Number(value) > Number(previous![key]) ? 'higher' : 'lower'} than ${fmtEur2(Number(previous![key]))} in ${esc(fmtMon(previous!.date))}. Check for a typo.</p>`).join('')}
      ${copiedUnchanged ? `<p class="snapd-review-warning" role="status">Copied from ${esc(fmtMon(opts.copiedFromMonth!))}. Values are unchanged; check before saving.</p>` : ''}
      ${staleEtfAccounts.length ? `<p class="snapd-review-warning" role="status">${esc(staleEtfAccounts.join(', '))}: the account total changed but its holding values did not. Update them, or the gain will be off.</p>` : ''}
      ${missingValues ? `<p class="snapd-review-warning" role="status">${missingValues} holding fields have no value and will be omitted, not recorded as zero. Back to edit to complete missing valuations.</p>` : ''}
      ${ratesHtml(result.rates || {}, date)}
      ${imported ? importReviewSummary(imported, numeric.filter(([key]) => !imported.fields.has(key)).length) : ''}
      ${renderSnapshotReviewList({
        snapshot: _reviewed,
        previous,
        accounts,
        closed: new Set(
          (opts.importAccounts?.() || opts.accounts)
            .filter((account) => isAccountClosedInMonth(account, date))
            .map((account) => account.id || account.key || ''),
        ),
        replacing: !!replacing,
        holdingName: (key) => labelFor(key, false),
        provenance,
        original: (key) =>
          (currencies[key] || 'EUR') === 'EUR'
            ? ''
            : fmtMoney2(Number(snap[key]), currencies[key]!),
      })}
      ${_reviewed.notes ? `<p class="snapd-review-context snapd-review-notes"><strong>Notes:</strong> ${esc(_reviewed.notes)}</p>` : ''}`;
    overlay.querySelector('.info-tip')?.dispatchEvent(new Event('blur'));
    (overlay.querySelector('.dialog-fields') as HTMLElement).hidden = true;
    (overlay.querySelector('.dialog-header') as HTMLElement).hidden = true;
    review.hidden = false;
    (overlay.querySelector('.js-snapd-back') as HTMLElement).hidden = false;
    review.focus();
  } catch {
    if (_dialog.overlay() === overlay)
      (overlay.querySelector('#snapd-review-err') as HTMLElement).textContent =
        'Review failed. Your draft is kept. Retry.';
  } finally {
    if (_dialog.overlay() === overlay) {
      _busy = false;
      for (const control of draftControls) control.disabled = false;
      submit.disabled = false;
      submit.textContent = _reviewed ? 'Save snapshot' : 'Review';
    }
  }
}

function _validateLifecycleSnapshot(
  opts: SnapshotDialogOptions,
  snapshot: Snapshot,
  overlay: HTMLElement,
): string | null {
  const accounts = opts.importAccounts?.() || opts.accounts;
  const error = validateSnapshotPositions(snapshot, accounts);
  if (error) return error;
  for (const account of accounts) {
    if (!isAccountClosedInMonth(account, snapshot.date)) continue;
    const key = account.id || account.key || '';
    if (snapshot[key] !== 0)
      return `${account.label} is closed in this month; its balance must be zero.`;
    const imported = Array.from(overlay.querySelectorAll<HTMLInputElement>('[data-pdf-date]')).some(
      (input) =>
        (input.dataset.accountKey || input.dataset.positionAccount) === key && !!input.value.trim(),
    );
    if (imported)
      return `${account.label} is closed in the statement month. Undo the import and choose an eligible account.`;
  }
  return null;
}

const parseAmountStrict = (raw: string): number => parseNumberInput(raw, 'money');

/** The unrounded euros behind a converted field nobody has edited. */
function untouchedEur(input: HTMLInputElement): number | undefined {
  const { converted, eur, pdfCurrency } = input.dataset;
  if (pdfCurrency || converted === undefined) return undefined;
  if (numberKey(input.value, 'money') !== numberKey(converted, 'money')) return undefined;
  return Number(eur);
}

/**
 * An account's figures in unrounded euros, for checking and saving alike. Editing any of them
 * returns the whole account to the values shown.
 */
function exactEuros(
  total: HTMLInputElement,
  holdings: Iterable<HTMLInputElement>,
): Map<HTMLInputElement, number> {
  const filled = [total, ...holdings].filter((input) => input.value.trim());
  const exact = filled.map((input) => [input, untouchedEur(input)] as const);
  return new Map(
    exact.every(([, eur]) => eur !== undefined) ? (exact as [HTMLInputElement, number][]) : [],
  );
}

/** How far the holdings exceed their total. Unreadable figures count as nothing. */
function overshoot(total: HTMLInputElement, holdings: Iterable<HTMLInputElement>): number {
  const exact = exactEuros(total, holdings);
  const amount = (input: HTMLInputElement) =>
    exact.get(input) ?? (parseAmountStrict(input.value) || 0);
  let allocated = 0;
  for (const input of holdings) allocated += Math.max(0, amount(input));
  return allocated - amount(total);
}

/** Stored values are numbers; a restored draft already holds the typed text. */
function prefillText(value: unknown): string {
  if (typeof value === 'number') return formatNumberInput(value, 'money');
  return typeof value === 'string' ? value : '';
}

/** Flags a balance that cannot be read while it is typed, not only on Review. */
function _markUnreadable(overlay: HTMLElement, input: HTMLInputElement): void {
  const key = input.dataset.accountKey;
  if (!key) return;
  const raw = input.value.trim();
  const value = parseAmountStrict(raw);
  const bad = /\d$|^[a-z]/i.test(raw) && Number.isNaN(value);
  const negative = value < 0;
  input.setAttribute('aria-invalid', String(bad));
  input.toggleAttribute('data-warn', negative);
  const error = overlay.querySelector(`#snapd-acc-${key}-err`);
  if (!error) return;
  error.classList.toggle('dialog-warn', negative);
  error.textContent = bad ? numberError(raw) : negative ? 'Below zero. Check the sign.' : '';
}

function _updateRecon(acctKey: string): void {
  const overlay = _dialog.overlay();
  if (!overlay) return;
  const section = overlay.querySelector(`#snapd-etf-section-${acctKey}`) as HTMLElement | null;
  const reconEl = overlay.querySelector(`#snapd-etf-recon-${acctKey}`) as HTMLElement | null;
  if (!section || !reconEl) return;

  const totalInput = overlay.querySelector(`#snapd-acc-${acctKey}`) as HTMLInputElement | null;
  const totalVal = parseAmountStrict(String(totalInput?.value ?? ''));

  let allocated = 0;
  let anySet = false;
  const inputs = section.querySelectorAll<HTMLInputElement>('[data-etf-isin]');
  for (const input of Array.from(inputs)) {
    const val = parseAmountStrict(String(input.value ?? ''));
    if (Number.isFinite(val) && input.value.trim() && val >= 0) {
      anySet = true;
      allocated += val;
    }
  }
  if (!anySet && (!Number.isFinite(totalVal) || totalVal === 0)) {
    reconEl.style.display = 'none';
    return;
  }

  reconEl.style.display = '';
  const remain = (isNaN(totalVal) ? 0 : totalVal) - allocated;
  const allocEl = reconEl.querySelector('.snap-etf-recon-alloc b') as HTMLElement | null;
  const remainWrap = reconEl.querySelector('.snap-etf-recon-remain') as HTMLElement | null;
  const remainEl = reconEl.querySelector('.snap-etf-recon-remain b') as HTMLElement | null;
  const account = _activeOpts?.accounts.find((a) => (a.id || a.key) === acctKey);
  const eurMode = !!overlay.querySelector<HTMLInputElement>('#snapd-eur')?.checked;
  const currency = (input: HTMLInputElement | null) =>
    input?.dataset.pdfCurrency || (eurMode ? 'EUR' : account?.currency || 'EUR');
  const mixed = Array.from(inputs).some(
    (input) => input.value.trim() && currency(input) !== currency(totalInput),
  );
  if (mixed) {
    if (allocEl) allocEl.textContent = 'Mixed currencies';
    if (remainEl) remainEl.textContent = 'Compared in EUR on Review';
    remainWrap?.classList.remove('snap-etf-recon-warn');
    return;
  }
  if (allocEl) allocEl.textContent = fmtMoney2(allocated, currency(totalInput));
  if (remainEl) remainEl.textContent = fmtMoney2(remain, currency(totalInput));
  remainWrap?.classList.toggle(
    'snap-etf-recon-warn',
    !!totalInput && overshoot(totalInput, inputs) > 0.005,
  );
}

function _setSectionOpen(acctKey: string, open: boolean): void {
  const overlay = _dialog.overlay();
  if (!overlay) return;
  const section = overlay.querySelector(`#snapd-etf-section-${acctKey}`) as HTMLElement | null;
  const btn = overlay.querySelector(
    `.snap-etf-toggle[data-acct-key="${acctKey}"]`,
  ) as HTMLElement | null;
  if (section) {
    section.hidden = !open;
    section.style.display = open ? '' : 'none';
  }
  if (btn) {
    btn.setAttribute('aria-expanded', String(open));
  }
}

function _dismiss(result: Snapshot | null): void {
  if (_saving) return;
  _dialog.overlay()?.querySelector('.info-tip')?.dispatchEvent(new Event('blur'));
  _dialog.dismiss(result);
}

function _getDialogAccounts(accounts: Account[]): Array<{
  key: string;
  label: string;
  currency: string;
  showEtfBreakdown: boolean;
  type: string;
}> {
  return accounts
    .map((acct) => {
      const key = acct.id || acct.key || '';
      return {
        key,
        label:
          acct.label ||
          `${acct.moneyType || 'Account'}${acct.institution ? ` · ${acct.institution}` : ''}`,
        currency: (acct.currency || 'EUR').trim().toUpperCase() || 'EUR',
        showEtfBreakdown: !!(key && (acct.moneyType || '').toLowerCase() === 'investment'),
        type: (acct.moneyType || '').toLowerCase(),
      };
    })
    .filter((acct) => !!acct.key);
}

function _updateFxHint(
  overlay: HTMLElement,
  acctKey: string,
  rawValue: string,
  rates: Record<string, number>,
): void {
  const hintEl = overlay.querySelector(`#snapd-acc-${acctKey}-fx`) as HTMLElement | null;
  if (!hintEl) return; // EUR accounts have no hint span
  const input = overlay.querySelector(`#snapd-acc-${acctKey}`) as HTMLInputElement | null;
  const currency = (input?.dataset.currency || '').toUpperCase();
  const rate = rates[currency];
  if (input?.dataset.pdfCurrency === 'EUR') {
    hintEl.style.display = 'none';
    return;
  }
  if (!rate) {
    hintEl.style.display = 'none';
    return;
  }
  const val = parseAmountStrict(rawValue.trim());
  if (!rawValue.trim() || isNaN(val)) {
    hintEl.style.display = 'none';
    return;
  }
  hintEl.textContent = `≈ ${fmtEur2(val * rate)}`;
  hintEl.style.display = '';
}

function _updateAllFxHints(overlay: HTMLElement, rates: Record<string, number>): void {
  if ((overlay.querySelector('#snapd-eur') as HTMLInputElement | null)?.checked) rates = {};
  const summary = overlay.querySelector('.snapd-fx-rates');
  if (summary) {
    const month = overlay.querySelector<HTMLInputElement>('#snapd-date')?.value || '';
    const html = ratesHtml(rates, month);
    // Redrawn only when it changes, so typing does not close it.
    if (summary.getAttribute('data-shown') !== html) {
      // Stays open across a currency or month change.
      const before = summary.querySelector('details');
      if (before) summary.toggleAttribute('data-open', before.open);
      summary.setAttribute('data-shown', html);
      summary.innerHTML = html;
      const rates = summary.querySelector('details');
      if (rates) rates.open = summary.hasAttribute('data-open');
    }
  }
  const inputs = overlay.querySelectorAll<HTMLInputElement>('[data-account-key]');
  for (const input of Array.from(inputs)) {
    const acctKey = input.dataset.accountKey || '';
    if (acctKey) _updateFxHint(overlay, acctKey, input.value, rates);
  }
}

function renderFxPrefetchStatus(el: HTMLElement, result: SnapshotDialogFxPrefetchResult): void {
  el.classList.remove('snapd-fx-status--warn');
  // Only problems take up room; the ready state is announced but not shown.
  el.classList.toggle('sr-only', !result.disabled && !result.failed);
  if (!result.needed) {
    el.textContent = '';
    return;
  }
  if (result.disabled) {
    el.textContent = 'FX: integration disabled.';
    return;
  }
  if (result.failed > 0) {
    el.classList.add('snapd-fx-status--warn');
    el.innerHTML =
      '<strong>⚠ FX rate fetch failed.</strong> Please enter values already converted to EUR before saving to ensure accuracy.';
    return;
  }
  el.textContent = 'FX: month-end rates ready.';
}
