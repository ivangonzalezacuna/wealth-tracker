import { t } from '../i18n';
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
import {
  bindDialogTabs,
  bindStatusBadge,
  dialogHeaderHtml,
  dialogTabsHtml,
  statusBadgeHtml,
  suffixed,
} from './dialogParts';
import { chipButtonsHtml } from './filterBar';
import { attachScrollHint } from './scrollHint';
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

const _optionalTag = ` <span class="label-optional">${t.dialogs.optional}</span>`;

function _subtitle(name: string | undefined, kind: HoldingKind): string {
  return [name?.trim(), KINDS[kind].label].filter(Boolean).join(' · ');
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
    const title = existing ? t.dialogs.holding.editTitle : t.dialogs.holding.addTitle;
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

    const active = existing?.active !== false;
    overlay.innerHTML = `
      <div class="dialog-card hold-dialog-card">
        ${dialogHeaderHtml({
          titleId: 'hold-dialog-title',
          title,
          subtitle: _subtitle(existing?.name, kind),
          aside: statusBadgeHtml(
            active,
            [t.dialogs.holding.active, t.dialogs.holding.closed],
            t.dialogs.holding.statusTip,
          ),
        })}
        <input type="checkbox" id="holdd-active" hidden ${active ? 'checked' : ''}>
        ${dialogTabsHtml(
          [
            { value: 'details', label: t.dialogs.holding.tabs.details },
            { value: 'plan', label: t.dialogs.holding.tabs.plan },
          ],
          'details',
        )}
        <div class="dialog-fields">
          <div class="dialog-panel" data-panel="details">
            <div class="dialog-row">
              <div class="dialog-field dialog-field-wide">
                <label class="form-label" for="holdd-isin">
                  <span id="holdd-isin-label">${esc(KINDS[kind].identifierLabel)}</span>${infoTip(t.dialogs.holding.identifierTip)}
                </label>
                <input type="text" id="holdd-isin" class="form-input dialog-input-uppercase"
                  value="${esc(existing?.isin || '')}" placeholder="${t.dialogs.holding.identifierPlaceholder}"
                  autocomplete="off">
                <span class="dialog-error" id="holdd-isin-err"></span>
              </div>
              <div class="dialog-field dialog-field-narrow">
                <label class="form-label" for="holdd-short-name">
                  ${t.dialogs.holding.shortName}${infoTip(t.dialogs.holding.shortNameTip)}
                </label>
                <input type="text" id="holdd-short-name" class="form-input"
                  value="${esc(existing?.shortName || '')}" placeholder="${t.dialogs.holding.shortNamePlaceholder}" maxlength="10">
                <span class="dialog-error" id="holdd-short-name-err"></span>
              </div>
            </div>
            <div class="dialog-row">
              <div class="dialog-field dialog-field-wide">
                <label class="form-label" for="holdd-name">${t.dialogs.holding.name}</label>
                <input type="text" id="holdd-name" class="form-input"
                  value="${esc(existing?.name || '')}" placeholder="${t.dialogs.holding.namePlaceholder}"
                  autocomplete="off">
              </div>
            </div>
            <div class="dialog-row">
              <div class="dialog-field">
                <label class="form-label" for="holdd-kind">${t.dialogs.holding.type}</label>
                <select id="holdd-kind" class="form-input">${kindOptions}</select>
              </div>
            </div>
            <div id="holdd-kind-fields"></div>
          </div>
          <div class="dialog-panel" data-panel="plan" hidden>
            <div class="dialog-row">
              <div class="dialog-field">
                <label class="form-label" for="holdd-target-pct">
                  ${t.dialogs.holding.target}${infoTip(t.dialogs.holding.targetTip)}
                </label>
                ${suffixed(
                  `<input type="text" inputmode="decimal" id="holdd-target-pct" data-number="decimal" class="form-input"
                  value="${esc(formatNumberInput(existing?.targetPct, 'decimal'))}" placeholder="${t.dialogs.holding.targetPlaceholder}">`,
                  '%',
                )}
                <span class="dialog-error" id="holdd-target-pct-err"></span>
              </div>
              <div class="dialog-field dialog-field-compact">
                <label class="form-label" for="holdd-color-hex">${t.dialogs.color}</label>
                <div class="color-picker-wrap">
                  <input type="color" id="holdd-color" class="color-picker-swatch"
                    value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" aria-label="${t.dialogs.colorPicker}">
                  <input type="text" id="holdd-color-hex" class="form-input color-picker-hex"
                    value="${esc(existing?.color || opts.color || DEFAULT_ITEM_COLOR)}" placeholder="${DEFAULT_ITEM_COLOR}" maxlength="7">
                </div>
              </div>
            </div>
            <div class="dialog-field">
              <label class="form-label" for="holdd-notes">
                ${t.dialogs.holding.notes}${_optionalTag}${infoTip(t.dialogs.holding.notesTip)}
              </label>
              <textarea id="holdd-notes" class="form-input" rows="3"
                placeholder="${t.dialogs.holding.notesPlaceholder}">${esc(existing?.notes || '')}</textarea>
            </div>
          </div>
        </div>
        <div class="dialog-actions">
          <button class="btn btn-sm btn-ghost js-holdd-cancel">${t.common.cancel}</button>
          <button class="btn btn-sm btn-primary js-holdd-submit">${existing ? t.dialogs.updateDraft : t.dialogs.addToDraft}</button>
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
    bindDialogTabs(overlay);
    bindStatusBadge(
      overlay,
      [t.dialogs.holding.active, t.dialogs.holding.closed],
      (on) => {
        overlay.querySelector<HTMLInputElement>('#holdd-active')!.checked = on;
      },
      active,
    );
    const subtitle = overlay.querySelector<HTMLElement>('.dialog-subtitle')!;
    const kindSelect = overlay.querySelector<HTMLSelectElement>('#holdd-kind')!;
    const nameInput = overlay.querySelector<HTMLInputElement>('#holdd-name')!;
    const syncSubtitle = (): void => {
      subtitle.textContent = _subtitle(nameInput.value, kindSelect.value as HoldingKind);
    };
    nameInput.addEventListener('input', syncSubtitle);
    nameInput.addEventListener('change', syncSubtitle);
    kindSelect.addEventListener('change', syncSubtitle);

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
    setErr('holdd-isin', t.dialogs.holding.required(KINDS[kind].identifierLabel));
    valid = false;
  } else if (!isValidIdentifier(isinVal)) {
    setErr('holdd-isin', IDENTIFIER_HINT);
    valid = false;
  } else if (_activeExistingIsins.has(isinVal)) {
    setErr('holdd-isin', t.dialogs.holding.isinTaken);
    valid = false;
  }
  if (!shortNameVal) {
    setErr('holdd-short-name', t.dialogs.holding.shortNameRequired);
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
      if (mode === 'blur') setErr('holdd-isin', t.dialogs.holding.isinRequired);
      else setErr('holdd-isin', '');
      return;
    }
    if (!isValidIdentifier(isin)) {
      setErr('holdd-isin', IDENTIFIER_HINT);
      return;
    }
    if (_activeExistingIsins.has(isin)) {
      setErr('holdd-isin', t.dialogs.holding.isinTaken);
      return;
    }
    setErr('holdd-isin', '');
  };
  isinInput.addEventListener('input', () => validate('input'));
  isinInput.addEventListener('blur', () => validate('blur'));
}

const _fieldId = (field: Field): string => `holdd-f-${field.key}`;

/** A short list of choices as the app's segmented toggle, backed by a hidden input that holds the value. */
function _segmentedHtml(
  id: string,
  options: { value: string; label: string }[],
  value: string,
  hidden: string,
): string {
  const chips = chipButtonsHtml({ attr: 'seg', chips: options, value }).replaceAll(
    'aria-pressed',
    'role="radio" aria-checked',
  );
  return `<div class="range-toggle segmented" role="radiogroup" data-seg-for="${id}">${chips}</div>${hidden}`;
}

function _fieldHtml(field: Field, value: string | boolean | undefined): string {
  const id = _fieldId(field);
  const tip = field.hint ? infoTip(field.hint) : '';
  const labelText = esc(field.label) + (field.optional ? _optionalTag : '');
  const label = (forId?: string): string =>
    `<${forId ? `label for="${forId}"` : 'span'} class="form-label">${labelText}${tip}</${forId ? 'label' : 'span'}>`;
  const error = `<span class="dialog-error" id="${id}-err"></span>`;
  const text = String(value ?? '');
  let input: string;
  if (field.type === 'check') {
    const [yes, no] = field.toggle;
    input = _segmentedHtml(
      id,
      [
        { value: '1', label: yes },
        { value: '', label: no },
      ],
      value ? '1' : '',
      `<input type="checkbox" id="${id}" hidden ${value ? 'checked' : ''}>`,
    );
    return `<div class="dialog-field">${label()}${input}</div>`;
  }
  if (field.type === 'select') {
    if (!field.optional && field.options.length <= 3) {
      const current = text || field.options[0].value;
      input = _segmentedHtml(
        id,
        field.options,
        current,
        `<input type="hidden" id="${id}" value="${esc(current)}">`,
      );
      return `<div class="dialog-field">${label()}${input}${error}</div>`;
    }
    const blank = field.optional
      ? `<option value="">${esc(field.blank ?? t.dialogs.holding.notSet)}</option>`
      : '';
    const options = field.options
      .map(
        (o) =>
          `<option value="${esc(o.value)}" ${o.value === text ? 'selected' : ''}>${esc(o.label)}</option>`,
      )
      .join('');
    input = `<select id="${id}" class="form-input">${blank}${options}</select>`;
  } else if (field.type === 'month') {
    input = `<div class="ms-date-wrap" data-month-host>
        <span class="ms-date-control">
          <input id="${id}" class="form-input ms-date" type="month" value="${esc(text)}" data-month-input aria-label="${esc(field.label)}">
        </span>
      </div>`;
  } else {
    const numeric = field.type === 'number';
    const plain = `<input type="text" ${numeric ? 'inputmode="decimal" data-number="decimal"' : ''} id="${id}" class="form-input" value="${esc(text)}" placeholder="${esc(field.placeholder)}" autocomplete="off">`;
    input = field.type === 'number' ? suffixed(plain, field.unit) : plain;
  }
  const note =
    field.type === 'month' ? `<span class="dialog-error dialog-warn" id="${id}-note"></span>` : '';
  return `<div class="dialog-field">${label(id)}${input}${note}${error}</div>`;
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
  if (raw === '') return { error: field.optional ? '' : t.dialogs.holding.required(field.label) };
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
      rows.push(`<div class="dialog-row">${cells}</div>`);
    }
    host.innerHTML = rows.join('');
    attachInfoTips(host);
    wireMonthInputs(host);
    host.querySelectorAll<HTMLElement>('[data-seg-for]').forEach((group) => {
      attachScrollHint(group);
      group.addEventListener('click', (e) => {
        const button = (e.target as Element).closest<HTMLButtonElement>('[data-seg]');
        if (!button) return;
        const value = button.dataset.seg!;
        const input = host.querySelector<HTMLInputElement>(`#${group.dataset.segFor}`)!;
        if (input.type === 'checkbox') input.checked = value !== '';
        else input.value = value;
        group.querySelectorAll('[data-seg]').forEach((b) => {
          const on = b === button;
          b.classList.toggle('active', on);
          b.setAttribute('aria-checked', String(on));
        });
      });
    });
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
