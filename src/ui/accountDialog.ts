import { t } from '../i18n';
import { formatNumberInput, numberFieldError, parseNumberInput } from '../number';
import { DEFAULT_ITEM_COLOR } from '../colors';
/**
 * Promise-based add/edit account modal. All fields visible at once with inline validation.
 * Resolves with the Account draft on submit, or null on cancel/dismiss.
 */

import { esc } from '../utils';
import type { Account, ContribInterval } from '../types';
import { INTERVAL_LABELS } from '../model/contributions';
import { ACCOUNT_TYPES, shortAccountType } from '../model/accountTypes';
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
import { bindDialogTabs, dialogHeaderHtml, dialogTabsHtml, suffixed } from './dialogParts';
import { bindYearField, yearFieldHtml } from './yearField';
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

function _subtitle(institution: string | undefined, type: string): string {
  return [institution?.trim(), shortAccountType(type)].filter(Boolean).join(' · ');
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
    const title = existing ? t.dialogs.account.editTitle : t.dialogs.account.addTitle;

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay acct-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'acct-dialog-title');

    const typeOptions = ACCOUNT_TYPES.map(
      (type) =>
        `<option value="${esc(type.value)}" ${(existing?.moneyType || 'cash') === type.value ? 'selected' : ''}>${esc(type.label)}</option>`,
    ).join('');

    const intervalOptions = Object.entries(INTERVAL_LABELS)
      .map(
        ([val, label]) =>
          `<option value="${val}" ${(existing?.contribInterval || 'monthly') === val ? 'selected' : ''}>${label}</option>`,
      )
      .join('');

    const isPrimary = existing?.isPrimaryInvestment ?? false;
    const isLocked = existing?.locked ?? false;
    const isOpen = existing ? isAccountOpenNow(existing) : true;
    const canChangeStatus = !!existing?.id && !!opts.onLifecycle;
    const periods = existing?.closedPeriods ?? [];
    const initialType = existing?.moneyType || 'cash';

    overlay.innerHTML = `
      <div class="dialog-card acct-dialog-card">
        ${dialogHeaderHtml({
          titleId: 'acct-dialog-title',
          title,
          subtitle: _subtitle(existing?.institution, initialType),
          aside: canChangeStatus
            ? `<button type="button" class="badge dialog-status ${isOpen ? 'b-active' : 'b-closed'} js-acctd-lifecycle" data-mode="${isOpen ? 'close' : 'reopen'}" title="${isOpen ? t.dialogs.account.closeThis : t.dialogs.account.reopenThis}">${isOpen ? t.dialogs.account.open : t.dialogs.account.closed}</button>`
            : '',
        })}
        ${opts.onRestore ? `<p class="note">${t.dialogs.account.firstStep} <button type="button" class="btn-link js-acctd-restore">${t.dialogs.account.restoreInstead}</button></p>` : ''}
        ${dialogTabsHtml(
          [
            { value: 'details', label: t.dialogs.account.tabs.details },
            { value: 'tracking', label: t.dialogs.account.tabs.tracking },
            { value: 'appearance', label: t.dialogs.account.tabs.appearance },
          ],
          'details',
        )}
        <div class="dialog-fields">
          <div class="dialog-panel" data-panel="details">
            <div class="dialog-row">
              <div class="dialog-field dialog-field-wide">
                <label class="form-label" for="acctd-label">${t.dialogs.account.name}</label>
                <input type="text" id="acctd-label" class="form-input"
                  value="${esc(existing?.label || '')}" placeholder="${t.dialogs.account.namePlaceholder}">
                <span class="dialog-error" id="acctd-label-err"></span>
              </div>
            </div>
            <div class="dialog-row">
              <div class="dialog-field">
                <label class="form-label" for="acctd-type">${t.dialogs.account.type}</label>
                <select id="acctd-type" class="form-input">${typeOptions}</select>
              </div>
              <div class="dialog-field dialog-field-wide">
                <label class="form-label" for="acctd-institution">${t.dialogs.account.institution}</label>
                <input type="text" id="acctd-institution" class="form-input"
                  value="${esc(existing?.institution || '')}" placeholder="${t.dialogs.account.institutionPlaceholder}"
                  autocomplete="off">
              </div>
            </div>
            <div class="dialog-row">
              <div class="dialog-field dialog-field-wide">
                <label class="form-label" for="acctd-country">
                  ${t.dialogs.account.country}${infoTip(t.dialogs.account.countryTip)}
                </label>
                <input type="text" id="acctd-country" class="form-input"
                  value="${esc(existing?.country || '')}" placeholder="${t.dialogs.account.countryPlaceholder}"
                  autocomplete="off">
              </div>
              <div class="dialog-field">
                <label class="form-label" for="acctd-currency">
                  ${t.dialogs.account.currency}${infoTip(t.dialogs.account.currencyTip)}
                </label>
                <input type="text" id="acctd-currency" class="form-input dialog-input-uppercase"
                  value="${esc(existing?.currency || 'EUR')}" placeholder="EUR" maxlength="10"
                  autocomplete="off">
                <span class="dialog-error" id="acctd-currency-err"></span>
              </div>
            </div>
            ${existing ? `<p class="note" id="acctd-history-warning">${t.dialogs.account.allMonths}${infoTip(t.dialogs.account.allMonthsTip)}</p>` : ''}
            ${
              canChangeStatus && periods.length
                ? `<div class="note" id="acctd-lifecycle">${periods
                    .map((period) =>
                      period.reopenedFromMonth
                        ? t.dialogs.account.closedAndReopened(
                            esc(period.closedFromMonth),
                            esc(period.reopenedFromMonth),
                          )
                        : t.dialogs.account.closedFrom(esc(period.closedFromMonth)),
                    )
                    .join('<br>')}
              <br><button type="button" class="btn-link js-acctd-lifecycle" data-mode="correct">${t.dialogs.account.correctDates}</button></div>`
                : ''
            }
          </div>
          <div class="dialog-panel" data-panel="tracking" hidden>
            <div class="dialog-field" id="acctd-primary-field" ${initialType === 'investment' ? '' : 'hidden'}>
              <div class="dialog-check">
                <label class="form-label dialog-check">
                  <input type="checkbox" id="acctd-primary" ${isPrimary ? 'checked' : ''}>
                  ${t.dialogs.account.primary}
                </label>
                ${infoTip(t.dialogs.account.primaryTip)}
              </div>
            </div>
            <div class="dialog-inline">
              <div class="dialog-check">
                <label class="form-label dialog-check">
                  <input type="checkbox" id="acctd-locked" ${isLocked ? 'checked' : ''}>
                  ${t.dialogs.account.locked}
                </label>
                ${infoTip(t.dialogs.account.lockedTip)}
              </div>
              <span id="acctd-locked-block" class="dialog-inline" style="${isLocked ? '' : 'display:none'}">
                <span class="form-label">${t.dialogs.account.from}</span>
                ${yearFieldHtml('acctd-locked-until', esc(existing?.lockedUntil || ''), t.dialogs.account.yearPlaceholder)}
              </span>
            </div>
            <span class="dialog-error" id="acctd-locked-until-err"></span>
            <div class="dialog-subhead">${t.dialogs.account.forecast}</div>
            <div class="dialog-row">
              <div class="dialog-field" id="acctd-contrib-block">
                <label class="form-label" for="acctd-contrib">
                  ${t.dialogs.account.contribution}${infoTip(t.dialogs.account.contributionTip)}
                </label>
                <input type="text" id="acctd-contrib-managed" class="form-input dialog-readonly"
                  value="${t.dialogs.account.managedInHoldings}" disabled style="${isPrimary ? '' : 'display:none'}">
                <div id="acctd-contrib-input" style="${isPrimary ? 'display:none' : ''}">${suffixed(
                  `<input type="text" inputmode="decimal" id="acctd-contrib" data-number="money" class="form-input"
                    value="${esc(formatNumberInput(existing?.contribAmount ?? 0, 'money'))}" placeholder="0">`,
                  '€',
                )}</div>
                <span class="dialog-error" id="acctd-contrib-err"></span>
              </div>
              <div class="dialog-field" id="acctd-interval-block" style="${isPrimary ? 'display:none' : ''}">
                <label class="form-label" for="acctd-interval">${t.dialogs.account.interval}</label>
                <select id="acctd-interval" class="form-input">${intervalOptions}</select>
              </div>
            </div>
            <div class="dialog-row">
              <div class="dialog-field">
                <label class="form-label" for="acctd-extra-contrib">
                  ${t.dialogs.account.extra}${infoTip(t.dialogs.account.extraTip)}
                </label>
                ${suffixed(
                  `<input type="text" inputmode="decimal" id="acctd-extra-contrib" data-number="money" class="form-input"
                    value="${esc(formatNumberInput(existing?.extraContrib ?? 0, 'money'))}" placeholder="0">`,
                  '€',
                )}
                <span class="dialog-error" id="acctd-extra-contrib-err"></span>
              </div>
              <div class="dialog-field">
                <label class="form-label" for="acctd-return">
                  ${t.dialogs.account.annualReturn}${infoTip(t.dialogs.account.annualReturnTip)}
                </label>
                ${suffixed(
                  `<input type="text" id="acctd-return" data-number="decimal" class="form-input"
                    value="${esc(formatNumberInput(existing?.annualReturnPct ?? 0, 'decimal'))}" placeholder="0">`,
                  t.misc.propertyDialog.rateUnit,
                )}
                <span class="dialog-error" id="acctd-return-err"></span>
              </div>
            </div>
          </div>
          <div class="dialog-panel" data-panel="appearance" hidden>
            <div class="dialog-row">
              <div class="dialog-field dialog-field-wide">
                <label class="form-label" for="acctd-group">${t.dialogs.account.group}${infoTip(t.dialogs.account.groupTip)}</label>
                <input type="text" id="acctd-group" class="form-input"
                  value="${esc(existing?.group || '')}" placeholder="${t.dialogs.account.groupPlaceholder}"
                  autocomplete="off">
              </div>
              <div class="dialog-field dialog-field-compact">
                <label class="form-label" for="acctd-color-hex">${t.dialogs.color}</label>
                <div class="color-picker-wrap">
                  <input type="color" id="acctd-color" class="color-picker-swatch"
                    value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" aria-label="${t.dialogs.colorPicker}">
                  <input type="text" id="acctd-color-hex" class="form-input color-picker-hex"
                    value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" placeholder="${DEFAULT_ITEM_COLOR}" maxlength="7">
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-acctd-cancel">${t.common.cancel}</button>
          <button class="btn btn-sm btn-primary js-acctd-submit">${existing ? t.dialogs.updateDraft : t.dialogs.addToDraft}</button>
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
    // Closing or reopening is reviewed separately and would drop unsaved edits, so it waits for them.
    const lockLifecycle = (): void => {
      overlay.querySelectorAll<HTMLButtonElement>('.js-acctd-lifecycle').forEach((button) => {
        button.disabled = true;
        button.title = t.dialogs.account.updateBeforeStatus;
      });
    };
    overlay.addEventListener('input', lockLifecycle);
    overlay.addEventListener('change', lockLifecycle);
    bindDialogTabs(overlay);
    bindYearField(overlay.querySelector<HTMLInputElement>('#acctd-locked-until')!, [2025, 2100]);
    const typeSelect = overlay.querySelector<HTMLSelectElement>('#acctd-type')!;
    const institutionInput = overlay.querySelector<HTMLInputElement>('#acctd-institution')!;
    const primaryField = overlay.querySelector<HTMLElement>('#acctd-primary-field')!;
    const syncType = (): void => {
      primaryField.hidden = typeSelect.value !== 'investment';
      syncPrimary();
    };
    const subtitle = overlay.querySelector<HTMLElement>('.dialog-subtitle')!;
    const syncSubtitle = (): void => {
      subtitle.textContent = _subtitle(institutionInput.value, typeSelect.value);
    };
    typeSelect.addEventListener('change', () => {
      syncType();
      syncSubtitle();
    });
    institutionInput.addEventListener('input', syncSubtitle);
    institutionInput.addEventListener('change', syncSubtitle);

    // A primary investment gets its contribution from Holdings: the field turns read-only.
    const primaryCb = overlay.querySelector<HTMLInputElement>('#acctd-primary')!;
    const syncPrimary = (): void => {
      const primary = primaryCb.checked && typeSelect.value === 'investment';
      show('#acctd-contrib-managed', primary);
      show('#acctd-contrib-input', !primary);
      show('#acctd-interval-block', !primary);
    };
    const show = (selector: string, on: boolean): void => {
      overlay.querySelector<HTMLElement>(selector)!.style.display = on ? '' : 'none';
    };
    primaryCb.addEventListener('change', syncPrimary);
    syncPrimary();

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
  const isPrimary = getChecked('acctd-primary') && typeVal === 'investment';
  const isLocked = getChecked('acctd-locked');
  const contribRaw = get('acctd-contrib');
  const intervalVal = get('acctd-interval') || 'monthly';
  const lockedUntilVal = get('acctd-locked-until');
  const extraContribRaw = get('acctd-extra-contrib');

  let valid = true;

  if (!labelVal) {
    setErr('acctd-label', t.dialogs.account.nameRequired);
    valid = false;
  } else if (!/[a-zA-Z0-9]/.test(labelVal)) {
    setErr('acctd-label', t.dialogs.account.nameNeedsLetter);
    valid = false;
  } else {
    const normalized = normalizeAccountLabel(labelVal);
    const existingLabels = new Set(_activeExistingLabelsList.map(normalizeAccountLabel));
    if (existingLabels.has(normalized)) {
      setErr('acctd-label', t.dialogs.account.nameTaken);
      valid = false;
    }
  }

  if (!/^[A-Z]{3}$/.test(currencyVal)) {
    setErr('acctd-currency', t.dialogs.account.currencyCode);
    valid = false;
  }

  if (isLocked && !/^20\d{2}$/.test(lockedUntilVal)) {
    setErr('acctd-locked-until', t.dialogs.account.yearRequired);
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
