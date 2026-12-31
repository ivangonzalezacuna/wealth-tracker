import { isRecordableDate } from '../import/parse';
import { allowSyncWrite } from '../app/bridge';
import { esc, localToday, fmtFixed } from '../utils';
import { currencyUnit, suffixed } from './dialogParts';
import { formatNumberInput, numberError, parseNumberInput, type NumberKind } from '../number';
import type { SecuritySuggestionPair, SecuritySuggestions } from '../model/securitySuggestions';
import { IDENTIFIER_HINT, isValidIdentifier, normalizeISIN } from '../model/isin';
import { TxType } from '../types';
import type { Transaction, FxRateRecord } from '../types';
import {
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { confirmDiscard } from './discardDialog';
import { t } from '../i18n';
import { txTypeLabel } from '../model/txTypeLabel';
import { attachSecurityAutocomplete } from './securityAutocomplete';
import { attachCombobox, toComboOptions } from './combobox';
import { resolveRate } from '../fx';

let _activeExisting: Transaction | undefined = undefined;
let _activeCheck: TransactionDialogOptions['check'];
let _activeCommit: TransactionDialogOptions['commit'];
let _saving = false;
let _activeSuggestionPairs: SecuritySuggestionPair[] = [];
const _dialog = createDialogController<Transaction | null>(null, {
  overlaySelector: '.tx-dialog-overlay',
  reset: () => {
    _activeExisting = undefined;
    _activeSuggestionPairs = [];
    _saving = false;
  },
});

const TX_TYPES = Object.values(TxType);
const SECURITY_TYPES: ReadonlySet<Transaction['type']> = new Set([
  TxType.BUY,
  TxType.SELL,
  TxType.DIVIDEND,
  TxType.SPLIT,
  TxType.FEE,
  TxType.TAX,
]);
const SHARES_TYPES: ReadonlySet<Transaction['type']> = new Set([
  TxType.BUY,
  TxType.SELL,
  TxType.SPLIT,
]);
const NAME_TYPES: ReadonlySet<Transaction['type']> = new Set([...SHARES_TYPES, TxType.DIVIDEND]);
const FEE_TYPES: ReadonlySet<Transaction['type']> = new Set([TxType.BUY, TxType.SELL]);
const TAX_TYPES: ReadonlySet<Transaction['type']> = new Set([
  TxType.BUY,
  TxType.SELL,
  TxType.DIVIDEND,
  TxType.INTEREST,
  TxType.TAX,
]);
const FX_TYPES: ReadonlySet<Transaction['type']> = new Set([
  TxType.BUY,
  TxType.SELL,
  TxType.DIVIDEND,
  TxType.INTEREST,
  TxType.FEE,
  TxType.TAX,
]);

const AMOUNT_SIGN: Partial<Record<string, 1 | -1>> = {
  [TxType.BUY]: -1,
  [TxType.SELL]: 1,
  [TxType.DEPOSIT]: 1,
  [TxType.WITHDRAWAL]: -1,
};
const POSITIVE_SHARES: ReadonlySet<string> = new Set([TxType.BUY, TxType.SELL, TxType.SPLIT]);

interface TransactionDialogOptions {
  existing?: Transaction;
  suggestions?: SecuritySuggestions;
  currencySuggestions?: string[];
  check?: (draft: Transaction) => string | null;
  /** Saves while the dialog stays open: false keeps it open, a string is shown as the reason. */
  commit?: (draft: Transaction) => Promise<boolean | string>;
}

export function transactionDialog(
  opts: TransactionDialogOptions = {},
): Promise<Transaction | null> {
  return new Promise<Transaction | null>((resolve) => {
    _dialog.begin(resolve);
    _activeExisting = opts.existing;
    _activeCheck = opts.check;
    _activeCommit = opts.commit;
    _saving = false;
    _activeSuggestionPairs = opts.suggestions?.pairs ?? [];
    const existing = opts.existing;
    const today = localToday();
    const title = existing ? t.txForm.editTitle : t.txForm.addTitle;

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay tx-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'tx-dialog-title');
    overlay.innerHTML = `
      <div class="dialog-card">
        <div class="dialog-header">
          <div class="dialog-title" id="tx-dialog-title">${esc(title)}</div>
        </div>
        <div class="dialog-fields">
          <div class="dialog-row">
            <div class="dialog-field">
              <label class="form-label" for="txd-date">${t.txForm.date}</label>
              <input type="date" id="txd-date" class="form-input"
                value="${esc(existing?.date || today)}" max="${today}">
              <span class="dialog-error dialog-error-compact" id="txd-date-err"></span>
            </div>
            <div class="dialog-field">
              <label class="form-label" for="txd-type">${t.txForm.type}</label>
              <select id="txd-type" class="form-input">
                ${TX_TYPES.map(
                  (type) =>
                    `<option value="${esc(type)}" ${type === (existing?.type || TxType.BUY) ? 'selected' : ''}>${esc(txTypeLabel(type))}</option>`,
                ).join('')}
              </select>
              <span class="dialog-error dialog-error-compact" id="txd-type-err"></span>
            </div>
          </div>
          <div class="dialog-row" id="txd-row-security-fields">
            <div class="dialog-field dialog-field-wide">
              <label class="form-label" for="txd-name">${t.txForm.name}</label>
              <input type="text" id="txd-name" class="form-input"
                value="${esc(existing?.name || '')}" placeholder="${t.txForm.nameExample}"
                autocomplete="off">
              <span class="dialog-error dialog-error-compact" id="txd-name-err"></span>
            </div>
            <div class="dialog-field">
              <label class="form-label" for="txd-isin">ISIN</label>
              <input type="text" id="txd-isin" class="form-input dialog-input-uppercase"
                value="${esc(existing?.isin || '')}" placeholder="${t.txForm.isinExample}"
                autocomplete="off">
              <span class="dialog-error dialog-error-compact" id="txd-isin-err"></span>
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field" id="txd-field-amount">
              <label class="form-label" for="txd-amount" id="txd-amount-label">${t.txForm.amount}</label>
              ${suffixed(
                `<input type="text" inputmode="decimal" id="txd-amount" data-number="money" class="form-input"
                value="${esc(formatNumberInput(existing && AMOUNT_SIGN[existing.type] ? Math.abs(existing.amount) : existing?.amount, 'money'))}"
                placeholder="0.00">`,
                '€',
                'txd-amount-unit',
              )}
              <span class="dialog-error dialog-error-compact" id="txd-amount-err"></span>
            </div>
            <div class="dialog-field" id="txd-field-shares">
              <label class="form-label" for="txd-shares">${t.txForm.shares}</label>
              <input type="text" inputmode="decimal" id="txd-shares" data-number="decimal" class="form-input"
                value="${esc(formatNumberInput(existing?.shares, 'decimal'))}"
                placeholder="0">
              <span class="dialog-error dialog-error-compact" id="txd-shares-err"></span>
            </div>
            <div class="dialog-field" id="txd-field-fee">
              <label class="form-label" for="txd-fee" id="txd-fee-label">${t.txForm.fee}</label>
              ${suffixed(
                `<input type="text" inputmode="decimal" id="txd-fee" data-number="money" class="form-input"
                value="${esc(formatNumberInput(existing?.fee, 'money'))}"
                placeholder="0">`,
                '€',
                'txd-fee-unit',
              )}
              <span class="dialog-error dialog-error-compact" id="txd-fee-err"></span>
            </div>
            <div class="dialog-field" id="txd-field-tax">
              <label class="form-label" for="txd-tax" id="txd-tax-label">${t.txForm.tax}</label>
              ${suffixed(
                `<input type="text" inputmode="decimal" id="txd-tax" data-number="money" class="form-input"
                value="${esc(formatNumberInput(existing?.tax, 'money'))}"
                placeholder="0">`,
                '€',
                'txd-tax-unit',
              )}
              <span class="note" id="txd-tax-hint">${t.txForm.taxSign}</span>
              <span class="dialog-error dialog-error-compact" id="txd-tax-err"></span>
            </div>
          </div>
          <div class="dialog-row" id="txd-row-fx">
            <div class="dialog-field">
              <label class="form-label" for="txd-currency">${t.txForm.currency}</label>
              <input type="text" id="txd-currency" class="form-input dialog-input-uppercase"
                value="${esc(existing?.currency || 'EUR')}" placeholder="EUR"
                maxlength="3" autocomplete="off"${existing ? '' : ' data-autofill="1"'}>
              <span class="dialog-error dialog-error-compact" id="txd-currency-err"></span>
            </div>
            <div class="dialog-field">
              <label class="form-label" for="txd-fxrate" id="txd-fxrate-label">${t.txForm.fxRate('EUR')}</label>
              <input type="text" inputmode="decimal" id="txd-fxrate" data-number="decimal" class="form-input"
                value="${esc(formatNumberInput(existing?.fxRate, 'decimal'))}"
                placeholder="1">
              <span id="txd-fxrate-hint" class="note" style="display:none" aria-live="polite"></span>
              <span class="dialog-error dialog-error-compact" id="txd-fxrate-err"></span>
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="form-label" for="txd-note">${t.txForm.noteOptional}</label>
              <input type="text" id="txd-note" class="form-input"
                value="${esc(existing?.note || '')}" placeholder="${t.txForm.anyComment}">
            </div>
          </div>
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-txd-cancel">${t.common.cancel}</button>
          <button class="btn btn-sm btn-primary js-txd-submit">${existing ? t.txForm.saveChanges : t.txForm.add}</button>
        </div>
      </div>`;

    attachSecurityAutocomplete({
      overlay,
      pairs: _activeSuggestionPairs,
      isinInputId: 'txd-isin',
      nameInputId: 'txd-name',
      currencyInputId: 'txd-currency',
    });
    const currencyInput = overlay.querySelector<HTMLInputElement>('#txd-currency');
    if (currencyInput)
      attachCombobox(currencyInput, toComboOptions(opts.currencySuggestions ?? []));
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _cancel(),
      onCancel: () => _cancel(),
      onSubmit: () => void _submit(),
      cancelSelector: '.js-txd-cancel',
      confirmDiscard,
      submitSelector: '.js-txd-submit',
      initialFocusSelector: '#txd-date',
    });

    _applyTypeVisibility(existing?.type || TxType.BUY);
    _bindRealtimeIsinValidation(overlay);
    const clearCorrectedNameError = (): void => {
      const { get, setErr } = makeDialogHelpers(overlay);
      if (get('txd-name')) setErr('txd-name', '');
    };
    for (const id of ['txd-name', 'txd-isin']) {
      const input = overlay.querySelector('#' + id);
      input?.addEventListener('input', clearCorrectedNameError);
      input?.addEventListener('change', clearCorrectedNameError);
    }
    _bindCurrencyLabels(overlay);
    _bindFxHintLookup(overlay);

    const typeEl = overlay.querySelector('#txd-type') as HTMLSelectElement | null;
    typeEl?.addEventListener('change', () => {
      _applyTypeVisibility(typeEl.value as Transaction['type']);
      if (!NAME_TYPES.has(typeEl.value as Transaction['type']))
        makeDialogHelpers(overlay).setErr('txd-name', '');
      _validateTransactionIsin(overlay, 'input');
    });
  });
}

