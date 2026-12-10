import { X_ICON } from '../icons';
import { getSettings, setSettings, getAlertSettings } from '../../store/config';
import { showMsg, esc } from '../../utils';
import type { Settings } from '../../types';
import { infoTip } from '../../ui/infoTip';
import { refreshAttention } from '../../ui/attention';
import {
  settingsCardHeader,
  _formDirty,
  trackFormDirty,
  toastResult,
  errorText,
  isCardBusy,
  withCardGuard,
} from './shared';

// ── Portfolio behavior ────────────────────────────────────

/** Extract rules from settings: rule_1_label, rule_1_value, rule_2_label, ... */
export function rulesFromSettings(settings: Settings): { label: string; value: string }[] {
  const rules: { label: string; value: string }[] = [];
  for (let i = 1; i <= 20; i++) {
    const label = settings[`rule_${i}_label`];
    const value = settings[`rule_${i}_value`];
    if (label !== undefined || value !== undefined) {
      rules.push({ label: label || '', value: value || '' });
    }
  }
  return rules;
}

export function renderPortfolioBehaviorCard(settings: Settings): string {
  const alertSettings = getAlertSettings();
  const threshold = alertSettings.driftThresholdPct || 5;
  const rules = rulesFromSettings(settings);

  const rows = rules.map((r, i) => renderRuleRow(r, i)).join('');
  return `
    <div class="card card-collapsible" id="settings-card-portfolio-behavior" data-card-key="portfolio-behavior">
      ${settingsCardHeader('portfolio-behavior', 'Portfolio behavior', 'Drift alerts and reinvestment rules')}
      <div class="card-body">
        <div class="card-section-head">ALERTS</div>
                <div class="settings-field">
          <label class="settings-field-label" for="alert-drift-threshold">
            Drift alert threshold (percentage points)
            ${infoTip('A badge appears on the Portfolio tab when max drift exceeds this threshold. Status colors in the drift table also use this threshold (2x for high drift).')}
          </label>
          <input
            type="number"
            id="alert-drift-threshold"
            class="form-input form-input-sm"
            value="${threshold}"
            min="1"
            max="20"
            step="0.01"
            style="width:100px"
            placeholder="5"
          />
        </div>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-save-alerts">Save alerts</button>
          <span id="alerts-msg" class="form-msg"></span>
        </div>
        <div class="u-margin-top-1p25rem card-section-head">REINVESTMENT RULES</div>
        <p class="note mb-3">How you reinvest dividends and sale proceeds. Shown on Overview as reminders.</p>
        <div id="settings-rules-tbl" class="settings-items">
          ${rows}
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-add-rule">+ Add rule</button>
          <button class="btn btn-primary btn-sm" id="btn-save-rules">Save rules</button>
          <span id="rules-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

/** Rebuild the full rule_N_label/rule_N_value key set from a rules array;
 *  shared by Save and Delete so both persist identical key numbering. */
async function persistRules(rules: { label: string; value: string }[]): Promise<void> {
  const currentSettings = getSettings();
  const updates: Record<string, string | null> = {};
  for (const key of Object.keys(currentSettings)) {
    if (/^rule_\d+_(label|value)$/.test(key)) updates[key] = null;
  }
  rules.forEach((r, i) => {
    if (r.label || r.value) {
      updates[`rule_${i + 1}_label`] = r.label;
      updates[`rule_${i + 1}_value`] = r.value;
    }
  });
  await setSettings(updates);
}

type RuleDraft = { label: string; value: string; removed?: boolean };

function renderRuleRow(r: RuleDraft, i: number): string {
  const removed = !!r.removed;
  const disabled = removed ? ' disabled' : '';
  const action = removed
    ? `<button class="btn btn-sm btn-outline js-del-rule" data-idx="${i}" aria-label="Undo remove rule ${i + 1}">Undo remove</button>`
    : `<button class="btn btn-sm btn-danger js-del-rule" data-idx="${i}">${X_ICON} Remove</button>`;
  return `
    <div class="settings-item settings-rule-row${removed ? ' settings-item-removed' : ''}" data-idx="${i}"${removed ? ' data-removed="true"' : ''}>
      <div class="u-flex-direction-column settings-item-fields">
        <div class="settings-field">
          <label class="settings-field-label">Description</label>
          <input class="form-input form-input-sm" data-field="label" value="${esc(r.label)}" placeholder="e.g. Dividends reinvested"${disabled}>
        </div>
        <div class="settings-field">
          <label class="settings-field-label">Action</label>
          <input class="form-input form-input-sm" data-field="value" value="${esc(r.value)}" placeholder="e.g. into IWDA weekly"${disabled}>
        </div>
      </div>
      <div class="u-text-align-right u-margin-top-4px">${removed ? '<span class="badge b-draft-removed">Removed</span> ' : ''}${action}</div>
    </div>
  `;
}

/** Mark a rule for removal (or undo the mark); Save rules commits it. */
function toggleRuleRemoval(root: HTMLElement, idx: number): void {
  if (isCardBusy('portfolio-behavior')) return;
  const rules = collectRules(root, true);
  const rule = rules[idx];
  if (!rule) return;
  rule.removed = !rule.removed;
  rerenderRulesTable(root, rules);
  root
    .querySelector<HTMLButtonElement>(`.settings-rule-row[data-idx="${idx}"] .js-del-rule`)
    ?.focus();
}

export function attachPortfolioBehaviorListeners(root: HTMLElement): void {
  const alertsDirty = trackFormDirty(
    root,
    'alerts',
    '#settings-card-portfolio-behavior > .card-body > .settings-field',
  );
  const rulesDirty = trackFormDirty(
    root,
    'rules',
    '#settings-rules-tbl',
    () => JSON.stringify(collectRules(root, true)),
    undefined,
    () => rerenderRulesTable(root, rulesFromSettings(getSettings())),
  );
  _formDirty.set('rules', rulesDirty);
  root.querySelector('#btn-save-alerts')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-alerts') as HTMLButtonElement;
    const input = root.querySelector('#alert-drift-threshold') as HTMLInputElement;
    const value = parseFloat(input.value);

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
      toastResult('alerts-msg', 'Alerts saved', 'success');
      refreshAttention();
    } catch (err) {
      toastResult('alerts-msg', 'Could not save alerts: ' + errorText(err), 'error');
    }
  });

  root.querySelector('#btn-add-rule')?.addEventListener('click', () => {
    const rules = collectRules(root, true);
    rules.push({ label: '', value: '' });
    rerenderRulesTable(root, rules);
  });

  root.querySelector('#btn-save-rules')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-rules') as HTMLButtonElement;
    const rules = collectRules(root);
    try {
      await withCardGuard('portfolio-behavior', btn, () => persistRules(rules), {
        busyText: 'Saving...',
      });
      rerenderRulesTable(root, rules);
      rulesDirty.commit();
      toastResult('rules-msg', 'Rules saved', 'success');
    } catch (err) {
      toastResult('rules-msg', 'Could not save rules: ' + errorText(err), 'error');
    }
  });

  root.querySelector('#settings-rules-tbl')?.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('.js-del-rule');
    if (!btn) return;
    const idx = parseInt(btn.dataset.idx ?? '');
    if (!isNaN(idx)) toggleRuleRemoval(root, idx);
  });
}

/** Rule rows as shown; rows marked for removal are skipped unless `includeRemoved`. */
function collectRules(root: HTMLElement, includeRemoved = false): RuleDraft[] {
  const rows = root.querySelectorAll<HTMLElement>('.settings-rule-row');
  return [...rows]
    .map((row) => {
      const rule: RuleDraft = {
        label: (row.querySelector('[data-field="label"]') as HTMLInputElement).value.trim(),
        value: (row.querySelector('[data-field="value"]') as HTMLInputElement).value.trim(),
      };
      if (row.dataset.removed === 'true') rule.removed = true;
      return rule;
    })
    .filter((rule) => includeRemoved || !rule.removed);
}

export function rerenderRulesTable(root: HTMLElement, rules: RuleDraft[]): void {
  const tbl = root.querySelector('#settings-rules-tbl');
  if (!tbl) return;
  tbl.innerHTML = rules.map((r, i) => renderRuleRow(r, i)).join('');
  _formDirty.get('rules')?.refresh();
}
