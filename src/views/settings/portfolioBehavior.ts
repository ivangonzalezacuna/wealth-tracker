import { formatNumberInput, parseNumberInput } from '../../number';
import { setSettings, getAlertSettings } from '../../store/config';
import { showMsg } from '../../utils';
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
  return `Drift alert · ${formatNumberInput(threshold, 'decimal')} pp`;
}

export function renderPortfolioBehaviorCard(): string {
  const alertSettings = getAlertSettings();
  const threshold = alertSettings.driftThresholdPct || 5;
  return `
    <div class="card card-collapsible" id="settings-card-portfolio-behavior" data-card-key="portfolio-behavior">
      ${settingsCardHeader('portfolio-behavior', 'Portfolio behavior', summary())}
      <div class="card-body">
                <div class="form-group field-row" id="settings-alert-fields">
          <label class="form-label" for="alert-drift-threshold">
            Drift alert threshold
            ${infoTip('A badge appears on the Portfolio tab when max drift exceeds this threshold. Status colors in the drift table also use this threshold (2x for high drift).')}
          </label>
          ${suffixed(
            `<input
            type="text"
            inputmode="decimal"
            id="alert-drift-threshold" data-number="decimal"
            class="form-input"
            value="${formatNumberInput(threshold, 'decimal')}"
            placeholder="5"
            aria-label="Drift alert threshold (percentage points)"
          />`,
            'pp',
          )}
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-alerts">Save alerts</button>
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
      showMsg('alerts-msg', 'Threshold must be between 1 and 20', false);
      return;
    }

    const alertSettings = { driftThresholdPct: value };
    try {
      await withCardGuard(
        'portfolio-behavior',
        btn,
        () =>
          setSettings({
            alerts: JSON.stringify(alertSettings),
          }),
        {
          busyText: 'Saving...',
        },
      );
      alertsDirty.commit();
      setCardSummary('portfolio-behavior', summary());
      toastResult('alerts-msg', 'Alerts saved', 'success');
      refreshAttention();
    } catch (err) {
      toastResult('alerts-msg', 'Could not save alerts: ' + errorText(err), 'error');
    }
  });
}
