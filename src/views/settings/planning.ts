import { fieldErrorHtml, makeDialogHelpers } from '../../ui/modalShell';
import { t } from '../../i18n';
import { formatNumberInput, numberFieldError, parseNumberInput } from '../../number';
import {
  setSettings,
  setSetting,
  getCostBasisMethod,
  getContributionBudgetAmount,
  getContributionInterval,
  getCalibrationInterval,
  getAccounts,
  getSettings,
} from '../../store/config';
import { isAccountOpenNow } from '../../model/accounts';
import { INTERVAL_LABELS } from '../../model/contributions';
import { esc, fmtEur } from '../../utils';
import type { Settings } from '../../types';
import { infoTip } from '../../ui/infoTip';
import { suffixed } from '../../ui/dialogParts';
import {
  settingsCardHeader,
  setCardSummary,
  _formDirty,
  trackFormDirty,
  toastResult,
  errorText,
  withCardGuard,
} from './shared';

const COST_BASIS_LABEL = t.settings.costBasis.labels;
const COST_BASIS_HELP = t.settings.costBasis.help;
document.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  if (el.id !== 'set-cost-basis-method') return;
  const help = document.getElementById('set-cost-basis-help');
  if (help) help.textContent = COST_BASIS_HELP[el.value] ?? '';
});

export function costBasisFieldsHtml(current: string): string {
  return `
      <div class="form-group field-row">
        <label class="form-label" for="set-cost-basis-method">${t.settings.costBasis.method}${infoTip(t.settings.costBasis.methodTip)}</label>
        <select class="form-input" id="set-cost-basis-method">
          ${Object.entries(COST_BASIS_LABEL)
            .map(
              ([value, label]) =>
                `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`,
            )
            .join('')}
        </select>
        <p class="note settings-method-help" id="set-cost-basis-help">${COST_BASIS_HELP[current] ?? COST_BASIS_HELP.avgco}</p>
      </div>`;
}

function contributionsSummary(): string {
  const amount = getContributionBudgetAmount();
  return amount
    ? `${fmtEur(amount)} · ${INTERVAL_LABELS[getContributionInterval()]}`
    : t.settings.contributions.notSet;
}

export function calcAssumptionsSummary(): string {
  const method = COST_BASIS_LABEL[getCostBasisMethod()] ?? COST_BASIS_LABEL.avgco;
  const rate = parseFloat(getSettings().riskFreeRate || '2');
  return t.settings.assumptions.summary(method.split(' (')[0], formatNumberInput(rate, 'decimal'));
}

