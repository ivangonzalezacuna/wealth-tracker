import { fieldErrorHtml, makeDialogHelpers } from '../../ui/modalShell';
import { t } from '../../i18n';
import { formatNumberInput, parseNumberInput } from '../../number';
import { setSettings, getAlertSettings } from '../../store/config';
import { infoTip } from '../../ui/infoTip';
import { suffixed } from '../../ui/dialogParts';
import { refreshAttention } from '../../ui/attention';
import {
  settingsCardHeader,
  setCardSummary,
  trackFormDirty,
  toastResult,
  errorText,
  withCardGuard,
} from './shared';

function summary(): string {
  const threshold = getAlertSettings().driftThresholdPct || 5;
  return t.misc.driftSummary(formatNumberInput(threshold, 'decimal'));
}

export function renderPortfolioBehaviorCard(): string {
  const alertSettings = getAlertSettings();
  const threshold = alertSettings.driftThresholdPct || 5;
  return `
    <div class="card card-collapsible" id="settings-card-portfolio-behavior" data-card-key="portfolio-behavior">
      ${settingsCardHeader('portfolio-behavior', t.settings.behaviourCard.title, summary())}
      <div class="card-body">
                <div class="form-group field-row" id="settings-alert-fields">
          <label class="form-label" for="alert-drift-threshold">
            ${t.settings.behaviourCard.threshold}
            ${infoTip(t.settings.behaviourCard.thresholdTip)}
          </label>
          ${suffixed(
            `<input
            type="text"
            inputmode="decimal"
            id="alert-drift-threshold" data-number="decimal"
            class="form-input"
            value="${formatNumberInput(threshold, 'decimal')}"
            placeholder="5"
            aria-label="${t.settings.behaviourCard.thresholdLabel}"
          />`,
            t.settings.behaviourCard.unit,
          )}
          ${fieldErrorHtml('alert-drift-threshold')}
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-alerts">${t.settings.behaviourCard.save}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="alerts-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

export function attachPortfolioBehaviorListeners(root: HTMLElement): void {
  const alertsDirty = trackFormDirty(root, 'alerts', '#settings-alert-fields');
  root.querySelector('#btn-save-alerts')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-alerts') as HTMLButtonElement;
    const input = root.querySelector('#alert-drift-threshold') as HTMLInputElement;
    const value = parseNumberInput(input.value, 'decimal');

    if (isNaN(value) || value < 1 || value > 20) {
      makeDialogHelpers(root).setErr(input.id, t.settings.behaviourCard.range);
      return;
    }

    const alertSettings = { driftThresholdPct: value };
    const saved = alertsDirty.read();
    try {
      await withCardGuard(
        'portfolio-behavior',
        btn,
        () =>
          setSettings({
            alerts: JSON.stringify(alertSettings),
          }),
        {
          busyText: t.settings.saving,
        },
      );
      alertsDirty.commit(saved);
      setCardSummary('portfolio-behavior', summary());
      toastResult('alerts-msg', t.settings.behaviourCard.saved, 'success');
      refreshAttention();
    } catch (err) {
      toastResult('alerts-msg', t.settings.behaviourCard.saveFailed(errorText(err)), 'error');
    }
  });
}