async function _submit(): Promise<void> {
  const overlay = _dialog.overlay();
  if (!overlay || _saving) return;

  const { get, setErr } = makeDialogHelpers(overlay);

  [
    'txd-date',
    'txd-type',
    'txd-name',
    'txd-isin',
    'txd-amount',
    'txd-shares',
    'txd-fee',
    'txd-tax',
    'txd-currency',
    'txd-fxrate',
  ].forEach((f) => setErr(f, ''));

  const dateVal = get('txd-date');
  const typeVal = get('txd-type').toUpperCase();
  const nameVal = get('txd-name');
  const isinVal = normalizeISIN(get('txd-isin'));
  const amountRaw = get('txd-amount');
  const sharesRaw = get('txd-shares');
  const feeRaw = get('txd-fee');
  const taxRaw = get('txd-tax');
  const currencyVal = get('txd-currency').toUpperCase() || 'EUR';
  const fxRateRaw = get('txd-fxrate');
  const noteVal = get('txd-note');

  let valid = true;
  const securityVisible = _isVisible('txd-row-security-fields');
  const amountVisible = _isVisible('txd-field-amount');
  const sharesVisible = _isVisible('txd-field-shares');
  const feeVisible = _isVisible('txd-field-fee');
  const taxVisible = _isVisible('txd-field-tax');
  const fxVisible = _isVisible('txd-row-fx');

  if (!dateVal || !/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
    setErr('txd-date', t.txForm.dateRequired);
    valid = false;
  }
  if (dateVal && dateVal !== _activeExisting?.date && !isRecordableDate(dateVal)) {
    setErr('txd-date', t.txForm.dateRange);
    valid = false;
  }
  if (!(TX_TYPES as string[]).includes(typeVal)) {
    setErr('txd-type', t.txForm.invalidType);
    valid = false;
  }
  if (!nameVal && NAME_TYPES.has(typeVal as Transaction['type'])) {
    setErr('txd-name', t.txForm.nameRequired);
    valid = false;
  }
  if (!isinVal && SHARES_TYPES.has(typeVal as Transaction['type'])) {
    // A trade without an ISIN never shows in Portfolio.
    setErr('txd-isin', t.txForm.isinRequired);
    valid = false;
  } else if (securityVisible && isinVal && !isValidIdentifier(isinVal)) {
    setErr('txd-isin', IDENTIFIER_HINT);
    valid = false;
  }
  for (const [id, visible, raw, kind] of [
    ['txd-amount', amountVisible, amountRaw, 'money'],
    ['txd-shares', sharesVisible, sharesRaw, 'decimal'],
    ['txd-fee', feeVisible, feeRaw, 'money'],
    ['txd-tax', taxVisible, taxRaw, 'money'],
    ['txd-fxrate', fxVisible, fxRateRaw, 'decimal'],
  ] as const) {
    if (visible && Number.isNaN(_parseNum(raw, kind))) {
      setErr(id, numberError(raw));
      valid = false;
    }
  }
  if (fxVisible && !/^[A-Z]{3}$/.test(currencyVal)) {
    setErr('txd-currency', t.txForm.currencyCode);
    valid = false;
  }
  // A blank rate would save foreign money as euros, one to one.
  const fxValue = _parseNum(fxRateRaw, 'decimal');
  if (fxVisible && currencyVal !== 'EUR' && !Number.isNaN(fxValue) && !(fxValue > 0)) {
    setErr('txd-fxrate', t.txForm.aboveZero);
    valid = false;
  }
  for (const [field, required, raw, kind] of [
    ['amount', amountVisible && typeVal in AMOUNT_SIGN, amountRaw, 'money'],
    ['shares', sharesVisible && POSITIVE_SHARES.has(typeVal), sharesRaw, 'decimal'],
  ] as const) {
    const value = _parseNum(raw, kind);
    // Imported rows may be negative; untouched values stay valid.
    const untouched = field === 'shares' && value !== 0 && value === _activeExisting?.shares;
    if (required && !Number.isNaN(value) && !(value > 0) && !untouched) {
      setErr(`txd-${field}`, t.txForm.aboveZero);
      valid = false;
    }
  }

  const feeValue = _parseNum(feeRaw, 'money');
  if (feeVisible && feeValue < 0 && feeValue !== _activeExisting?.fee) {
    setErr('txd-fee', t.txForm.negativeFee);
    valid = false;
  }

  if (!valid) {
    focusFirstInvalid(overlay);
    return;
  }
  if (!allowSyncWrite()) return;

  const existing = _activeExisting;
  const generatedId = `manual|${Date.now()}|${Math.random().toString(36).slice(2, 8)}`;
  const parsedAmount = amountVisible ? _parseNum(amountRaw, 'money') : 0;
  const parsedTax = taxVisible ? _parseNum(taxRaw, 'money') : 0;
  // Typed tax is stored negative; an edited refund keeps its sign.
  const chargedTax = (existing?.tax ?? 0) > 0 ? parsedTax : -Math.abs(parsedTax) || 0;
  const canonicalTax =
    typeVal === TxType.TAX ? (parsedTax !== 0 ? parsedTax : parsedAmount) : chargedTax;
  const sign = AMOUNT_SIGN[typeVal];
  const canonicalAmount =
    typeVal === TxType.TAX ? canonicalTax : sign ? sign * Math.abs(parsedAmount) : parsedAmount;
  const draft: Transaction = {
    rowId: existing?.rowId,
    id: existing?.id || generatedId,
    date: dateVal,
    source: existing?.source || 'manual',
    category: existing?.category || '',
    type: typeVal as Transaction['type'],
    name: securityVisible ? nameVal : '',
    isin: securityVisible ? isinVal : '',
    shares: sharesVisible ? _parseNum(sharesRaw, 'decimal') : 0,
    price: existing?.price || 0,
    amount: canonicalAmount,
    fee: feeVisible ? _parseNum(feeRaw, 'money') : 0,
    tax: canonicalTax,
    currency: fxVisible ? currencyVal : existing?.currency || 'EUR',
    fxRate: fxVisible && currencyVal !== 'EUR' ? _parseNum(fxRateRaw, 'decimal') : 1,
    note: noteVal,
  };

  const showProblem = (problem: string): void => {
    setErr(sharesVisible ? 'txd-shares' : 'txd-date', problem);
    focusFirstInvalid(overlay);
  };
  const problem = _activeCheck?.(draft);
  if (problem) return showProblem(problem);
  if (!_activeCommit) return _dismiss(draft);

  const buttons = [...overlay.querySelectorAll<HTMLButtonElement>('.dialog-actions button')];
  const setSaving = (saving: boolean): void => {
    _saving = saving;
    if (saving) overlay.setAttribute('aria-busy', 'true');
    else overlay.removeAttribute('aria-busy');
    for (const button of buttons) button.disabled = saving;
  };
  setSaving(true);
  let result: boolean | string = false;
  try {
    result = await _activeCommit(draft);
  } finally {
    if (_dialog.overlay() === overlay) setSaving(false);
  }
  if (_dialog.overlay() !== overlay) return;
  if (result === true) _dismiss(draft);
  else if (result) showProblem(result);
}

