import { formatNumberInput, numberFieldError, parseNumberInput } from '../number';
import { DEFAULT_ITEM_COLOR } from '../colors';
/**
 * Promise-based add/edit account modal. All fields visible at once with inline validation.
 * Resolves with the Account draft on submit, or null on cancel/dismiss.
 */

import { esc } from '../utils';
import type { Account, ContribInterval } from '../types';
import { INTERVAL_LABELS } from '../model/contributions';
import { ACCOUNT_TYPES } from '../model/accountTypes';
import { isAccountOpenNow, normalizeAccountLabel } from '../model/accounts';
import type { AccountLifecycleOptions } from './accountLifecycleDialog';
import {
  bindColorInputs,
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { confirmDiscard } from './discardDialog';
import { infoTip, attachInfoTips } from './infoTip';
import {
  attachCombobox,
  setFieldValue,
  toComboOptions,
  trackUserEdits,
  type ComboOption,
} from './combobox';
import { countryOptions, currencyForCountry } from '../model/accountSuggestions';
import { normalizeCountry } from '../model/countryCurrency';

interface AccountDialogOptions {
  existing?: Account;
  /** Preselected for a new item. */
  color?: string;
  /** Suggestions for the institution autocomplete. */
  institutionSuggestions?: string[];
  /** Country of each known institution (only when unambiguous), filled when one is picked. */
  /** Currency used by the user's accounts per country; built-in defaults cover the rest. */
  countryLinks?: Record<string, string>;
  /** Suggestions for the country autocomplete. */
  countrySuggestions?: string[];
  /** Suggestions for the group autocomplete. */
  groupSuggestions?: string[];
  /** Suggestions for the currency autocomplete (ISO 4217 codes). */
  currencySuggestions?: string[];
  /** Existing account labels excluding the record being edited. */
  existingLabels?: string[];
  onLifecycle?: (mode: AccountLifecycleOptions['mode']) => void;
  onRemove?: () => void;
  /** Set on a new user's first account; offers restoring a backup instead. */
  onRestore?: () => void;
}

let _activeExisting: Account | undefined = undefined;
let _activeExistingLabelsList: string[] = [];
const _dialog = createDialogController<Account | null>(null, {
  overlaySelector: '.acct-dialog-overlay',
  reset: () => {
    _activeExisting = undefined;
    _activeExistingLabelsList = [];
  },
});

export function accountDialog(opts: AccountDialogOptions = {}): Promise<Account | null> {
  return new Promise<Account | null>((resolve) => {
    _dialog.begin(resolve);
    _activeExisting = opts.existing;
    _activeExistingLabelsList = opts.existingLabels ?? [];
    const existing = opts.existing;
    const title = existing ? 'Edit account' : 'Add account';

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay acct-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'acct-dialog-title');

    const typeOptions = ACCOUNT_TYPES.map(
      (t) =>
        `<option value="${esc(t.value)}" ${(existing?.moneyType || 'cash') === t.value ? 'selected' : ''}>${esc(t.label)}</option>`,
    ).join('');

    const intervalOptions = Object.entries(INTERVAL_LABELS)
      .map(
        ([val, label]) =>
          `<option value="${val}" ${(existing?.contribInterval || 'monthly') === val ? 'selected' : ''}>${label}</option>`,
      )
      .join('');

    const isPrimary = existing?.isPrimaryInvestment ?? false;
    const isLocked = existing?.locked ?? false;
    const advancedOpen =
      !!existing &&
      ((existing.annualReturnPct ?? 0) !== 0 ||
        (existing.contribAmount ?? 0) !== 0 ||
        (existing.extraContrib ?? 0) !== 0 ||
        (existing.contribInterval || 'monthly') !== 'monthly' ||
        !!existing.group ||
        (existing.color || DEFAULT_ITEM_COLOR).toLowerCase() !== DEFAULT_ITEM_COLOR);

    overlay.innerHTML = `
      <div class="dialog-card acct-dialog-card">
        <div class="dialog-header">
          <div class="dialog-title" id="acct-dialog-title">${esc(title)}</div>
          ${opts.onRestore ? '<p class="note">Step 1 of 2: add an account, then your first snapshot. Already have a backup? <button type="button" class="btn-link js-acctd-restore">Restore it instead</button></p>' : ''}
        </div>
        <div class="dialog-fields">
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="dialog-label" for="acctd-label">Name</label>
              <input type="text" id="acctd-label" class="form-input dialog-input"
                value="${esc(existing?.label || '')}" placeholder="e.g. Main ETF portfolio">
              <span class="dialog-error" id="acctd-label-err"></span>
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field">
              <label class="dialog-label" for="acctd-type">Type</label>
              <select id="acctd-type" class="form-input dialog-input">${typeOptions}</select>
            </div>
            <div class="dialog-field dialog-field-wide">
              <label class="dialog-label" for="acctd-institution">Institution</label>
              <input type="text" id="acctd-institution" class="form-input dialog-input"
                value="${esc(existing?.institution || '')}" placeholder="e.g. Trade Republic"
                autocomplete="off">
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="dialog-label" for="acctd-country">
                Country${infoTip('Where the account is held. Picking a country suggests its currency; you can still change the currency.')}
              </label>
              <input type="text" id="acctd-country" class="form-input dialog-input"
                value="${esc(existing?.country || '')}" placeholder="e.g. Germany"
                autocomplete="off">
            </div>
            <div class="dialog-field">
              <label class="dialog-label" for="acctd-currency">
                Currency${infoTip('ISO 4217 code for the account denomination, e.g. USD. Balances entered in this currency are converted to EUR when saving a snapshot.')}
              </label>
              <input type="text" id="acctd-currency" class="form-input dialog-input dialog-input-uppercase"
                value="${esc(existing?.currency || 'EUR')}" placeholder="EUR" maxlength="10"
                autocomplete="off">
              <span class="dialog-error" id="acctd-currency-err"></span>
            </div>
          </div>
          ${existing ? `<p class="note" id="acctd-history-warning">Edits apply to all months${infoTip('Changing type, country or currency also changes how past months are shown. It does not move any money.')}</p>` : ''}
          <div class="dialog-subhead">Tracking &amp; access</div>
          <div class="dialog-field">
            <div class="dialog-check">
              <label class="dialog-label dialog-check">
                <input type="checkbox" id="acctd-primary" ${isPrimary ? 'checked' : ''}>
                Primary investment
              </label>
              ${infoTip('Used to split net-worth growth into contributions vs market returns. Only investment-type accounts should be marked.')}
            </div>
            <p class="note dialog-note" id="acctd-primary-note" style="${isPrimary ? '' : 'display:none'}">Its contribution comes from the Holdings card.</p>
          </div>
          <div class="dialog-field">
            <div class="dialog-check">
              <label class="dialog-label dialog-check">
                <input type="checkbox" id="acctd-locked" ${isLocked ? 'checked' : ''}>
                Locked until retirement
              </label>
              ${infoTip('Funds not accessible until retirement. Used to separate liquid net worth from locked retirement assets.')}
            </div>
          </div>
          <div id="acctd-locked-block" aria-live="polite" style="${isLocked ? '' : 'display:none'}">
            <div class="dialog-row">
              <div class="dialog-field">
                <label class="dialog-label" for="acctd-locked-until">
                  Accessible from (year)${infoTip('The year when funds in this account become accessible.')}
                </label>
                <input type="number" id="acctd-locked-until" class="form-input dialog-input"
                  value="${esc(existing?.lockedUntil || '')}" min="2025" max="2100" step="1" placeholder="e.g. 2055">
                <span class="dialog-error" id="acctd-locked-until-err"></span>
              </div>
            </div>
          </div>
          <details class="dialog-optional"${advancedOpen ? ' open' : ''}>
            <summary>Advanced options</summary>
            <div class="dialog-optional-body">
              <div class="dialog-subhead">Forecast</div>
              <div class="dialog-row">
                <div class="dialog-field">
                  <label class="dialog-label" for="acctd-return">
                    Annual return (%/yr)${infoTip("Used for this account's slice of the 5-year forecast. Cash/savings are typically 0% unless they earn interest.")}
                  </label>
                  <input type="text" id="acctd-return" class="form-input dialog-input"
                    value="${esc(formatNumberInput(existing?.annualReturnPct ?? 0, 'decimal'))}" placeholder="0">
                  <span class="dialog-error" id="acctd-return-err"></span>
                </div>
              </div>
              <div id="acctd-contrib-block" aria-live="polite" style="${isPrimary ? 'display:none' : ''}">
                <div class="dialog-row">
                  <div class="dialog-field">
                    <label class="dialog-label" for="acctd-contrib">
                      Contribution (€)${infoTip('How much moves into this account each time, at the interval below. Amounts are in EUR.')}
                    </label>
                    <input type="text" inputmode="decimal" id="acctd-contrib" class="form-input dialog-input"
                      value="${esc(formatNumberInput(existing?.contribAmount ?? 0, 'money'))}" placeholder="0">
                <span class="dialog-error" id="acctd-contrib-err"></span>
                  </div>
                  <div class="dialog-field">
                    <label class="dialog-label" for="acctd-interval">Interval</label>
                    <select id="acctd-interval" class="form-input dialog-input">${intervalOptions}</select>
                  </div>
                </div>
              </div>
              <div class="dialog-row">
                <div class="dialog-field">
                <label class="dialog-label" for="acctd-extra-contrib">
                  Extra contribution (€)${infoTip('Added on top each time, at the same interval (monthly for the primary investment): employer match, state subsidy, etc.')}
                </label>
                <input type="text" inputmode="decimal" id="acctd-extra-contrib" class="form-input dialog-input"
                  value="${esc(formatNumberInput(existing?.extraContrib ?? 0, 'money'))}" placeholder="0">
                <span class="dialog-error" id="acctd-extra-contrib-err"></span>
                </div>
              </div>
              <div class="dialog-subhead">Chart grouping &amp; appearance</div>
              <div class="dialog-row">
                <div class="dialog-field dialog-field-wide">
                  <label class="dialog-label" for="acctd-group">Group</label>
                  <input type="text" id="acctd-group" class="form-input dialog-input"
                    value="${esc(existing?.group || '')}" placeholder="e.g. Retirement"
                    autocomplete="off">
                </div>
                <div class="dialog-field dialog-field-compact">
                  <label class="dialog-label" for="acctd-color-hex">Color</label>
                  <div class="color-picker-wrap">
                    <input type="color" id="acctd-color" class="color-picker-swatch"
                      value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" aria-label="Color picker">
                    <input type="text" id="acctd-color-hex" class="form-input dialog-input color-picker-hex"
                      value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" placeholder="${DEFAULT_ITEM_COLOR}" maxlength="7">
                  </div>
                </div>
              </div>
            </div>
          </details>
          ${
            existing?.id && opts.onLifecycle
              ? `<details class="dialog-optional" id="acctd-lifecycle">
            <summary>Account status</summary>
            <div class="dialog-optional-body">
              <p class="note">${isAccountOpenNow(existing) ? 'Open' : 'Closed'} · Closing preserves balances and history.</p>
              ${(existing.closedPeriods || []).length ? `<div class="note">${existing.closedPeriods!.map((period) => `Closed from ${esc(period.closedFromMonth)}${period.reopenedFromMonth ? ` · Reopened ${esc(period.reopenedFromMonth)}` : ''}`).join('<br>')}</div>` : ''}
              <div class="dialog-row">
                <button type="button" class="btn btn-sm btn-outline js-acctd-lifecycle" data-mode="${isAccountOpenNow(existing) ? 'close' : 'reopen'}">${isAccountOpenNow(existing) ? 'Close account…' : 'Reopen account…'}</button>
                ${(existing.closedPeriods || []).length ? `<button type="button" class="btn btn-sm btn-outline js-acctd-lifecycle" data-mode="correct">Correct dates…</button>` : ''}
              </div>
              <p class="note" id="acctd-lifecycle-note">Changes are reviewed separately, then saved with Save in Accounts.</p>
            </div>
          </details>`
              : ''
          }
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-acctd-cancel">Cancel</button>
          <button class="btn btn-sm btn-primary js-acctd-submit">${existing ? 'Update draft' : 'Add to draft'}</button>
        </div>
      </div>`;

    const combo = (id: string, options: ComboOption[]): void => {
      const input = overlay.querySelector<HTMLInputElement>('#' + id);
      if (input) attachCombobox(input, options);
    };
    const countryLinks = opts.countryLinks ?? {};
    combo('acctd-institution', toComboOptions(opts.institutionSuggestions ?? []));
    combo('acctd-currency', toComboOptions(opts.currencySuggestions ?? []));
    combo('acctd-country', countryOptions(opts.countrySuggestions ?? [], countryLinks));
    // Country → currency, one way: the country sets the currency until the user types or
    // picks a currency themselves; changing the currency never touches the country.
    const countryInput = overlay.querySelector<HTMLInputElement>('#acctd-country');
    const currencyInput = overlay.querySelector<HTMLInputElement>('#acctd-currency');
    if (countryInput && currencyInput) {
      trackUserEdits(currencyInput);
      const initialCountry = normalizeCountry(countryInput.value);
      const initialCurrency = currencyInput.value;
      const syncCurrency = (): void => {
        if (currencyInput.dataset.userEdited) return;
        const country = countryInput.value;
        const next =
          normalizeCountry(country) === initialCountry
            ? initialCurrency
            : (currencyForCountry(country, countryLinks) ?? initialCurrency);
        setFieldValue(currencyInput, next);
      };
      countryInput.addEventListener('input', syncCurrency);
      countryInput.addEventListener('change', syncCurrency);
    }
    combo('acctd-group', toComboOptions(opts.groupSuggestions ?? []));

    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(null),
      onCancel: () => _dismiss(null),
      onSubmit: _submit,
      cancelSelector: '.js-acctd-cancel',
      confirmDiscard,
      submitSelector: '.js-acctd-submit',
      initialFocusSelector: '#acctd-label',
      onRemove: existing ? opts.onRemove : undefined,
    });
    attachInfoTips(overlay);
    overlay.querySelector('.js-acctd-restore')?.addEventListener('click', () => {
      _dismiss(null);
      opts.onRestore?.();
    });
    bindColorInputs(overlay, 'acctd-color', 'acctd-color-hex');
    overlay.querySelectorAll<HTMLButtonElement>('.js-acctd-lifecycle').forEach((button) => {
      button.addEventListener('click', () => {
        const mode = button.dataset.mode as AccountLifecycleOptions['mode'];
        _dismiss(null);
        opts.onLifecycle!(mode);
      });
    });
    const disableLifecycleWhileEditing = () => {
      overlay.querySelectorAll<HTMLButtonElement>('.js-acctd-lifecycle').forEach((button) => {
        button.disabled = true;
      });
      const note = overlay.querySelector('#acctd-lifecycle-note');
      if (note) note.textContent = 'Update this draft before changing account status.';
    };
    overlay.addEventListener('input', disableLifecycleWhileEditing);
    overlay.addEventListener('change', disableLifecycleWhileEditing);

    // Primary investment: its contribution comes from Holdings, so swap the block for a note
    const primaryCb = overlay.querySelector('#acctd-primary') as HTMLInputElement | null;
    const contribBlock = overlay.querySelector('#acctd-contrib-block') as HTMLElement | null;
    const primaryNote = overlay.querySelector('#acctd-primary-note') as HTMLElement | null;
    primaryCb?.addEventListener('change', () => {
      if (contribBlock) contribBlock.style.display = primaryCb.checked ? 'none' : '';
      if (primaryNote) primaryNote.style.display = primaryCb.checked ? '' : 'none';
    });

    // Locked toggle, show/hide locked block
    const lockedCb = overlay.querySelector('#acctd-locked') as HTMLInputElement | null;
    const lockedBlock = overlay.querySelector('#acctd-locked-block') as HTMLElement | null;
    lockedCb?.addEventListener('change', () => {
      if (lockedBlock) lockedBlock.style.display = lockedCb.checked ? '' : 'none';
    });
  });
}

