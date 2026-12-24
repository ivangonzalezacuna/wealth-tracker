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
import { showMsg, esc, fmtEur } from '../../utils';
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

const COST_BASIS_LABEL: Record<string, string> = {
  avgco: 'Average cost',
  fifo: 'FIFO (first in, first out)',
  lifo: 'LIFO (last in, first out)',
  hifo: 'HIFO (highest cost first)',
};
const COST_BASIS_HELP: Record<string, string> = {
  avgco: 'Every share counts at the same average price. The simplest option.',
  fifo: 'The oldest shares are sold first. This is the usual rule for German tax.',
  lifo: 'The newest shares are sold first. The effect on gains depends on how prices moved.',
  hifo: 'The most expensive shares are sold first, which lowers the gain. Not allowed everywhere.',
};
document.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  if (el.id !== 'set-cost-basis-method') return;
  const help = document.getElementById('set-cost-basis-help');
  if (help) help.textContent = COST_BASIS_HELP[el.value] ?? '';
});

export function costBasisFieldsHtml(current: string): string {
  return `
      <div class="form-group field-row">
        <label class="form-label" for="set-cost-basis-method">Method${infoTip('Choose how realized gains are calculated when you sell shares.')}</label>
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
  return amount ? `${fmtEur(amount)} · ${INTERVAL_LABELS[getContributionInterval()]}` : 'Not set';
}

export function calcAssumptionsSummary(): string {
  const method = COST_BASIS_LABEL[getCostBasisMethod()] ?? COST_BASIS_LABEL.avgco;
  const rate = parseFloat(getSettings().riskFreeRate || '2');
  return `${method.split(' (')[0]} · ${formatNumberInput(rate, 'decimal')} %/yr`;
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
  const primaryNote = hasPrimary
    ? ''
    : '<p class="note">Goals and the forecast do not use this amount yet. To use it, open Accounts and mark one investment account as primary.</p>';

  return `
    <div class="card card-collapsible" id="settings-card-contributions" data-card-key="contributions">
      ${settingsCardHeader('contributions', 'Portfolio contributions', contributionsSummary())}
      <div class="card-body">
        <div class="form-group field-row">
          <label class="form-label" for="set-contrib-budget">
            Contribution amount${infoTip('How much you invest each time. Used for rebalancing suggestions and forecasts.')}
          </label>
          ${suffixed(
            `<input type="text" inputmode="decimal" id="set-contrib-budget" data-number="money" class="form-input"
            value="${esc(formatNumberInput(getContributionBudgetAmount() || null, 'money'))}" placeholder="e.g. 500">`,
            '€',
          )}
          ${primaryNote}
        </div>
        <div class="form-group field-row">
          <label class="form-label" for="set-contribution-interval">
            How often you invest${infoTip('How often you invest that amount.')}
          </label>
          <select id="set-contribution-interval" class="form-input">${contributionIntervalOptions}</select>
        </div>
        <div class="form-group field-row">
          <label class="form-label" for="set-calibration-interval">
            Show plan per${infoTip('The time frame for suggested amounts, for example how much per month.')}
          </label>
          <select id="set-calibration-interval" class="form-input">${intervalOptions}</select>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-contributions">Save contributions</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="contributions-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

export function attachContributionsListeners(root: HTMLElement): void {
  const contributionsDirty = trackFormDirty(
    root,
    'contributions',
    '#settings-card-contributions .card-body',
  );
  root.querySelector('#btn-save-contributions')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-contributions') as HTMLButtonElement;
    const budgetRaw =
      (root.querySelector('#set-contrib-budget') as HTMLInputElement | null)?.value || '';
    const budgetError = numberFieldError(budgetRaw, 'money', 0);
    if (budgetError) {
      showMsg('contributions-msg', budgetError, false);
      return;
    }
    const budget = budgetRaw.trim() ? String(parseNumberInput(budgetRaw, 'money')) : '';
    const contributionInterval =
      (root.querySelector('#set-contribution-interval') as HTMLSelectElement | null)?.value ||
      'monthly';
    const interval =
      (root.querySelector('#set-calibration-interval') as HTMLSelectElement | null)?.value ||
      'monthly';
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
        { busyText: 'Saving...' },
      );
      contributionsDirty.commit();
      setCardSummary('contributions', contributionsSummary());
      toastResult('contributions-msg', 'Contributions saved', 'success');
    } catch (err) {
      toastResult('contributions-msg', 'Could not save contributions: ' + errorText(err), 'error');
    }
  });
}