function _cancel(): void {
  if (!_saving) _dismiss(null);
}

function _dismiss(result: Transaction | null): void {
  _dialog.dismiss(result);
}

function _parseNum(s: string, kind: NumberKind): number {
  return s.trim() ? parseNumberInput(s, kind) : 0;
}

function _isVisible(id: string): boolean {
  const overlay = _dialog.overlay();
  if (!overlay) return false;
  const el = overlay.querySelector('#' + id) as HTMLElement | null;
  return !!el && el.style.display !== 'none';
}

function _applyTypeVisibility(type: Transaction['type']): void {
  const overlay = _dialog.overlay();
  if (!overlay) return;
  const setDisplay = (id: string, show: boolean): void => {
    const el = overlay.querySelector('#' + id) as HTMLElement | null;
    if (el) el.style.display = show ? '' : 'none';
  };

  const showSecurity = SECURITY_TYPES.has(type);
  setDisplay('txd-row-security-fields', showSecurity);
  setDisplay('txd-field-amount', type !== TxType.SPLIT);
  setDisplay('txd-field-shares', SHARES_TYPES.has(type));
  setDisplay('txd-field-fee', FEE_TYPES.has(type));
  setDisplay('txd-field-tax', TAX_TYPES.has(type));
  setDisplay('txd-tax-hint', type === TxType.TAX);
  setDisplay('txd-row-fx', FX_TYPES.has(type));
}