export function renderContributionsCard(_settings: Settings): string {
  const intervalOptions = Object.entries(INTERVAL_LABELS)
    .map(
      ([val, label]) =>
        `<option value="${esc(val)}" ${getCalibrationInterval() === val ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
  const contributionIntervalOptions = Object.entries(INTERVAL_LABELS)
    .map(
      ([val, label]) =>
        `<option value="${esc(val)}" ${getContributionInterval() === val ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');

  const hasPrimary = getAccounts().some(
    (a) =>
      a.isPrimaryInvestment && a.moneyType?.toLowerCase() === 'investment' && isAccountOpenNow(a),
  );
  const primaryNote = hasPrimary ? '' : `<p class="note">${t.settings.contributions.noPrimary}</p>`;

  return `
    <div class="card card-collapsible" id="settings-card-contributions" data-card-key="contributions">
      ${settingsCardHeader('contributions', t.settings.contributions.title, contributionsSummary())}
      <div class="card-body">
        <div class="form-group field-row">
          <label class="form-label" for="set-contrib-budget">
            ${t.settings.contributions.amount}${infoTip(t.settings.contributions.amountTip)}
          </label>
          ${suffixed(
            `<input type="text" inputmode="decimal" id="set-contrib-budget" data-number="money" class="form-input"
            value="${esc(formatNumberInput(getContributionBudgetAmount() || null, 'money'))}" placeholder="${t.settings.contributions.amountPlaceholder}">`,
            '€',
          )}
          ${fieldErrorHtml('set-contrib-budget')}
          ${primaryNote}
        </div>
        <div class="form-group field-row">
          <label class="form-label" for="set-contribution-interval">
            ${t.settings.contributions.interval}${infoTip(t.settings.contributions.intervalTip)}
          </label>
          <select id="set-contribution-interval" class="form-input">${contributionIntervalOptions}</select>
        </div>
        <div class="form-group field-row">
          <label class="form-label" for="set-calibration-interval">
            ${t.settings.contributions.planPer}${infoTip(t.settings.contributions.planPerTip)}
          </label>
          <select id="set-calibration-interval" class="form-input">${intervalOptions}</select>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-contributions">${t.settings.contributions.save}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="contributions-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

type Field = HTMLInputElement | HTMLSelectElement;

/** Differs from what the card was drawn with, so the user meant to change it. */
function isEdited(field: Field): boolean {
  if (field instanceof HTMLSelectElement) return !field.selectedOptions[0]?.defaultSelected;
  const typed = (value: string) => (value.trim() ? parseNumberInput(value, 'money') : null);
  return !Object.is(typed(field.value), typed(field.defaultValue));
}

function rememberShown(field: Field, value: string): void {
  if (field instanceof HTMLInputElement) field.defaultValue = value;
  else for (const option of field.options) option.defaultSelected = option.value === value;
}

export function attachContributionsListeners(root: HTMLElement): void {
  const contributionsDirty = trackFormDirty(
    root,
    'contributions',
    '#settings-card-contributions .card-body',
  );
  const budgetInput = root.querySelector<HTMLInputElement>('#set-contrib-budget');
  const checkBudget = (error: string) =>
    makeDialogHelpers(root).setErr('set-contrib-budget', error);
  budgetInput?.addEventListener('blur', () =>
    checkBudget(numberFieldError(budgetInput.value, 'money', 0)),
  );
  budgetInput?.addEventListener('input', () => checkBudget(''));

  root.querySelector('#btn-save-contributions')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-contributions') as HTMLButtonElement;
    const [budgetField, intervalField, planField] = [
      '#set-contrib-budget',
      '#set-contribution-interval',
      '#set-calibration-interval',
    ].map((id) => root.querySelector<Field>(id)!);
    // An open draft outlives a sync, so fields the user left alone keep the stored value.
    const budgetRaw = isEdited(budgetField)
      ? budgetField.value
      : formatNumberInput(getContributionBudgetAmount() || null, 'money');
    const budgetError = numberFieldError(budgetRaw, 'money', 0);
    if (budgetError) {
      makeDialogHelpers(root).setErr(budgetField.id, budgetError);
      return;
    }
    const budget = budgetRaw.trim() ? String(parseNumberInput(budgetRaw, 'money')) : '';
    const contributionInterval = isEdited(intervalField)
      ? intervalField.value
      : getContributionInterval();
    const interval = isEdited(planField) ? planField.value : getCalibrationInterval();
    const written = [
      [budgetField, budgetRaw],
      [intervalField, contributionInterval],
      [planField, interval],
    ] as const;
    const clicked = written.map(([field]) => field.value);
    try {
      await withCardGuard(
        'contributions',
        btn,
        async () => {
          await setSettings({
            monthly_contrib_budget: budget,
            contribution_interval: contributionInterval,
            calibration_interval: interval,
          });
        },
        { busyText: t.settings.saving },
      );
      const current = written.map(([field]) => field.value);
      for (const [field, value] of written) {
        field.value = value;
        rememberShown(field, value);
      }
      const saved = contributionsDirty.read();
      // Anything typed during the save stays a draft.
      written.forEach(([field], i) => {
        if (current[i] !== clicked[i]) field.value = current[i];
      });
      contributionsDirty.commit(saved);
      setCardSummary('contributions', contributionsSummary());
      toastResult('contributions-msg', t.settings.contributions.saved, 'success');
    } catch (err) {
      toastResult(
        'contributions-msg',
        t.settings.contributions.saveFailed(errorText(err)),
        'error',
      );
    }
  });
}

export function renderCalcAssumptionsCard(settings: Settings): string {
  const current = getCostBasisMethod();
  const riskFreeRate = parseFloat(settings.riskFreeRate || '2');

  return `
    <div class="card card-collapsible" id="settings-card-calc-assumptions" data-card-key="calc-assumptions">
      ${settingsCardHeader('calc-assumptions', t.settings.assumptions.title, calcAssumptionsSummary())}
      <div class="card-body">
        <div class="card-section-head">${t.settings.assumptions.costBasisHead}</div>
        <div data-draft-scope>
        <div id="settings-costbasis-fields">${costBasisFieldsHtml(current)}</div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-cost-basis">${t.settings.assumptions.saveCostBasis}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="costbasis-msg" class="form-msg"></span>
        </div>
        </div>
        <div class="u-mt-7 card-section-head">${t.settings.assumptions.analyticsHead}</div>
        <div data-draft-scope>
                <div class="form-group field-row" id="settings-analytics-fields">
          <label class="form-label" for="analytics-risk-free-rate">
            ${t.settings.assumptions.riskFree}
            ${infoTip(t.settings.assumptions.riskFreeTip)}
          </label>
          ${suffixed(
            `<input
            type="text"
            inputmode="decimal"
            id="analytics-risk-free-rate" data-number="decimal"
            class="form-input"
            value="${formatNumberInput(riskFreeRate, 'decimal')}"
            placeholder="2"
            aria-label="${t.settings.assumptions.riskFreeLabel}"
          />`,
            t.settings.assumptions.perYearUnit,
          )}
          ${fieldErrorHtml('analytics-risk-free-rate')}
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-analytics">${t.settings.assumptions.saveAnalytics}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="analytics-msg" class="form-msg"></span>
        </div>
        </div>
      </div>
    </div>`;
}

export function attachCalcAssumptionsListeners(root: HTMLElement): void {
  const costBasisDirty = trackFormDirty(
    root,
    'cost-basis',
    '#settings-costbasis-fields',
    undefined,
    () => {
      root.querySelector<HTMLSelectElement>('#set-cost-basis-method')!.value = getCostBasisMethod();
    },
  );
  _formDirty.set('cost-basis', costBasisDirty);
  const analyticsDirty = trackFormDirty(
    root,
    'analytics',
    '#settings-analytics-fields',
    undefined,
    () => {
      root.querySelector<HTMLInputElement>('#analytics-risk-free-rate')!.value = formatNumberInput(
        parseFloat(getSettings().riskFreeRate || '2'),
        'decimal',
      );
    },
  );
  root.querySelector('#btn-save-cost-basis')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-cost-basis') as HTMLButtonElement;
    const method =
      (root.querySelector('#set-cost-basis-method') as HTMLSelectElement | null)?.value || 'avgco';
    const saved = costBasisDirty.read();
    try {
      await withCardGuard('calc-assumptions', btn, () => setSetting('costBasisMethod', method), {
        busyText: 'Saving...',
      });
      costBasisDirty.commit(saved);
      setCardSummary('calc-assumptions', calcAssumptionsSummary());
      toastResult('costbasis-msg', t.settings.assumptions.costBasisSaved, 'success');
    } catch (err) {
      toastResult('costbasis-msg', t.settings.assumptions.costBasisFailed(errorText(err)), 'error');
    }
  });

  root.querySelector('#btn-save-analytics')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-analytics') as HTMLButtonElement;
    const rfrInput = root.querySelector('#analytics-risk-free-rate') as HTMLInputElement;
    const rfrValue = parseNumberInput(rfrInput.value, 'decimal');

    if (isNaN(rfrValue) || rfrValue < 0 || rfrValue > 20) {
      makeDialogHelpers(root).setErr(rfrInput.id, t.settings.assumptions.riskFreeRange);
      return;
    }

    const saved = analyticsDirty.read();
    try {
      await withCardGuard(
        'calc-assumptions',
        btn,
        () => setSettings({ riskFreeRate: String(rfrValue) }),
        { busyText: t.settings.saving },
      );
      analyticsDirty.commit(saved);
      setCardSummary('calc-assumptions', calcAssumptionsSummary());
      toastResult('analytics-msg', t.settings.assumptions.analyticsSaved, 'success');
    } catch (err) {
      toastResult('analytics-msg', t.settings.assumptions.analyticsFailed(errorText(err)), 'error');
    }
  });
}