function _submit(): void {
  const overlay = _dialog.overlay();
  if (!overlay) return;

  const { get, getChecked, setErr } = makeDialogHelpers(overlay);

  ['acctd-label', 'acctd-return', 'acctd-currency', 'acctd-locked-until'].forEach((f) =>
    setErr(f, ''),
  );

  const labelVal = get('acctd-label');
  const typeVal = get('acctd-type') || 'cash';
  const institutionVal = get('acctd-institution');
  const countryVal = get('acctd-country');
  const groupVal = get('acctd-group');
  const currencyRaw = get('acctd-currency');
  const currencyVal = (currencyRaw || 'EUR').trim().toUpperCase() || 'EUR';
  const colorVal = get('acctd-color-hex') || get('acctd-color') || DEFAULT_ITEM_COLOR;
  const returnRaw = get('acctd-return');
  const isPrimary = getChecked('acctd-primary');
  const isLocked = getChecked('acctd-locked');
  const contribRaw = get('acctd-contrib');
  const intervalVal = get('acctd-interval') || 'monthly';
  const lockedUntilVal = get('acctd-locked-until');
  const extraContribRaw = get('acctd-extra-contrib');

  let valid = true;

  if (!labelVal) {
    setErr('acctd-label', 'Name is required.');
    valid = false;
  } else if (!/[a-zA-Z0-9]/.test(labelVal)) {
    setErr('acctd-label', 'Name must contain at least one letter or digit.');
    valid = false;
  } else {
    const normalized = normalizeAccountLabel(labelVal);
    const existingLabels = new Set(_activeExistingLabelsList.map(normalizeAccountLabel));
    if (existingLabels.has(normalized)) {
      setErr('acctd-label', 'This account name is already defined in another account.');
      valid = false;
    }
  }

  if (!/^[A-Z]{3}$/.test(currencyVal)) {
    setErr('acctd-currency', '3-letter code (e.g. EUR).');
    valid = false;
  }

  if (isLocked && !/^20\d{2}$/.test(lockedUntilVal)) {
    setErr('acctd-locked-until', 'Enter the four-digit year, e.g. 2055.');
    valid = false;
  }

  const returnPct = returnRaw !== '' ? parseNumberInput(returnRaw, 'decimal') : 0;
  for (const [id, error] of [
    ['acctd-return', numberFieldError(returnRaw, 'decimal', -100, 100)],
    ['acctd-contrib', isPrimary ? '' : numberFieldError(contribRaw, 'money', 0)],
    ['acctd-extra-contrib', numberFieldError(extraContribRaw, 'money', 0)],
  ]) {
    setErr(id, error);
    if (error) valid = false;
  }

  if (!valid) {
    focusFirstInvalid(overlay);
    return;
  }

  const existing = _activeExisting;
  const draft: Account = {
    ...existing,
    id: existing?.id,
    label: labelVal,
    moneyType: typeVal,
    institution: institutionVal,
    country: countryVal,
    group: groupVal,
    color: /^#[0-9a-fA-F]{6}$/.test(colorVal) ? colorVal : existing?.color || DEFAULT_ITEM_COLOR,
    isPrimaryInvestment: isPrimary,
    order: existing?.order,
    annualReturnPct: isNaN(returnPct) ? 0 : returnPct,
    contribAmount: isPrimary ? 0 : parseNumberInput(contribRaw, 'money') || 0,
    contribInterval: isPrimary ? 'monthly' : ((intervalVal || 'monthly') as ContribInterval),
    locked: isLocked,
    // Kept when unlocked, so ticking Locked again brings the year back.
    lockedUntil: lockedUntilVal,
    extraContrib: parseNumberInput(extraContribRaw, 'money') || 0,
    currency: currencyVal,
    closedPeriods: existing?.closedPeriods?.map((period) => ({ ...period })),
  };

  _dismiss(draft);
}

function _dismiss(result: Account | null): void {
  _dialog.dismiss(result);
}
