import { formatNumberInput, numberFieldError, parseNumberInput } from '../number';
import { DEFAULT_ITEM_COLOR } from '../colors';
/**
 * Promise-based add/edit holding modal. All fields visible at once with inline validation.
 * Resolves with the Holding draft on submit, or null on cancel/dismiss.
 */

import { esc } from '../utils';
import type { Holding, HoldingKind } from '../types';
import { HOLDING_KINDS, KINDS, kindFields, pastDueNote, type Field } from '../model/holdingKinds';
import { isValidShortName, SHORT_NAME_HINT } from '../model/holdings';
import { filterSecuritySuggestions, type SecuritySuggestions } from '../model/securitySuggestions';
import { IDENTIFIER_HINT, isValidIdentifier, normalizeISIN } from '../model/isin';
import {
  bindColorInputs,
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { confirmDiscard } from './discardDialog';
import { validateMonthInput, wireMonthInputs } from './monthInput';
import { infoTip, attachInfoTips } from './infoTip';
import { attachSecurityAutocomplete } from './securityAutocomplete';

interface HoldingDialogOptions {
  existing?: Holding;
  /** Preselected for a new item. */
  color?: string;
  suggestions?: SecuritySuggestions;
  /** Order index to assign to a new holding. */
  order?: number;
  existingIsins?: string[];
  onRemove?: () => void;
}

let _activeExisting: Holding | undefined = undefined;
let _activeOrder: number = 1;
let _activeExistingIsins: Set<string> = new Set();
let _activeSuggestionPairs: SecuritySuggestions['pairs'] = [];
/** Values typed for each kind, so switching the type back and forth loses nothing. */
let _typed: Partial<Record<HoldingKind, Record<string, string | boolean>>> = {};
const _dialog = createDialogController<Holding | null>(null, {
  overlaySelector: '.hold-dialog-overlay',
  reset: () => {
    _activeExisting = undefined;
    _activeOrder = 1;
    _activeExistingIsins = new Set();
    _activeSuggestionPairs = [];
    _typed = {};
  },
});

export function holdingDialog(opts: HoldingDialogOptions = {}): Promise<Holding | null> {
  return new Promise<Holding | null>((resolve) => {
    _dialog.begin(resolve);
    _activeExisting = opts.existing;
    _activeOrder = opts.order ?? 1;
    _activeExistingIsins = new Set(
      (opts.existingIsins ?? []).map((isin) => isin.trim().toUpperCase()),
    );
    _activeSuggestionPairs = filterSecuritySuggestions(opts.suggestions, opts.existingIsins).pairs;
    const existing = opts.existing;
    const title = existing ? 'Edit holding' : 'Add holding';
    const advancedOpen =
      !!existing &&
      (!!existing.notes ||
        (existing.color || DEFAULT_ITEM_COLOR).toLowerCase() !== DEFAULT_ITEM_COLOR);
    const kind: HoldingKind = existing?.kind ?? 'fund';
    const kindOptions = HOLDING_KINDS.map(
      (k) =>
        `<option value="${k.value}" ${k.value === kind ? 'selected' : ''}>${esc(k.label)}</option>`,
    ).join('');

    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay hold-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'hold-dialog-title');

    overlay.innerHTML = `
      <div class="dialog-card hold-dialog-card">
        <div class="dialog-header">
          <div class="dialog-title" id="hold-dialog-title">${esc(title)}</div>
        </div>
        <div class="dialog-fields">
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="dialog-label" for="holdd-isin">
                <span id="holdd-isin-label">${esc(KINDS[kind].identifierLabel)}</span>${infoTip('A 12-character ISIN such as IE00B4L5Y983, or a ticker for things without one.')}
              </label>
              <input type="text" id="holdd-isin" class="form-input dialog-input dialog-input-uppercase"
                value="${esc(existing?.isin || '')}" placeholder="e.g. IE00B4L5Y983"
                autocomplete="off">
              <span class="dialog-error" id="holdd-isin-err"></span>
            </div>
            <div class="dialog-field dialog-field-narrow">
              <label class="dialog-label" for="holdd-short-name">
                Short name${infoTip('A short label (max 10 chars) used in charts and legends.')}
              </label>
              <input type="text" id="holdd-short-name" class="form-input dialog-input"
                value="${esc(existing?.shortName || '')}" placeholder="e.g. IWDA" maxlength="10">
              <span class="dialog-error" id="holdd-short-name-err"></span>
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field dialog-field-wide">
              <label class="dialog-label" for="holdd-name">
                Name
              </label>
              <input type="text" id="holdd-name" class="form-input dialog-input"
                value="${esc(existing?.name || '')}" placeholder="e.g. iShares Core MSCI World UCITS ETF"
                autocomplete="off">
            </div>
          </div>
          <div class="dialog-row">
            <div class="dialog-field">
              <label class="dialog-label" for="holdd-kind">Type</label>
              <select id="holdd-kind" class="form-input dialog-input">${kindOptions}</select>
            </div>
          </div>
          <div id="holdd-kind-fields"></div>
          <div class="dialog-subhead">Allocation plan</div>
          <div class="dialog-row dialog-row-center">
            <div class="dialog-field">
              <label class="dialog-label" for="holdd-target-pct">
                Target (%)${infoTip('Strategic allocation target for this holding as a percentage of the total portfolio.')}
              </label>
              <input type="text" inputmode="decimal" id="holdd-target-pct" class="form-input dialog-input"
                value="${esc(formatNumberInput(existing?.targetPct, 'decimal'))}" placeholder="e.g. 60">
              <span class="dialog-error" id="holdd-target-pct-err"></span>
            </div>
            <div class="dialog-field">
              <div class="dialog-check">
                <label class="dialog-label dialog-check">
                  <input type="checkbox" id="holdd-active" ${existing?.active !== false ? 'checked' : ''}>
                  Active
                </label>
                ${infoTip('Active holdings take part in allocation targets and rebalancing suggestions.')}
              </div>
            </div>
          </div>
          <details class="dialog-optional"${advancedOpen ? ' open' : ''}>
            <summary>Advanced options</summary>
            <div class="dialog-optional-body">
              <div class="dialog-row">
                <div class="dialog-field dialog-field-wide">
                  <label class="dialog-label" for="holdd-notes">
                    Notes${infoTip('Optional free-text notes: index changes, mergers, reminders, or any context about this holding.')}
                  </label>
                  <textarea id="holdd-notes" class="form-input dialog-input" rows="3"
                    placeholder="e.g. Switched index from MSCI World to FTSE All-World in Oct 2024">${esc(existing?.notes || '')}</textarea>
                </div>
              </div>
              <div class="dialog-row">
                <div class="dialog-field dialog-field-compact">
                  <label class="dialog-label" for="holdd-color-hex">Color</label>
                  <div class="color-picker-wrap">
                    <input type="color" id="holdd-color" class="color-picker-swatch"
                      value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" aria-label="Color picker">
                    <input type="text" id="holdd-color-hex" class="form-input dialog-input color-picker-hex"
                      value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" placeholder="${DEFAULT_ITEM_COLOR}" maxlength="7">
                  </div>
                </div>
              </div>
            </div>
          </details>
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-holdd-cancel">Cancel</button>
          <button class="btn btn-sm btn-primary js-holdd-submit">${existing ? 'Update draft' : 'Add to draft'}</button>
        </div>
      </div>`;

    attachSecurityAutocomplete({
      overlay,
      pairs: _activeSuggestionPairs,
      isinInputId: 'holdd-isin',
      nameInputId: 'holdd-name',
    });
    openDialogShell(_dialog, {
      overlay,
      onDismiss: () => _dismiss(null),
      onCancel: () => _dismiss(null),
      onSubmit: _submit,
      cancelSelector: '.js-holdd-cancel',
      confirmDiscard,
      submitSelector: '.js-holdd-submit',
      initialFocusSelector: '#holdd-isin',
      onRemove: existing ? opts.onRemove : undefined,
    });
    attachInfoTips(overlay);

    bindColorInputs(overlay, 'holdd-color', 'holdd-color-hex');
    _bindKindFields(overlay, existing, kind);
    _bindRealtimeIsinValidation(overlay);
  });
}