function _bindRealtimeIsinValidation(overlay: HTMLElement): void {
  const isinInput = overlay.querySelector('#txd-isin') as HTMLInputElement | null;
  if (!isinInput) return;
  isinInput.addEventListener('input', () => _validateTransactionIsin(overlay, 'input'));
  isinInput.addEventListener('blur', () => _validateTransactionIsin(overlay, 'blur'));
}

function _validateTransactionIsin(overlay: HTMLElement, mode: 'input' | 'blur'): void {
  const { setErr } = makeDialogHelpers(overlay);
  if (!_isVisible('txd-row-security-fields')) {
    setErr('txd-isin', '');
    return;
  }
  const isinInput = overlay.querySelector('#txd-isin') as HTMLInputElement | null;
  const isin = normalizeISIN(isinInput?.value || '');
  if (!isin) {
    const type = overlay.querySelector<HTMLSelectElement>('#txd-type')?.value;
    const required = SHARES_TYPES.has(type as Transaction['type']);
    setErr('txd-isin', mode === 'blur' && required ? t.txForm.isinLength : '');
    return;
  }
  if (!isValidIdentifier(isin)) {
    setErr('txd-isin', IDENTIFIER_HINT);
    return;
  }
  setErr('txd-isin', '');
}

function _bindCurrencyLabels(overlay: HTMLElement): void {
  const currencyInput = overlay.querySelector('#txd-currency') as HTMLInputElement | null;
  const fxRateLabel = overlay.querySelector('#txd-fxrate-label') as HTMLElement | null;
  if (!currencyInput || !fxRateLabel) return;

  const update = (): void => {
    const raw = currencyInput.value.toUpperCase().trim();
    const currency = /^[A-Z]{3}$/.test(raw) ? raw : 'EUR';
    const unit = currencyUnit(currency);
    for (const id of ['amount', 'fee', 'tax'])
      overlay.querySelector('#txd-' + id + '-unit')!.textContent = unit;
    fxRateLabel.textContent = t.txForm.fxRate(currency);
    (fxRateLabel.parentElement as HTMLElement).hidden = currency === 'EUR';
  };
  const change = (): void => {
    update();
    if (currencyInput.value.toUpperCase().trim() === 'EUR') {
      (overlay.querySelector('#txd-fxrate') as HTMLInputElement).value = '';
    }
  };

  currencyInput.addEventListener('input', change);
  currencyInput.addEventListener('change', change);
  update();
}