export function renderCalcAssumptionsCard(settings: Settings): string {
  const current = getCostBasisMethod();
  const riskFreeRate = parseFloat(settings.riskFreeRate || '2');

  return `
    <div class="card card-collapsible" id="settings-card-calc-assumptions" data-card-key="calc-assumptions">
      ${settingsCardHeader('calc-assumptions', 'Calculation assumptions', calcAssumptionsSummary())}
      <div class="card-body">
        <div class="card-section-head">COST-BASIS METHOD</div>
        <div id="settings-costbasis-fields">${costBasisFieldsHtml(current)}</div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-cost-basis">Save cost-basis method</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="costbasis-msg" class="form-msg"></span>
        </div>
        <div class="u-mt-7 card-section-head">ANALYTICS</div>
                <div class="form-group field-row" id="settings-analytics-fields">
          <label class="form-label" for="analytics-risk-free-rate">
            Risk-free rate
            ${infoTip('What a very safe investment pays per year. Used to judge whether your risk paid off.')}
          </label>
          ${suffixed(
            `<input
            type="text"
            inputmode="decimal"
            id="analytics-risk-free-rate" data-number="decimal"
            class="form-input"
            value="${formatNumberInput(riskFreeRate, 'decimal')}"
            placeholder="2"
            aria-label="Risk-free rate (% per year)"
          />`,
            '%/yr',
          )}
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-analytics">Save analytics</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="analytics-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

export function attachCalcAssumptionsListeners(root: HTMLElement): void {
  const costBasisDirty = trackFormDirty(root, 'cost-basis', '#settings-costbasis-fields');
  _formDirty.set('cost-basis', costBasisDirty);
  const analyticsDirty = trackFormDirty(root, 'analytics', '#settings-analytics-fields');
  root.querySelector('#btn-save-cost-basis')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-cost-basis') as HTMLButtonElement;
    const method =
      (root.querySelector('#set-cost-basis-method') as HTMLSelectElement | null)?.value || 'avgco';
    try {
      await withCardGuard('calc-assumptions', btn, () => setSetting('costBasisMethod', method), {
        busyText: 'Saving...',
      });
      costBasisDirty.commit();
      setCardSummary('calc-assumptions', calcAssumptionsSummary());
      toastResult('costbasis-msg', 'Cost-basis method saved', 'success');
    } catch (err) {
      toastResult('costbasis-msg', 'Could not save cost-basis method: ' + errorText(err), 'error');
    }
  });

  root.querySelector('#btn-save-analytics')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-analytics') as HTMLButtonElement;
    const rfrInput = root.querySelector('#analytics-risk-free-rate') as HTMLInputElement;
    const rfrValue = parseNumberInput(rfrInput.value, 'decimal');

    if (isNaN(rfrValue) || rfrValue < 0 || rfrValue > 20) {
      showMsg('analytics-msg', 'Risk-free rate must be between 0 and 20', false);
      return;
    }

    try {
      await withCardGuard(
        'calc-assumptions',
        btn,
        () => setSettings({ riskFreeRate: String(rfrValue) }),
        { busyText: 'Saving...' },
      );
      analyticsDirty.commit();
      setCardSummary('calc-assumptions', calcAssumptionsSummary());
      toastResult('analytics-msg', 'Analytics saved', 'success');
    } catch (err) {
      toastResult('analytics-msg', 'Could not save analytics: ' + errorText(err), 'error');
    }
  });
}
