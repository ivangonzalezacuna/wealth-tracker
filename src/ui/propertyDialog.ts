import { t } from '../i18n';
import { formatNumberInput, numberFieldError, parseNumberInput, type NumberKind } from '../number';
import { esc, fmtEur2, fmtMon, localToday } from '../utils';
import {
  estimateMortgagePayoff,
  MAX_MORTGAGE_RATE,
  MAX_PROPERTY_AMOUNT,
  PROPERTY_USES,
  propertyEquity,
  serializeProperties,
  type Property,
  type PropertyUse,
} from '../model/properties';
import {
  createDialogController,
  focusFirstInvalid,
  makeDialogHelpers,
  openDialogShell,
} from './modalShell';
import { confirmDiscard } from './discardDialog';
import { attachInfoTips, infoTip } from './infoTip';
import { bindDialogTabs, dialogHeaderHtml, dialogTabsHtml, suffixed } from './dialogParts';

const dialog = createDialogController(false, { overlaySelector: '.property-dialog-overlay' });

export function propertyDialog(options: {
  existing?: Property;
  onSave: (property: Property, button: HTMLButtonElement) => Promise<void>;
  onRemove?: () => void;
}): Promise<boolean> {
  return new Promise((resolve) => {
    dialog.begin(resolve);
    const existing = options.existing;
    const id = existing?.id ?? crypto.randomUUID();
    const today = localToday();
    const overlay = document.createElement('div');
    overlay.className = 'dialog-overlay property-dialog-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'property-dialog-title');
    overlay.innerHTML = `<form class="dialog-card property-form">
      ${dialogHeaderHtml({ titleId: 'property-dialog-title', title: existing ? t.misc.propertyDialog.editTitle : t.misc.propertyDialog.addTitle })}
      ${dialogTabsHtml(
        [
          { value: 'value', label: t.misc.propertyDialog.valueTab },
          { value: 'mortgage', label: t.misc.propertyDialog.mortgageTab },
        ],
        'value',
      )}
        <div class="dialog-fields">
          <div class="dialog-panel" data-panel="value">
          <div class="dialog-row">
          <div class="dialog-field dialog-field-wide"><label class="form-label" for="property-name">${t.misc.propertyDialog.name}</label>
            <input id="property-name" class="form-input" maxlength="60" required value="${esc(existing?.label ?? '')}" placeholder="${t.misc.propertyDialog.namePlaceholder}" aria-describedby="property-name-err">
            <span class="dialog-error" id="property-name-err"></span></div>
          <div class="dialog-field"><label class="form-label" for="property-use">${t.misc.propertyDialog.type}</label>
            <select id="property-use" class="form-input">${PROPERTY_USES.map((use) => `<option value="${esc(use)}" ${existing?.use === use ? 'selected' : ''}>${esc(t.property.uses[use])}</option>`).join('')}</select></div>
          </div>
                      <div class="dialog-field"><label class="form-label" for="property-value">${t.misc.propertyDialog.estimate}${infoTip(t.misc.propertyDialog.estimateTip)}</label>
              ${suffixed(`<input id="property-value" data-number="money" class="form-input" type="text" inputmode="decimal" required value="${formatNumberInput(existing?.value, 'money')}" placeholder="${t.misc.propertyDialog.estimatePlaceholder}" aria-describedby="property-value-err">`, '€')}
              <span class="dialog-error" id="property-value-err"></span></div>
            <div class="dialog-row">
              <div class="dialog-field"><label class="form-label" for="property-share">${t.misc.propertyDialog.ownership}${infoTip(t.misc.propertyDialog.ownershipTip)}</label>
                ${suffixed(`<input id="property-share" data-number="decimal" class="form-input" type="text" inputmode="decimal" required value="${formatNumberInput(existing?.share ?? 100, 'decimal')}" aria-describedby="property-share-err">`, '%')}
                <span class="dialog-error" id="property-share-err"></span></div>
              <div class="dialog-field"><label class="form-label" for="property-value-date">${t.misc.propertyDialog.estimateDate}</label>
                <input id="property-value-date" class="form-input" type="date" min="1900-01-01" max="${today}" required value="${esc(existing?.valueDate ?? today)}" aria-describedby="property-value-date-err">
                <span class="dialog-error" id="property-value-date-err"></span></div>
            </div>
          </div>
          <div class="dialog-panel" data-panel="mortgage" hidden>
            <div class="dialog-field"><label class="form-label" for="property-mortgage">${t.misc.propertyDialog.situation}</label>
              <select id="property-mortgage" class="form-input">
                <option value="unknown">${t.misc.propertyDialog.unknown}</option>
                <option value="none">${t.misc.propertyDialog.none}</option>
                <option value="known">${t.misc.propertyDialog.known}</option>
              </select></div>
            <div id="property-debt-fields" class="dialog-row">
              <div class="dialog-field dialog-field-wide"><label class="form-label" for="property-debt">${t.misc.propertyDialog.debt}${infoTip(t.misc.propertyDialog.debtTip)}</label>
                ${suffixed(`<input id="property-debt" data-number="money" class="form-input" type="text" inputmode="decimal" value="${formatNumberInput(existing?.debt, 'money')}" aria-describedby="property-debt-err">`, '€')}
                <span class="dialog-error" id="property-debt-err"></span></div>
              <div class="dialog-field dialog-field-wide"><label class="form-label" for="property-debt-date">${t.misc.propertyDialog.debtDate}</label>
                <input id="property-debt-date" class="form-input" type="date" min="1900-01-01" max="${today}" value="${esc(existing?.debtDate ?? today)}" aria-describedby="property-debt-date-err">
                <span class="dialog-error" id="property-debt-date-err"></span></div>
            </div>
            <details class="dialog-optional" id="property-payoff"><summary>${t.misc.propertyDialog.payoff}</summary>
              <div class="dialog-optional-body">
                <div class="dialog-row">
                  <div class="dialog-field"><label class="form-label" for="property-rate">${t.misc.propertyDialog.rate}${infoTip(t.misc.propertyDialog.rateTip)}</label>
                    ${suffixed(`<input id="property-rate" data-number="decimal" class="form-input" type="text" inputmode="decimal" placeholder="${t.misc.propertyDialog.ratePlaceholder}" value="${formatNumberInput(existing?.mortgageTerms?.annualRate, 'decimal')}" aria-describedby="property-rate-err">`, t.misc.propertyDialog.rateUnit)}
                    <span class="dialog-error" id="property-rate-err"></span></div>
                  <div class="dialog-field"><label class="form-label" for="property-payment">${t.misc.propertyDialog.payment}${infoTip(t.misc.propertyDialog.paymentTip)}</label>
                    ${suffixed(`<input id="property-payment" data-number="money" class="form-input" type="text" inputmode="decimal" placeholder="${t.misc.propertyDialog.paymentPlaceholder}" value="${formatNumberInput(existing?.mortgageTerms?.monthlyPayment, 'money')}" aria-describedby="property-payment-err">`, t.misc.propertyDialog.paymentUnit)}
                    <span class="dialog-error" id="property-payment-err"></span></div>
                </div>
                <div class="dialog-notes">
                  <p class="note" id="property-payoff-result" aria-live="polite"></p>
                  <p class="note">${t.misc.propertyDialog.assumes}</p>
                </div>
              </div>
            </details>
          </div>
        </div>
        <div id="property-preview" class="property-preview" aria-live="polite"></div>
        <p id="property-error" class="dialog-error dialog-error-compact" role="alert"></p>
        <div class="dialog-actions"><button type="button" class="btn btn-sm btn-ghost js-property-cancel">${t.common.cancel}</button><button type="submit" class="btn btn-sm btn-primary js-property-save">${existing ? t.misc.propertyDialog.apply : t.dialogs.addToDraft}</button></div>
    </form>`;
    const input = (id: string) => overlay.querySelector<HTMLInputElement>(`#property-${id}`)!;
    const form = overlay.querySelector<HTMLFormElement>('form')!;
    form.noValidate = true;
    const { setErr } = makeDialogHelpers(overlay);
    const mortgage = overlay.querySelector<HTMLSelectElement>('#property-mortgage')!;
    const payoff = overlay.querySelector<HTMLDetailsElement>('#property-payoff')!;
    const payoffResult = overlay.querySelector<HTMLElement>('#property-payoff-result')!;
    const debt = input('debt');
    const debtDate = input('debt-date');
    const rate = input('rate');
    const payment = input('payment');
    mortgage.value = existing?.mortgage ?? 'unknown';
    const mortgageTerms = () =>
      !payoff.hidden && rate.value && payment.value
        ? { annualRate: amount('rate'), monthlyPayment: amount('payment') }
        : undefined;
    const numeric = {
      value: ['money', 0, MAX_PROPERTY_AMOUNT],
      share: ['decimal', 0.000001, 100],
      debt: ['money', 0, MAX_PROPERTY_AMOUNT],
      rate: ['decimal', 0, MAX_MORTGAGE_RATE],
      payment: ['money', 0.01, MAX_PROPERTY_AMOUNT],
    } satisfies Record<string, [NumberKind, number, number]>;
    const amount = (field: keyof typeof numeric) =>
      parseNumberInput(input(field).value, numeric[field][0]);
    const checkNumbers = () => {
      for (const [field, [kind, min, max]] of Object.entries(numeric)) {
        input(field).setCustomValidity(numberFieldError(input(field).value, kind, min, max));
      }
    };
    const read = (): Property => ({
      id,
      label: input('name').value.trim(),
      use: overlay.querySelector<HTMLSelectElement>('#property-use')!.value as PropertyUse,
      value: amount('value'),
      share: amount('share'),
      valueDate: input('value-date').value,
      mortgage: mortgage.value as Property['mortgage'],
      debt: mortgage.value === 'known' ? amount('debt') : null,
      debtDate: mortgage.value === 'known' ? debtDate.value : null,
      mortgageTerms: mortgageTerms(),
    });
    const update = () => {
      const known = mortgage.value === 'known';
      overlay.querySelector<HTMLElement>('#property-debt-fields')!.hidden = !known;
      for (const field of [debt, debtDate]) {
        field.disabled = !known;
        field.required = known;
      }
      payoff.hidden = !known || amount('debt') === 0;
      rate.disabled = payment.disabled = payoff.hidden;
      rate.required = !payoff.hidden && Boolean(payment.value);
      payment.required = !payoff.hidden && Boolean(rate.value);
      checkNumbers();
      const terms = mortgageTerms();
      const result =
        terms && [debt, debtDate, rate, payment].every((field) => field.validity.valid)
          ? estimateMortgagePayoff(amount('debt'), debtDate.value, terms)
          : null;
      payoffResult.textContent = !result
        ? ''
        : 'month' in result
          ? result.month < today.slice(0, 7)
            ? t.misc.propertyDialog.payoffPast(fmtMon(result.month))
            : t.misc.propertyDialog.payoffIn(fmtMon(result.month))
          : result.reason === 'interest'
            ? t.misc.propertyDialog.noReduction
            : t.misc.propertyDialog.noPayoff;
      const preview = overlay.querySelector<HTMLElement>('#property-preview')!;
      const fields = ['value', 'share', ...(known ? ['debt'] : [])];
      if (fields.some((id) => !input(id).value || !input(id).validity.valid)) {
        preview.innerHTML = `<p class="note">${t.misc.propertyDialog.previewEmpty}</p>`;
        return;
      }
      const property = read();
      const equity = propertyEquity(property);
      preview.innerHTML = `<dl class="snapd-review-values">
        <div><dt>${t.misc.propertyDialog.yourShare}</dt><dd>${fmtEur2((property.value * property.share) / 100)}</dd></div>
        <div><dt>${t.misc.propertyDialog.mortgage}</dt><dd>${known ? fmtEur2(property.debt!) : property.mortgage === 'none' ? fmtEur2(0) : t.misc.propertyDialog.notKnown}</dd></div>
        <div><dt title="${t.misc.propertyDialog.equityTip}">${t.misc.propertyDialog.equity}</dt><dd class="${equity !== null && equity < 0 ? 'neg' : ''}">${equity === null ? t.misc.propertyDialog.notCalculated : fmtEur2(equity)}</dd></div>
        </dl>
        ${equity !== null && equity < 0 ? `<p class="note">${t.misc.propertyDialog.underwater}</p>` : ''}`;
    };
    let saving = false;
    const dismiss = () => {
      if (!saving) dialog.dismiss(false);
    };
    const onChange = (event: Event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
        setErr(event.target.id, '');
        if (
          event.target === rate ||
          event.target === payment ||
          event.target === mortgage ||
          event.target === debt
        ) {
          setErr(rate.id, '');
          setErr(payment.id, '');
        }
      }
      overlay.querySelector<HTMLElement>('#property-error')!.textContent = '';
      update();
    };
    form.addEventListener('input', onChange);
    form.addEventListener('change', onChange);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (saving) return;
      const error = overlay.querySelector<HTMLElement>('#property-error')!;
      error.textContent = '';
      let valid = true;
      checkNumbers();
      form.querySelectorAll('input').forEach((field) => {
        // The browser words its own messages in its language, not the app's.
        const message =
          field.disabled || field.checkValidity()
            ? ''
            : field.validity.customError
              ? field.validationMessage
              : field.validity.valueMissing
                ? t.misc.propertyDialog.fieldRequired
                : t.misc.propertyDialog.fieldInvalid;
        setErr(field.id, message);
        if (message) valid = false;
      });
      if (!input('name').value.trim()) {
        setErr('property-name', t.misc.propertyDialog.nameRequired);
        valid = false;
      }
      if (!valid) {
        focusFirstInvalid(overlay);
        return;
      }
      const property = read();
      try {
        serializeProperties([property]);
        saving = true;
        overlay.setAttribute('aria-busy', 'true');
        overlay.querySelector<HTMLButtonElement>('.js-property-cancel')!.disabled = true;
        const remove = overlay.querySelector<HTMLButtonElement>('.dialog-remove');
        if (remove) remove.disabled = true;
        await options.onSave(
          property,
          overlay.querySelector<HTMLButtonElement>('.js-property-save')!,
        );
        dialog.dismiss(true);
      } catch (reason) {
        error.textContent = t.misc.propertyDialog.applyFailed(
          reason instanceof Error ? reason.message : String(reason),
        );
      } finally {
        saving = false;
        overlay.removeAttribute('aria-busy');
        overlay.querySelector<HTMLButtonElement>('.js-property-cancel')!.disabled = false;
        const remove = overlay.querySelector<HTMLButtonElement>('.dialog-remove');
        if (remove) remove.disabled = false;
      }
    });
    update();
    openDialogShell(dialog, {
      overlay,
      onDismiss: dismiss,
      onCancel: dismiss,
      cancelSelector: '.js-property-cancel',
      confirmDiscard,
      initialFocusSelector: '#property-name',
      onRemove: options.onRemove,
    });
    attachInfoTips(overlay);
    bindDialogTabs(overlay);
  });
}