function _bindFxHintLookup(overlay: HTMLElement): void {
  const currencyInput = overlay.querySelector('#txd-currency') as HTMLInputElement | null;
  const dateInput = overlay.querySelector('#txd-date') as HTMLInputElement | null;
  if (!currencyInput || !dateInput) return;

  const trigger = (): void => {
    if (!_isVisible('txd-row-fx')) return;
    const currency = currencyInput.value.toUpperCase().trim();
    const date = dateInput.value.trim();
    if (!/^[A-Z]{3}$/.test(currency) || currency === 'EUR') {
      _hideFxHint(overlay);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      _hideFxHint(overlay);
      return;
    }
    void resolveRate(currency, date).then((record) => {
      if (!_dialog.overlay()) return;
      if (currencyInput.value.toUpperCase().trim() !== currency || dateInput.value.trim() !== date)
        return;
      _updateFxHint(overlay, record);
    });
  };

  currencyInput.addEventListener('input', trigger);
  dateInput.addEventListener('input', trigger);
  dateInput.addEventListener('change', trigger);
  trigger();
}

function _hideFxHint(overlay: HTMLElement): void {
  const hintEl = overlay.querySelector('#txd-fxrate-hint') as HTMLElement | null;
  if (hintEl) hintEl.style.display = 'none';
}

function _updateFxHint(overlay: HTMLElement, record: FxRateRecord | null): void {
  const hintEl = overlay.querySelector('#txd-fxrate-hint') as HTMLElement | null;
  if (!hintEl) return;
  if (!record) {
    hintEl.style.display = 'none';
    return;
  }
  const rateInput = overlay.querySelector('#txd-fxrate') as HTMLInputElement | null;
  if (rateInput && !rateInput.value.trim()) {
    rateInput.value = formatNumberInput(record.rate, 'decimal');
  }
  hintEl.textContent = t.txForm.ecbRate(
    record.effectiveDate,
    record.base,
    fmtFixed(record.rate, 4),
    record.target,
  );
  hintEl.style.display = '';
}