function _submit(): void {
  const overlay = _dialog.overlay();
  if (!overlay) return;

  const { get, getChecked, setErr } = makeDialogHelpers(overlay);

  ['holdd-isin', 'holdd-short-name'].forEach((f) => setErr(f, ''));

  const isinVal = normalizeISIN(get('holdd-isin'));
  const shortNameVal = get('holdd-short-name');
  const nameVal = get('holdd-name');
  const kind = get('holdd-kind') as HoldingKind;
  const targetPctRaw = get('holdd-target-pct');
  const colorVal = get('holdd-color-hex') || get('holdd-color') || DEFAULT_ITEM_COLOR;
  const isActive = getChecked('holdd-active');
  const notesVal = get('holdd-notes');

  let valid = true;

  if (!isinVal) {
    setErr('holdd-isin', `${KINDS[kind].identifierLabel} is required.`);
    valid = false;
  } else if (!isValidIdentifier(isinVal)) {
    setErr('holdd-isin', IDENTIFIER_HINT);
    valid = false;
  } else if (_activeExistingIsins.has(isinVal)) {
    setErr('holdd-isin', 'This ISIN is already defined in another holding.');
    valid = false;
  }
  if (!shortNameVal) {
    setErr('holdd-short-name', 'Short name is required.');
    valid = false;
  } else if (!isValidShortName(shortNameVal)) {
    setErr('holdd-short-name', SHORT_NAME_HINT);
    valid = false;
  }

  const targetError = numberFieldError(targetPctRaw, 'decimal', 0, 100);
  setErr('holdd-target-pct', targetError);
  if (targetError) valid = false;

  const details: Record<string, unknown> = {};
  for (const field of kindFields(kind)) {
    const { value, error } = _readField(overlay, field);
    setErr(_fieldId(field), error);
    if (error) valid = false;
    else if (value !== undefined) details[field.key] = value;
  }
  const monthsValid = Array.from(
    overlay.querySelectorAll<HTMLInputElement>('input[data-month-input]'),
  )
    .map(validateMonthInput)
    .every(Boolean);
  if (!monthsValid) valid = false;

  if (!valid) {
    focusFirstInvalid(overlay);
    return;
  }

  const existing = _activeExisting;
  const draft = {
    isin: isinVal,
    kind,
    shortName: shortNameVal.slice(0, 10),
    name: nameVal,
    color: /^#[0-9a-fA-F]{6}$/.test(colorVal) ? colorVal : existing?.color || DEFAULT_ITEM_COLOR,
    active: isActive,
    targetPct: targetPctRaw !== '' ? parseNumberInput(targetPctRaw, 'decimal') || 0 : undefined,
    foldInto: existing?.foldInto || '',
    order: existing?.order ?? _activeOrder,
    ...(notesVal.trim() ? { notes: notesVal.trim() } : {}),
    ...details,
  } as Holding;

  _dismiss(draft);
}

