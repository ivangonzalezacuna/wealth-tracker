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
import { fmtDay, currentMonth, fmtEur2, fmtMon, safeColor, esc, fmtFixed } from '../utils';
import { lastLoggableMonth, shiftMonth } from '../model/monthCalendar';
import type { Account, Holding, PortfolioData, Snapshot } from '../types';
import { mountSnapshotImport } from './snapshotImportPanel';
import { validateStatementMonth } from '../import/snapshotDraft';
import { ROW_DISCLOSURE_ICON } from '../views/icons';
import type { SnapshotMapping } from '../import/snapshotMapping';
import {
  trackSnapshotFieldStatus,
  snapshotStatusBadge,
  type SnapshotFieldStatus,
} from './snapshotFieldStatus';
import {
  createSnapshotImportDraft,
  importReviews,
  importReviewSummary,
} from './snapshotImportDraft';
import {
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { confirmDiscard } from './discardDialog';

let _activeOpts: SnapshotDialogOptions | null = null;
let _reviewed: Snapshot | null = null;
let _busy = false;
let _saving = false;
let _disposeImport: (() => void) | undefined;
let _comboboxes: ComboboxHandle[] = [];
const _representedEtfKeys = new WeakMap<HTMLElement, Set<string>>();
const _fieldStatuses = new WeakMap<HTMLElement, () => Map<string, SnapshotFieldStatus>>();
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
    _dialog.begin(resolve);
    _activeOpts = opts;
    const accounts = _getDialogAccounts(opts.accounts);
    const primary = accounts.find((acct) => acct.showEtfBreakdown);
    let importBusy = false;
    const draft = opts.existing || opts.prefill;
    const mode = opts.mode || (opts.existing ? 'edit' : 'add');
    const titleFor = (month: string, saved: boolean) =>
      saved ? `Edit ${fmtMon(month)}` : 'Add monthly snapshot';
    const title = titleFor(draft?.date ?? '', mode === 'edit' && !!draft);

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay snap-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'snap-dialog-title');
    overlay.innerHTML = `
      <div class="dialog-card snap-dialog-card">
        <div class="dialog-header">
          <div class="dialog-title" id="snap-dialog-title">${esc(title)}</div>
        </div>
        <div class="dialog-fields dialog-fields-relaxed">
          ${opts.accounts.length ? '<aside class="snapd-live" aria-label="Summary of this snapshot"></aside>' : ''}
          <div class="dialog-row dialog-row-relaxed">
            <div class="dialog-field">
              <label class="form-label" for="snapd-date">Month</label>
              <input type="month" id="snapd-date" class="form-input"
                value="${esc(draft?.date || lastLoggableMonth())}" max="${lastLoggableMonth()}" aria-describedby="snapd-month-note snapd-date-err">
              <div class="note snapd-field-note" id="snapd-month-note"></div>
              <span class="dialog-error dialog-error-compact" id="snapd-date-err"></span>
              ${
                opts.onFxPrefetchMonth
                  ? '<div class="note snapd-field-note" id="snapd-fx-status" aria-live="polite"></div>'
                  : ''
              }
            </div>
            <div class="dialog-field dialog-field-wide">
              <label class="form-label" for="snapd-notes">Notes (optional)</label>
              <input type="text" id="snapd-notes" class="form-input"
                value="${esc(draft?.notes || '')}" placeholder="e.g. catch-up done, got raise...">
            </div>
          </div>
          ${accounts.some((a) => a.currency !== 'EUR') ? `<div class="snapd-currency-help"><label class="form-label dialog-label-click"><input type="checkbox" id="snapd-eur" ${draft ? 'checked' : ''}> Enter all values in EUR${infoTip('Otherwise use each account’s native currency. Stored values are EUR. Switching converts the draft only when FX rates are available.')}</label></div>` : ''}
          <div class="snap-pdf-import"></div>
          ${_renderAccountFields(opts.accounts, opts.holdings, opts.configHoldings || [], draft)}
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
    overlay.addEventListener('click', (e) => {
      const remove = (e.target as HTMLElement).closest('.js-snapd-remove') as HTMLElement | null;
      if (remove) {
        const row = remove.closest('.snap-etf-extra')!;
        const key = remove.dataset.acctKey || '';
        const group = row.parentElement!;
        const rows = Array.from(group.querySelectorAll('.snap-etf-extra'));
        const next = rows[rows.indexOf(row) + 1] || rows[rows.indexOf(row) - 1];
        row.remove();
        updateCrossAccountCues();
        _updateRecon(key);
        (
          next?.querySelector<HTMLElement>('[data-extra-isin]') ||
          group.querySelector<HTMLElement>('.js-snapd-extra')
        )?.focus();
        return;
      }
      const add = (e.target as HTMLElement).closest('.js-snapd-extra') as HTMLElement | null;
      if (add) {
        const key = add.dataset.acctKey || '';
        const row = document.createElement('div');
        row.className = 'snap-etf-row snap-etf-extra';
        row.innerHTML = _renderManualEtfFields(key);
        add.before(row);
        refreshEligibility();
        updateCrossAccountCues();
        fieldStatus.refresh();
        (row.firstElementChild as HTMLElement).focus();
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
      if (target.dataset.pdfCurrency && !target.value.trim()) {
        delete target.dataset.pdfCurrency;
        delete target.dataset.pdfDate;
        target.removeAttribute('aria-description');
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
        if (count) count.textContent = ` · ${length} holding${length === 1 ? '' : 's'}`;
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
        const wrapper = total.closest('.snap-dialog-account')!;
        let note = wrapper.querySelector<HTMLElement>('[data-closed-note]');
        if (!note && closed) {
          note = document.createElement('p');
          note.className = 'note';
          note.dataset.closedNote = '';
          wrapper.prepend(note);
        }
        if (note) {
          note.hidden = !closed;
          note.textContent =
            'Closed for this month · balance and holding values must be zero. Clear or move any retained nonzero values explicitly.';
        }
        if (closed && !total.value.trim()) total.value = '0';
        total.readOnly = closed && parseAmountStrict(total.value) === 0;
        for (const input of wrapper.querySelectorAll<HTMLInputElement>('[data-etf-isin]'))
          input.readOnly = closed && (!input.value.trim() || parseAmountStrict(input.value) === 0);
        for (const control of wrapper.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
          '.js-snapd-extra, [data-add-existing], .combo-toggle',
        ))
          control.disabled = closed;
      }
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
      const eur = overlay.querySelector<HTMLInputElement>('#snapd-eur')?.checked;
      const fields = Array.from(overlay.querySelectorAll<HTMLInputElement>('[data-account-key]'));
      let total = 0;
      let unconverted = false;
      let filled = 0;
      let copied = 0;
      let unreadable = 0;
      for (const field of fields) {
        const status = field.dataset.fieldStatus;
        if (status === 'copied') copied++;
        const value = field.value.trim() ? parseAmountStrict(field.value) : NaN;
        if (!Number.isFinite(value)) {
          if (field.value.trim()) unreadable++;
          continue;
        }
        if (status !== 'copied') filled++;
        const currency = eur || field.dataset.pdfCurrency ? 'EUR' : fieldCurrency(field);
        const rate = currency === 'EUR' ? 1 : fxRates[currency];
        if (rate) total += value * rate;
        else unconverted = true;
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
      live.innerHTML = `<span class="note">${unreadable ? `Fix ${unreadable} field${unreadable === 1 ? '' : 's'} to see the total` : 'Net worth after saving'}</span>
        <strong class="snapd-live-total">${noTotal ? '-' : fmtEur2(total)}</strong>
        ${unconverted ? '<span class="note">Converted to EUR in Review.</span>' : ''}
        ${delta === null || noTotal ? '' : `<span class="${tone}">${delta > 0 ? '+' : ''}${fmtEur2(delta)} vs ${esc(fmtMon(from!))}</span>`}
        <progress max="${fields.length || 1}" value="${filled}" aria-hidden="true"></progress>
        <span class="note">${filled} of ${fields.length} reviewed</span>
        ${copied ? `<span class="snapd-live-copied">${copied} copied value${copied === 1 ? '' : 's'} to check</span>` : ''}`;
    };
    _fieldStatuses.set(overlay, fieldStatus.statuses);
    fieldStatus.refresh();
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
      fxStatusEl.textContent = 'FX: fetching month-end rates…';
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
          fxStatusEl.classList.add('snapd-fx-status--warn');
          fxStatusEl.innerHTML =
            '<strong>⚠ FX rate fetch failed.</strong> Please enter values already converted to EUR before saving to ensure accuracy.';
        });
    };
    const monthInput = overlay.querySelector('#snapd-date') as HTMLInputElement | null;
    const updateMonthNote = () => {
      const month = monthInput?.value || '';
      const titleEl = overlay.querySelector('#snap-dialog-title');
      if (titleEl && month)
        titleEl.textContent = titleFor(
          month,
          !!opts.existingMonths?.includes(month) || (mode === 'edit' && month === draft?.date),
        );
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
    let typed = false;
    overlay.addEventListener('input', (e) => (typed ||= e.target !== monthInput));
    // An imported statement fills the fields without typing.
    overlay.addEventListener(
      'change',
      (e) => (typed ||= (e.target as HTMLInputElement).type === 'file'),
    );
    const switchMonth = () => {
      const next = monthInput!.value;
      // A year typed digit by digit passes through values like 0002-08.
      const complete = /^\d{4}-\d{2}$/.test(next) && next >= '1970' && next < currentMonth();
      if (!opts.onSwitchMonth || !complete || next === draft?.date) return false;
      if (typed) {
        monthInput!.value = draft!.date;
        makeDialogHelpers(overlay).setErr(
          'snapd-date',
          'Save or close this month before choosing another.',
        );
      } else {
        _dismiss(null);
        opts.onSwitchMonth(next);
      }
      return true;
    };
    // Without a month picker (desktop Firefox and Safari) 'change' only arrives on leaving the
    // field, where reopening would swallow the click that left it.
    monthInput?.addEventListener('input', () => {
      if (monthInput.type !== 'month') switchMonth();
    });
    monthInput?.addEventListener('change', () => {
      if (monthInput.type === 'month' && switchMonth()) return;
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
    const eurMode = overlay.querySelector('#snapd-eur') as HTMLInputElement | null;
    const updateCurrencyLabels = () => {
      for (const acct of accounts) {
        const label = overlay.querySelector(`label[for="snapd-acc-${acct.key}"]`);
        if (label)
          label.textContent = `${acct.label} (${eurMode?.checked ? 'EUR' : acct.currency})`;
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
    updateCurrencyLabels();
    refreshEligibility();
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
          if (!catalogue.has(isin) || !isValidISIN(isin)) return;
          const section = overlay.querySelector(`#snapd-etf-section-${key}`)!;
          const existing = section.querySelector<HTMLInputElement>(`[data-etf-isin="${isin}"]`);
          if (existing) {
            const details = existing.closest('details');
            if (details) details.open = true;
            existing.focus();
            return;
          }
          const row = document.createElement('div');
          row.className = 'snap-etf-row snap-etf-extra';
          row.innerHTML = _renderManualEtfFields(key, isin);
          const usual = _usualEtfIsins(opts.configHoldings || [], opts.holdings).has(isin);
          if (usual) section.querySelector('[data-usual-etfs]')!.append(row);
          else {
            section.querySelector<HTMLDetailsElement>('.snap-etf-other')!.open = true;
            section.querySelector('.js-snapd-extra')!.before(row);
          }
          input.value = '';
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
      (input) => input.dataset.pdfCurrency || (eurMode?.checked ? 'EUR' : fieldCurrency(input)),
      () => {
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
    _disposeImport = mountSnapshotImport(overlay.querySelector<HTMLElement>('.snap-pdf-import')!, {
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
        monthInput.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
  });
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
  return dialogAccounts
    .map((acct) => {
      const value = draft?.[acct.key];
      return `
        <div class="snap-dialog-account" role="group" aria-label="${esc(acct.label)}">
          <div class="dialog-field">
            <label class="form-label" for="snapd-acc-${esc(acct.key)}">${esc(acct.label)} (${esc(acct.currency)})</label>
            <input type="text" inputmode="decimal" id="snapd-acc-${esc(acct.key)}"
              data-account-key="${esc(acct.key)}"
              data-number="money"
              data-currency="${esc(acct.currency)}"
              class="form-input"
              aria-describedby="snapd-acc-${esc(acct.key)}-err${acct.showEtfBreakdown ? ` snapd-etf-${esc(acct.key)}-err` : ''}"
              value="${esc(prefillText(value))}"
              placeholder="${acct.currency !== 'EUR' ? `total value in ${esc(acct.currency)}` : 'total value'}">
            ${acct.currency !== 'EUR' ? `<span id="snapd-acc-${esc(acct.key)}-fx" class="note snapd-fx-hint" style="display:none" aria-live="polite"></span>` : ''}
            <span class="dialog-error dialog-error-compact" id="snapd-acc-${esc(acct.key)}-err"></span>
          </div>
          ${acct.showEtfBreakdown ? _renderEtfBreakdown(acct.key, holdings, configHoldings, draft) : ''}
        </div>`;
    })
    .join('');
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
        <input type="text" inputmode="decimal"
               id="snapd-etf-${esc(acctKey)}-${esc(pos.isin)}"
               data-etf-isin="${esc(pos.isin)}"
               data-number="money"
               data-acct-key="${esc(acctKey)}"
               data-position-account="${esc(acctKey)}"
               aria-label="${esc(`${_activeOpts?.accounts.find((a) => (a.id || a.key) === acctKey)?.label || acctKey} · ${pos.isin} · `)}${esc(getName(pos.isin, pos.name, pos.shortName))} holding value"
               class="form-input form-input-sm snap-etf-input"
               value="${esc(prefillText(value))}"
               placeholder="Value">
        <button type="button" class="btn btn-sm btn-ghost js-snapd-remove" data-acct-key="${esc(acctKey)}" aria-label="Remove holding ${esc(pos.isin)}">Remove</button>
      </div>`;
  };

  const contribHtml = `<div class="snap-etf-group" data-usual-etfs><div class="snap-etf-group-label">Usual holdings</div>${contributing.map(renderRow).join('')}</div>`;
  const otherHtml = `<details class="snap-etf-other"><summary>Other holdings</summary>${existingRows.length ? `<div class="snap-etf-group" role="group" aria-label="Existing holdings"><div class="snap-etf-group-label">Existing holdings</div>${existingRows.map(renderRow).join('')}</div>` : ''}<div class="snap-etf-group" role="group" aria-label="Manual entries"><div class="snap-etf-group-label">Manual entries</div>${manualRows.map(renderRow).join('')}<button type="button" class="btn btn-sm btn-ghost js-snapd-extra" data-acct-key="${esc(acctKey)}">Add holding</button><p class="note">Snapshot only · blank omits; 0 records zero.</p></div></details>`;

  const open = !!_activeOpts?.accounts.find((a) => (a.id || a.key) === acctKey)
    ?.isPrimaryInvestment;
  return `
    <div class="snap-etf-wrap">
      <button type="button" class="snap-etf-toggle btn btn-sm btn-ghost"
              data-acct-key="${esc(acctKey)}" aria-expanded="${open}" aria-controls="snapd-etf-section-${esc(acctKey)}">
        ${ROW_DISCLOSURE_ICON} Holdings breakdown<span class="snap-etf-count"> · ${rows.size} holding${rows.size === 1 ? '' : 's'}</span>
      </button>
      <div class="snap-etf-section" id="snapd-etf-section-${esc(acctKey)}"${open ? '' : ' hidden'}>
        ${contribHtml}${otherHtml}<div class="snap-etf-group"><label class="form-label" for="snapd-existing-${esc(acctKey)}">Add existing holding to this account</label><input id="snapd-existing-${esc(acctKey)}" class="form-input form-input-sm" data-add-existing data-acct-key="${esc(acctKey)}" placeholder="Search ISIN or holding name"><p class="note">Reuse the same ISIN across accounts. Record transfers in Notes.</p></div>
        <div class="snap-etf-recon" id="snapd-etf-recon-${esc(acctKey)}" style="display:none">
          <span class="snap-etf-recon-alloc">Allocated: <b>-</b></span>
          <span class="snap-etf-recon-sep">&middot;</span>
          <span class="snap-etf-recon-remain">Not in recorded holdings (cash or other): <b>-</b></span>
        </div>
        <span class="dialog-error dialog-error-compact" id="snapd-etf-${esc(acctKey)}-err" role="alert" tabindex="-1"></span>
      </div>
    </div>`;
}

function _renderManualEtfFields(acctKey: string, isin = '', value?: Snapshot[string]): string {
  const accountLabel = `${_activeOpts?.accounts.find((a) => (a.id || a.key) === acctKey)?.label || acctKey} · `;
  return `<input class="form-input form-input-sm" placeholder="ISIN" aria-label="${esc(accountLabel)}Other holding ISIN" data-extra-isin data-acct-key="${esc(acctKey)}" value="${esc(isin)}"><input class="form-input form-input-sm snap-etf-input" inputmode="decimal" placeholder="Value" aria-label="${esc(accountLabel)}Other holding value" data-number="money" data-etf-isin="${esc(isin)}" data-acct-key="${esc(acctKey)}" data-position-account="${esc(acctKey)}" value="${esc(prefillText(value))}"><button type="button" class="btn btn-sm btn-ghost js-snapd-remove" data-acct-key="${esc(acctKey)}" aria-label="Remove other holding">Remove</button>`;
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
  const isEtf = (key: string) => !!parsePositionKey(key);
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
      const extraIsin = input.parentElement?.querySelector<HTMLInputElement>('[data-extra-isin]');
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
        currencies[key] =
          closed && value === 0
            ? 'EUR'
            : input.dataset.pdfCurrency || (eurMode ? 'EUR' : acct.currency);
        if (currencies[key] !== currencies[acct.key]) sameCurrency = false;
      }
    }
    if (hasInvalidEtf) {
      _setSectionOpen(acct.key, true);
      section.querySelectorAll('details').forEach((d) => (d.open = true));
      setSectionErr(
        acct.key,
        closed
          ? 'This account is closed in this month. Clear or move nonzero holding values explicitly.'
          : 'Holding values must be finite non-negative numbers; use valid, unique ISINs (no duplicates).',
      );
      continue;
    }
    if (!anySet) continue;
    if (sameCurrency && Number.isFinite(totalVal) && allocated - totalVal > 0.005) {
      _setSectionOpen(acct.key, true);
      _updateRecon(acct.key);
      // Under the total, which is the field that gets focus.
      setErr(
        `snapd-acc-${acct.key}`,
        `${acct.label}: holding values (${fmtEur2(allocated)}) cannot exceed the account total (${fmtEur2(totalVal)}). Reduce holding values or increase the account total.`,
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
        '[aria-invalid="true"] ~ .dialog-error:not(:empty), [id^="snapd-etf-"][id$="-err"]:not(:empty)',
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
    const rateSummary = Object.entries(result.rates || {})
      .map(([currency, rate]) => `1 ${esc(currency)} = ${rate} EUR`)
      .join(': ');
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
    const missingValues = [...(fieldStatuses?.values() || [])].filter(
      (status) => status.kind === 'missing',
    ).length;
    const imported = sourceReview
      ? {
          ...sourceReview,
          fields: new Map(
            [...sourceReview.fields].filter(([key]) => typeof _reviewed![key] === 'number'),
          ),
        }
      : undefined;
    const labelFor = (key: string): string => {
      const position = parsePositionKey(key);
      const isin = position?.isin || '';
      const baseLabel =
        accountByKey.get(key)?.label ||
        opts.configHoldings?.find((h) => h.isin === isin)?.name ||
        imported?.fields.get(key)?.name ||
        (isin ? `Holding ${isin}` : key);
      return position
        ? `${accountByKey.get(position.accountId)?.label || position.accountId} · ${baseLabel}`
        : baseLabel;
    };
    const renderValues = (entries: typeof numeric): string =>
      entries
        .map(([key, value]) => {
          const isin = parsePositionKey(key)?.isin || '';
          const source = imported?.fields.get(key);
          const label = labelFor(key);
          const detail = isin ? `<span class="snapd-review-isin">${esc(isin)}</span>` : '';
          const provenance = source
            ? `${source.before ? `Previously ${esc(source.before)} ${esc(source.beforeCurrency)} → ` : 'Added · '}${Number(value) === source.value ? 'Imported EUR' : 'Edited after import'}`
            : imported
              ? 'Retained · not verified by this statement'
              : '';
          const status = fieldStatuses?.get(key);
          return `<div data-review-search="${esc(`${label} ${isin}`.toLowerCase())}"><dt>${esc(label)}${status ? snapshotStatusBadge(status) : ''}${detail}${provenance ? `<span class="snapd-review-isin">${provenance}</span>` : ''}</dt><dd>${fmtEur2(Number(value))}</dd></div>`;
        })
        .join('');
    const accountValues = numeric.filter(([key]) => !isEtf(key));
    const etfValues = numeric
      .filter(([key]) => isEtf(key))
      .sort(([a], [b]) => Number(!!imported?.fields.has(b)) - Number(!!imported?.fields.has(a)));
    const allocation = etfValues.reduce((sum, [, value]) => sum + Number(value), 0);
    review.innerHTML = `
      <div class="snapd-review-header">
        <div class="dialog-title">Review snapshot: ${esc(fmtMon(date))}</div>
        <p class="snapd-review-context">Month-end balances · EUR</p>
      </div>
      ${outliers.map(([key, value]) => `<p class="snapd-review-warning" role="alert">${esc(labelFor(key))}: ${fmtEur2(Number(value))} is over 10 times ${Number(value) > Number(previous![key]) ? 'higher' : 'lower'} than ${fmtEur2(Number(previous![key]))} in ${esc(fmtMon(previous!.date))}. Check for a typo.</p>`).join('')}
      ${copiedUnchanged ? `<p class="snapd-review-warning" role="status">Copied from ${esc(fmtMon(opts.copiedFromMonth!))}. Values are unchanged; check before saving.</p>` : ''}
      ${staleEtfAccounts.length ? `<p class="snapd-review-warning" role="status">${esc(staleEtfAccounts.join(', '))}: the account total changed but its holding values did not. Update them, or the gain will be off.</p>` : ''}
      ${missingValues ? `<p class="snapd-review-warning" role="status">${missingValues} holding fields have no value and will be omitted, not recorded as zero. Back to edit to complete missing valuations.</p>` : ''}
      ${rateSummary ? `<p class="snapd-review-context">FX applied: ${rateSummary}</p>` : ''}
      ${replacing ? '<p class="snapd-review-warning" role="alert">Saving will replace the existing snapshot for this month.</p>' : ''}
      ${imported ? importReviewSummary(imported, numeric.filter(([key]) => !imported.fields.has(key)).length) : ''}
      <section class="snapd-review-section" aria-label="Account balances">
        <div class="section-label">Accounts</div>
        <dl class="snapd-review-values">${renderValues(accountValues)}</dl>
      </section>
      ${etfValues.length ? `<section class="snapd-review-section" aria-label="holding values"><div class="section-label">Holdings breakdown · ${etfValues.length} positions</div><dl class="snapd-review-values">${renderValues(etfValues.slice(0, 10))}</dl>${etfValues.length > 10 ? `<details class="snapd-review-more"><summary>Show ${etfValues.length - 10} more positions</summary><label class="form-label" for="snapd-review-search">Find remaining positions</label><input id="snapd-review-search" class="form-input" type="search"><dl class="snapd-review-values">${renderValues(etfValues.slice(10))}</dl></details>` : ''}</section>` : ''}
      ${`<div class="snapd-review-summary"><p class="snapd-review-context">Global recorded holding total: ${fmtEur2(allocation)}</p><dl class="snapd-review-values">${accounts
        .filter((a) => a.showEtfBreakdown)
        .map((a) => {
          const subtotal = etfValues
            .filter(([key]) => parsePositionKey(key)?.accountId === a.key)
            .reduce((sum, [, value]) => sum + Number(value), 0);
          return `<div><dt>${esc(a.label)} · recorded holdings / remainder</dt><dd>${fmtEur2(subtotal)} / ${fmtEur2(Number(_reviewed![a.key]) - subtotal)}</dd></div>`;
        })
        .join(
          '',
        )}</dl><p class="snapd-review-context">Remainder may be cash or unrecorded holdings. Check against your statement before saving.</p></div>`}
      ${_reviewed.notes ? `<p class="snapd-review-context snapd-review-notes"><strong>Notes:</strong> ${esc(_reviewed.notes)}</p>` : ''}`;
    review
      .querySelector<HTMLInputElement>('#snapd-review-search')
      ?.addEventListener('input', (event) => {
        const query = (event.target as HTMLInputElement).value.toLowerCase().trim();
        review
          .querySelectorAll<HTMLElement>('.snapd-review-more [data-review-search]')
          .forEach((row) => {
            row.hidden = !row.dataset.reviewSearch?.includes(query);
          });
      });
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
    remainWrap?.classList.remove('snap-etf-recon-warn', 'snap-etf-recon-ok');
    return;
  }
  if (allocEl) allocEl.textContent = fmtEur2(allocated);
  if (remainEl) remainEl.textContent = fmtEur2(remain);
  if (remainWrap) {
    remainWrap.classList.remove('snap-etf-recon-warn', 'snap-etf-recon-ok');
    remainWrap.classList.add(remain >= -0.005 ? 'snap-etf-recon-ok' : 'snap-etf-recon-warn');
  }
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
  hintEl.textContent = `≈ ${fmtEur2(val * rate)} EUR · rate: 1 ${currency} = ${fmtFixed(rate, 4)} EUR`;
  hintEl.style.display = '';
}

function _updateAllFxHints(overlay: HTMLElement, rates: Record<string, number>): void {
  if ((overlay.querySelector('#snapd-eur') as HTMLInputElement | null)?.checked) rates = {};
  const inputs = overlay.querySelectorAll<HTMLInputElement>('[data-account-key]');
  for (const input of Array.from(inputs)) {
    const acctKey = input.dataset.accountKey || '';
    if (acctKey) _updateFxHint(overlay, acctKey, input.value, rates);
  }
}

function renderFxPrefetchStatus(el: HTMLElement, result: SnapshotDialogFxPrefetchResult): void {
  el.classList.remove('snapd-fx-status--warn');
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