function _dismiss(result: Holding | null): void {
  _dialog.dismiss(result);
}

function _bindRealtimeIsinValidation(overlay: HTMLElement): void {
  const isinInput = overlay.querySelector('#holdd-isin') as HTMLInputElement | null;
  if (!isinInput) return;
  const { setErr } = makeDialogHelpers(overlay);
  const validate = (mode: 'input' | 'blur'): void => {
    const isin = normalizeISIN(isinInput.value);
    if (!isin) {
      if (mode === 'blur') setErr('holdd-isin', 'ISIN is required.');
      else setErr('holdd-isin', '');
      return;
    }
    if (!isValidIdentifier(isin)) {
      setErr('holdd-isin', IDENTIFIER_HINT);
      return;
    }
    if (_activeExistingIsins.has(isin)) {
      setErr('holdd-isin', 'This ISIN is already defined in another holding.');
      return;
    }
    setErr('holdd-isin', '');
  };
  isinInput.addEventListener('input', () => validate('input'));
  isinInput.addEventListener('blur', () => validate('blur'));
}

const _fieldId = (field: Field): string => `holdd-f-${field.key}`;

function _fieldHtml(field: Field, value: string | boolean | undefined): string {
  const id = _fieldId(field);
  const tip = field.hint ? infoTip(field.hint) : '';
  if (field.type === 'check') {
    return `<div class="dialog-field"><div class="dialog-check"><label class="dialog-label dialog-check">
      <input type="checkbox" id="${id}" ${value ? 'checked' : ''}> ${esc(field.label)}</label>${tip}</div></div>`;
  }
  const label = `<label class="dialog-label" for="${id}">${esc(field.label)}${tip}</label>`;
  const error = `<span class="dialog-error" id="${id}-err"></span>`;
  const text = String(value ?? '');
  let input: string;
  if (field.type === 'select') {
    const blank = field.optional
      ? `<option value="">${esc(field.blank ?? 'Not set')}</option>`
      : '';
    const options = field.options
      .map(
        (o) =>
          `<option value="${esc(o.value)}" ${o.value === text ? 'selected' : ''}>${esc(o.label)}</option>`,
      )
      .join('');
    input = `<select id="${id}" class="form-input dialog-input">${blank}${options}</select>`;
  } else if (field.type === 'month') {
    input = `<div class="ms-date-wrap" data-month-host>
        <span class="ms-date-control">
          <input id="${id}" class="form-input dialog-input ms-date" type="month" value="${esc(text)}" data-month-input aria-label="${esc(field.label)}">
        </span>
      </div>`;
  } else {
    const numeric = field.type === 'number';
    input = `<input type="text" ${numeric ? 'inputmode="decimal"' : ''} id="${id}" class="form-input dialog-input" value="${esc(text)}" placeholder="${esc(field.placeholder)}" autocomplete="off">`;
  }
  const note =
    field.type === 'month' ? `<span class="dialog-error dialog-warn" id="${id}-note"></span>` : '';
  return `<div class="dialog-field">${label}${input}${note}${error}</div>`;
}

/** The value to show for a field: what was typed for this kind, else the saved one, else the default. */
function _initialValue(
  field: Field,
  kind: HoldingKind,
  existing: Holding | undefined,
): string | boolean | undefined {
  const typed = _typed[kind]?.[field.key];
  if (typed !== undefined) return typed;
  if (existing?.kind === kind) {
    const saved = (existing as unknown as Record<string, unknown>)[field.key];
    if (field.type === 'number') return formatNumberInput(saved as number | undefined, 'decimal');
    return saved === undefined
      ? field.type === 'check'
        ? false
        : ''
      : (saved as string | boolean);
  }
  if (field.type === 'check') return true;
  return field.type === 'select' ? (field.default ?? '') : '';
}

function _readField(overlay: HTMLElement, field: Field): { value?: unknown; error: string } {
  const el = overlay.querySelector<HTMLInputElement>(`#${_fieldId(field)}`);
  if (!el) return { error: '' };
  if (field.type === 'check') return { value: el.checked, error: '' };
  const raw = el.value.trim();
  if (raw === '')
    return { error: field.optional ? '' : `${field.label.replace(/ \(%\)$/, '')} is required.` };
  if (field.type === 'number') {
    const error = numberFieldError(raw, 'decimal', field.min, field.max);
    return { value: error ? undefined : parseNumberInput(raw, 'decimal') || 0, error };
  }
  return { value: raw, error: '' };
}

function _rememberTyped(overlay: HTMLElement, kind: HoldingKind): void {
  const values: Record<string, string | boolean> = {};
  for (const field of kindFields(kind)) {
    const el = overlay.querySelector<HTMLInputElement>(`#${_fieldId(field)}`);
    if (el) values[field.key] = field.type === 'check' ? el.checked : el.value;
  }
  _typed[kind] = values;
}

function _bindKindFields(
  overlay: HTMLElement,
  existing: Holding | undefined,
  initialKind: HoldingKind,
): void {
  const select = overlay.querySelector<HTMLSelectElement>('#holdd-kind')!;
  const host = overlay.querySelector<HTMLElement>('#holdd-kind-fields')!;
  let current = initialKind;

  const render = (kind: HoldingKind): void => {
    const fields = kindFields(kind);
    const rows: string[] = [];
    for (let i = 0; i < fields.length; i += 2) {
      const cells = fields
        .slice(i, i + 2)
        .map((f) => _fieldHtml(f, _initialValue(f, kind, existing)))
        .join('');
      rows.push(`<div class="dialog-row dialog-row-center">${cells}</div>`);
    }
    host.innerHTML = rows.join('');
    attachInfoTips(host);
    wireMonthInputs(host);
    host.querySelectorAll<HTMLInputElement>('input[data-month-input]').forEach((input) => {
      const note = host.querySelector<HTMLElement>(`#${input.id}-note`);
      const update = (): void => {
        if (note)
          note.textContent = pastDueNote(input.id.replace('holdd-f-', ''), input.value) ?? '';
      };
      input.addEventListener('input', update);
      update();
    });
    overlay.querySelector<HTMLElement>('#holdd-isin-label')!.textContent =
      KINDS[kind].identifierLabel;
  };

  select.addEventListener('change', () => {
    _rememberTyped(overlay, current);
    current = select.value as HoldingKind;
    render(current);
  });
  render(initialKind);
}
