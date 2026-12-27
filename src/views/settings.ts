import { combineList } from '../app/combineDraft';
import { listRows } from '../sync/entryRows';
import { connectForEdit, needsConnect, type ConnectRefusal } from '../app/bridge';
import { settingsCardHeader } from './settings/shared';
import { renderDraftBar } from './settings/draftBar';
import { bindRowGestures } from '../ui/rowGestures';
import {
  getAccounts,
  getHoldings,
  getSettings,
  setSettings,
  isConfigLoaded,
  getCostBasisMethod,
  getGoals,
} from '../store/config';
import type { ConfigChangeKind } from '../store/config';
import { loadConfigHistory } from '../db';
import { reinjectPendingMsg, esc, fmtEur, fmtEur2 } from '../utils';
import { isCollapsed } from '../ui/collapseState';
import { attachInfoTips } from '../ui/infoTip';
import { isSignedIn, hasEverGranted } from '../auth/google';
import { applyAttention, refreshAttention } from '../ui/attention';
import { isBusy } from '../sync/lock';
import { isSyncing } from '../sync/engine';

import { t } from '../i18n';
import { languageToggle } from '../ui/languageToggle';
import { navHash, SETTINGS_VIEWS, type SettingsView } from '../nav';
import { propertyDialog } from '../ui/propertyDialog';
import {
  parseProperties,
  PROPERTIES_KEY,
  propertyEquity,
  serializeProperties,
  type Property,
} from '../model/properties';
import {
  historyBodyHtml,
  historyItems,
  historySummary,
  renderConfigHistoryCard,
} from './settings/history';
import { historyDialog } from '../ui/historyDialog';
import { backupStatusHtml, renderBackupCard, attachBackupListeners } from './settings/backup';
import { renderReportCard, attachReportListeners } from './settings/report';
import {
  renderFxIntegrationsCard,
  refreshFxIntegrationStatus,
  attachFxIntegrationListeners,
  refreshImporterRows,
  renderCacheCard,
  refreshSyncRecoveryControls,
  attachCacheListeners,
} from './settings/integrations';
import { renderResetCard, attachResetListeners } from './settings/reset';
import { ss } from './settings/state';
import {
  renderPortfolioBehaviorCard,
  attachPortfolioBehaviorListeners,
} from './settings/portfolioBehavior';
import { listHeaderHtml, listRowHtml } from './settings/listRow';
import { renderGoalCard, rerenderGoalsTable, attachGoalListeners } from './settings/goals';
import {
  costBasisFieldsHtml,
  renderContributionsCard,
  attachContributionsListeners,
  renderCalcAssumptionsCard,
  attachCalcAssumptionsListeners,
  calcAssumptionsSummary,
} from './settings/planning';
import {
  renderHoldingsCard,
  attachHoldingListeners,
  rerenderHoldingsTable,
} from './settings/holdings';
import { keptItems, clearDraftMarks, createEditableListController } from './settings/editableList';
import {
  renderAccountsCard,
  attachAccountListeners,
  rerenderAccountsTable,
} from './settings/accounts';
import {
  setListDraftState,
  applySaveDirtyState,
  bindDraftActions,
  _formDirty,
  DRAFT_DISCARDED,
  toastResult,
  errorText,
  isCardBusy,
  withCardGuard,
  SYNC_LOCK_EXEMPT_IDS,
  SYNC_BUSY_TITLE,
  SETTINGS_TABS,
  applySettingsDefaultCollapseState,
  setCardSummary,
} from './settings/shared';
import { attachColorPickerSync, attachCardCollapseListeners } from './settings/helpers';
import type { CardKey } from './settings/shared';
export { generateId, parseHoldingName } from './settings/helpers';
export {
  setListDraftState,
  bindDraftActions,
  _formDirty,
  trackFormDirty,
  clearInlineMsg,
  toastResult,
  errorText,
  isCardBusy,
  withCardGuard,
  SYNC_BUSY_TITLE,
} from './settings/shared';
export { holdingFilterHidden } from './settings/accounts';
export { refreshSyncRecoveryControls } from './settings/integrations';
export { _getEligibleYears } from './settings/report';
export { renderConfigHistoryCard } from './settings/history';

export type { CardKey } from './settings/shared';

export function applySyncBusyState(): void {
  const root = document.getElementById('settings-content');
  if (!root) return;
  const busy = isBusy() || isSyncing();
  root.querySelectorAll<HTMLButtonElement>('.card button').forEach((btn) => {
    if (
      SYNC_LOCK_EXEMPT_IDS.has(btn.id) ||
      btn.dataset.hfilter !== undefined ||
      btn.dataset.tfilter !== undefined ||
      btn.classList.contains('js-card-toggle')
    )
      return;
    if (busy) {
      btn.disabled = true;
      btn.title = SYNC_BUSY_TITLE;
    } else if (btn.title === SYNC_BUSY_TITLE) {
      btn.disabled = btn.id === 'btn-download-report' && btn.dataset.reportReady !== 'true';
      btn.title = '';
      applySaveDirtyState(btn);
    }
  });
  const offline = !navigator.onLine;
  root
    .querySelectorAll<HTMLElement>('.js-offline-note')
    .forEach((note) => (note.hidden = !offline));
  if (!busy) {
    root
      .querySelectorAll<HTMLButtonElement>('[data-needs-online]')
      .forEach((btn) => (btn.disabled = offline));
  }
  renderDraftBar();
}

document.addEventListener(DRAFT_DISCARDED, () => renderSettings({ preserveDrafts: true }));

export function renderSettings(opts: { preserveDrafts?: boolean } = {}): void {
  const el = document.getElementById('settings-content');
  if (!el) return;
  if (!isConfigLoaded() || !(isSignedIn() || hasEverGranted())) {
    el.innerHTML = `<p class="note">${t.settings.signInFirst}</p>`;
    renderDraftBar();
    return;
  }

  const accounts = getAccounts();
  const holdings = getHoldings();
  const settings = getSettings();
  const drafts = new Map(
    opts.preserveDrafts
      ? Array.from(el.querySelectorAll<HTMLElement>('.settings-dirty[data-card-key]')).map(
          (card) => [card.dataset.cardKey!, card] as const,
        )
      : [],
  );
  const cardHtml = (key: CardKey, render: () => string): string =>
    drafts.has(key) ? `<div data-preserved-card="${key}"></div>` : render();
  applySettingsDefaultCollapseState();

  el.innerHTML = `
    <div class="subnav range-toggle settings-tabs" role="tablist" aria-label="${t.settings.sectionsLabel}">
      ${SETTINGS_TABS.map(
        (tab) =>
          `<button type="button" class="btn btn-sm btn-ghost" id="settings-tab-${tab.view}" role="tab" data-settings-view="${tab.view}" data-desc="${tab.desc}" aria-controls="${tab.panel}">${tab.label}</button>`,
      ).join('')}
    </div>
    <div class="note settings-attn-note" id="settings-attn-note" hidden></div>
    <div class="settings-group" id="settings-group-portfolio" role="tabpanel" aria-labelledby="settings-tab-portfolio">
      ${cardHtml('accounts', () => renderAccountsCard(accounts))}
      ${cardHtml('holdings', () => renderHoldingsCard(holdings))}
      ${cardHtml('properties', renderPropertiesCard)}
    </div>
    <div class="settings-group" id="settings-group-tracking" role="tabpanel" aria-labelledby="settings-tab-planning">
      ${cardHtml('contributions', () => renderContributionsCard(settings))}
      ${cardHtml('calc-assumptions', () => renderCalcAssumptionsCard(settings))}
      ${cardHtml('goal', () => renderGoalCard(settings))}
    </div>
    <div class="settings-group" id="settings-group-advanced" role="tabpanel" aria-labelledby="settings-tab-advanced">
      <section class="settings-adv-group" aria-labelledby="adv-data">
        <h3 class="settings-adv-label" id="adv-data">${t.settings.yourData}</h3>
        ${cardHtml('backup', renderBackupCard)}
        ${cardHtml('reports', renderReportCard)}
        ${cardHtml('config-history', () => renderConfigHistoryCard([]))}
      </section>
      <section class="settings-adv-group" aria-labelledby="adv-behaviour">
        <h3 class="settings-adv-label" id="adv-behaviour">${t.settings.behaviour}</h3>
        <div class="card settings-lang-card">
          <h3 class="card-title">${t.common.language}</h3>
          ${languageToggle()}
        </div>
        ${cardHtml('portfolio-behavior', () => renderPortfolioBehaviorCard())}
        ${cardHtml('integrations', () => renderFxIntegrationsCard(settings))}
      </section>
      <section class="settings-adv-group" aria-labelledby="adv-trouble">
        <h3 class="settings-adv-label" id="adv-trouble">${t.settings.troubleshooting}</h3>
        ${cardHtml('cache', renderCacheCard)}
      </section>
      <section class="settings-adv-group" aria-labelledby="adv-reset">
        <h3 class="settings-adv-label" id="adv-reset">${t.settings.resetGroup}</h3>
        ${cardHtml('reset', renderResetCard)}
      </section>
    </div>
  `;

  if (!drafts.has('accounts')) attachAccountListeners(el);
  if (!drafts.has('holdings')) attachHoldingListeners(el);
  if (!drafts.has('properties')) attachProperties(el);
  if (!drafts.has('contributions')) attachContributionsListeners(el);
  if (!drafts.has('calc-assumptions')) attachCalcAssumptionsListeners(el);
  if (!drafts.has('goal')) attachGoalListeners(el);
  if (!drafts.has('portfolio-behavior')) attachPortfolioBehaviorListeners(el);
  if (!drafts.has('integrations')) attachFxIntegrationListeners(el);
  if (!drafts.has('cache')) attachCacheListeners(el);
  if (!drafts.has('backup')) attachBackupListeners(el);
  if (!drafts.has('reset')) attachResetListeners(el);
  attachColorPickerSync(el);
  attachCardCollapseListeners(el);
  if (!drafts.has('reports')) attachReportListeners(el);
  attachSettingsGroupNavListeners(el);
  bindRowGestures(el, '.settings-item', (row) => {
    if (row.matches('.settings-item-removed, [data-removed="true"]')) return [];
    const edit = row.querySelector<HTMLButtonElement>('.settings-row-actions [class*="js-edit-"]');
    const remove = row.querySelector<HTMLButtonElement>('.settings-row-actions [class*="js-del-"]');
    if (!edit || edit.disabled || !remove || remove.disabled) return [];
    return [
      { label: t.common.edit, run: () => edit.click() },
      { label: t.common.delete, run: () => remove.click() },
    ];
  });
  if (!el.dataset.connectBound) {
    el.dataset.connectBound = '1';
    el.addEventListener('click', connectBeforeEdit, true);
  }
  if (!el.dataset.rowTapBound) {
    el.dataset.rowTapBound = '1';
    el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, a, input, select, label, textarea, summary')) return;
      const edit = target
        .closest('.settings-item')
        ?.querySelector<HTMLElement>('.settings-row-actions [class*="js-edit-"]');
      if (edit && !edit.offsetParent) edit.click();
    });
  }
  el.querySelectorAll('.form-msg, #backup-msg').forEach((message) => {
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
  });

  const historyCard = el.querySelector<HTMLElement>('#settings-card-config-history');
  historyCard?.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('#btn-view-history')) historyDialog(_historyItems);
  });
  loadHistoryCard();

  el.querySelectorAll('.card-collapsible').forEach((card) => {
    const key = (card as HTMLElement).dataset.cardKey;
    if (key && isCollapsed('card:' + key)) card.classList.add('collapsed');
  });

  attachInfoTips(el);
  for (const [key, card] of drafts) {
    el.querySelector(`[data-preserved-card="${key}"]`)?.replaceWith(card);
  }
  renderDraftBar();
  refreshSyncRecoveryControls();
  applyAttention();
  reinjectPendingMsg();
  applySyncBusyState();
}

/** Controls that save at once. Drafting and opening never ask for Google. */
const DATA_EDIT_CONTROLS = [
  '[id^="btn-save-"]',
  '#btn-delete-all',
  '#btn-force-resync',
  '#btn-fx-clear-cache',
  '#fx-integration-enabled',
].join(', ');

function connectText(id: string): { next: string; refused?: ConnectRefusal } {
  if (id === 'btn-force-resync') {
    const refused = { failed: t.shell.write.notSynced, needsOwner: t.shell.signin.syncNeedsOwner };
    return { next: t.settings.resyncingNext, refused };
  }
  if (id === 'btn-delete-all') {
    const { notDeleted: failed } = t.shell.write;
    const refused = { failed, needsOwner: t.shell.signin.deleteNeedsOwner };
    return { next: t.settings.deletingNext, refused };
  }
  return { next: t.settings.savingNext };
}

function connectBeforeEdit(event: Event): void {
  const control = (event.target as Element).closest<HTMLElement>(DATA_EDIT_CONTROLS);
  if (!control || !needsConnect()) return;
  // A checkbox has already flipped when its click arrives.
  const wanted = control instanceof HTMLInputElement ? control.checked : null;
  event.preventDefault();
  event.stopImmediatePropagation();
  const { next, refused } = connectText(control.id);
  void connectForEdit('settings-connect-msg', next, refused).then((connected) => {
    const target = document.getElementById(control.id);
    // Newer data may already hold the asked state; a click would undo it.
    if (target instanceof HTMLInputElement && target.checked === wanted) return;
    if (connected) target?.click();
  });
}

function attachSettingsGroupNavListeners(root: HTMLElement): void {
  const tablist = root.querySelector<HTMLElement>('.settings-tabs');
  if (!tablist) return;
  applySettingsView(ss._settingsView);
  tablist.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-settings-view]');
    if (btn) selectSettingsView(btn.dataset.settingsView as SettingsView);
  });
  const rail = globalThis.matchMedia?.('(width >= 1000px) and (min-height: 501px)');
  const orient = () =>
    tablist.setAttribute('aria-orientation', rail?.matches ? 'vertical' : 'horizontal');
  orient();
  rail?.addEventListener?.('change', orient);
  tablist.addEventListener('keydown', (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const cur = SETTINGS_VIEWS.indexOf(ss._settingsView);
    const n = SETTINGS_VIEWS.length;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (cur + 1) % n
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (cur - 1 + n) % n
          : event.key === 'Home'
            ? 0
            : n - 1;
    selectSettingsView(SETTINGS_VIEWS[next]);
    document.getElementById(`settings-tab-${SETTINGS_VIEWS[next]}`)?.focus();
  });
}

function selectSettingsView(view: SettingsView): void {
  setSettingsView(view);
  if (document.getElementById('settings')?.classList.contains('active')) {
    history.replaceState(null, '', navHash('settings', ss._settingsView));
  }
}

let _historyItems: ReturnType<typeof historyItems> = [];

function loadHistoryCard(): void {
  const card = document.getElementById('settings-card-config-history');
  if (!card) return;
  const body = card.querySelector<HTMLElement>('.card-body')!;
  void loadConfigHistory()
    .then((entries) => {
      if (!card.isConnected) return;
      _historyItems = historyItems(entries);
      body.innerHTML = historyBodyHtml(_historyItems);
      card.querySelector('.settings-card-summary')!.textContent = historySummary(_historyItems);
    })
    .catch((error: unknown) => {
      if (!card.isConnected) return;
      body.textContent = t.settings.historyLoadFailed(
        error instanceof Error ? error.message : String(error),
      );
      body.setAttribute('role', 'status');
    });
}

export function setSettingsView(view: SettingsView | null | undefined): void {
  ss._settingsView = view && SETTINGS_VIEWS.includes(view) ? view : 'portfolio';
  applySettingsView(ss._settingsView);
}

export function getSettingsView(): SettingsView {
  return ss._settingsView;
}

function applySettingsView(view: SettingsView): void {
  for (const t of SETTINGS_TABS) {
    const active = t.view === view;
    const tab = document.getElementById(`settings-tab-${t.view}`);
    if (tab) {
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('tabindex', active ? '0' : '-1');
    }
    const panel = document.getElementById(t.panel);
    if (panel) panel.hidden = !active;
  }
}

function refreshAccountsData(): void {
  const root = document.getElementById('settings-card-accounts');
  if (root && !root.classList.contains('settings-dirty'))
    rerenderAccountsTable(root, getAccounts());
}

function refreshHoldingsData(): void {
  const root = document.getElementById('settings-card-holdings');
  if (root && !root.classList.contains('settings-dirty'))
    rerenderHoldingsTable(root, getHoldings());
}

function refreshCostBasisData(): void {
  const el = document.getElementById('settings-costbasis-fields');
  if (el?.closest('.settings-dirty')) return;
  if (el) {
    el.innerHTML = costBasisFieldsHtml(getCostBasisMethod());
    attachInfoTips(el);
  }
  _formDirty.get('cost-basis')?.commit();
  setCardSummary('calc-assumptions', calcAssumptionsSummary());
}

function refreshGoalData(): void {
  const card = document.getElementById('settings-card-goal');
  if (card && !card.classList.contains('settings-dirty')) rerenderGoalsTable(card, getGoals());
}

export function refreshBackupData(): void {
  const el = document.getElementById('settings-backup-status');
  if (el) el.innerHTML = backupStatusHtml(getSettings());
  refreshAttention();
}

function refreshFxIntegrationsData(): void {
  const root = document.getElementById('settings-content');
  if (!root) return;
  void refreshFxIntegrationStatus(root);
}

export function refreshSettingsAfterChange(changed: ConfigChangeKind): void {
  if (!document.getElementById('settings-content')) return;
  applySyncBusyState();
  loadHistoryCard();
  const content = document.getElementById('settings-content')!;
  if (changed !== 'holdings') refreshImporterRows(content);
  if (changed === 'accounts') {
    refreshAccountsData();
    return;
  }
  if (changed === 'holdings') {
    refreshHoldingsData();
    return;
  }
  refreshCostBasisData();
  refreshGoalData();
  refreshBackupData();
  refreshFxIntegrationsData();
  const root = document.getElementById('settings-card-properties');
  const body = root?.querySelector<HTMLElement>('.card-body');
  if (root && body && !root.classList.contains('settings-dirty')) {
    body.innerHTML = propertiesSettingsBody();
    rerenderPropertiesTable(root, ss._properties);
    attachProperties(root);
    applySyncBusyState();
  }
}

function propertiesSummary(properties: Property[]): string {
  const count = keptItems(properties).length;
  return t.settings.properties.count(count);
}

function renderPropertyRow(property: Property, idx: number): string {
  const equity = propertyEquity(property);
  const share = property.share.toLocaleString('de-DE', { maximumFractionDigits: 4 });
  const mortgage =
    property.mortgage === 'known'
      ? t.settings.properties.mortgage(fmtEur(property.debt ?? 0))
      : property.mortgage === 'none'
        ? t.settings.properties.noMortgage
        : t.settings.properties.mortgageUnknown;
  return listRowHtml(
    {
      name: property.label,
      sub: t.settings.properties.sub(t.property.uses[property.use], share),
      cols: [
        t.property.uses[property.use],
        t.settings.properties.ownership(share, fmtEur(property.value)),
        mortgage,
      ],
      primary: equity === null ? '' : t.settings.properties.equity(fmtEur2(equity)),
      negative: equity !== null && equity < 0,
      fallback: mortgage,
    },
    property,
    idx,
    'property',
    'property',
    'settings-property-row',
  );
}

function propertyRows(properties: Property[]): string {
  return properties.length
    ? listHeaderHtml([
        t.settings.columns.name,
        t.settings.columns.type,
        t.settings.columns.ownership,
        t.settings.columns.mortgage,
        t.settings.columns.equity,
      ]) + properties.map(renderPropertyRow).join('')
    : '';
}

function propertiesSettingsBody(): string {
  ss._properties = [];
  try {
    const baseline = getSettings()[PROPERTIES_KEY];
    const properties = parseProperties(baseline);
    ss._properties = properties;
    ss._propertiesBaseline = baseline;
    return `<p class="note">${t.settings.properties.intro}</p>
      <div id="settings-properties-tbl" class="settings-items settings-list settings-grid">${propertyRows(properties)}</div>
      <p id="properties-empty" class="note" ${properties.length ? 'hidden' : ''}>${t.settings.properties.empty}</p>
      <div class="form-actions">
        <button type="button" class="btn btn-outline btn-sm" id="btn-add-property">${t.settings.properties.add}</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-save-properties" data-save-for="properties-msg" data-dirty="false" disabled>${t.settings.properties.save}</button>
        <span class="settings-draft-status" role="status"></span>
        <span id="properties-msg" class="form-msg" role="status" aria-live="polite"></span>
      </div>`;
  } catch (error) {
    return `<p class="dialog-error" role="alert">${esc(errorText(error))}</p>`;
  }
}

function renderPropertiesCard(): string {
  const body = propertiesSettingsBody();
  return `<div class="card card-collapsible" id="settings-card-properties" data-card-key="properties">
    ${settingsCardHeader('properties', t.settings.properties.title, propertiesSummary(ss._properties))}
    <div class="card-body">${body}</div>
  </div>`;
}

function rerenderPropertiesTable(root: HTMLElement, properties: Property[]): void {
  ss._properties = properties;
  const table = root.querySelector('#settings-properties-tbl');
  if (table) table.innerHTML = propertyRows(properties);
  const empty = root.querySelector<HTMLElement>('#properties-empty');
  if (empty) empty.hidden = properties.length > 0;
  const summary = root.querySelector('#settings-heading-properties .settings-card-summary');
  if (summary) summary.textContent = propertiesSummary(properties);
}

function attachProperties(root: HTMLElement): void {
  bindDraftActions(root.querySelector('#btn-save-properties'), () => {
    try {
      const baseline = getSettings()[PROPERTIES_KEY];
      const properties = parseProperties(baseline);
      clearDraftMarks(ss._properties);
      ss._propertiesBaseline = baseline;
      rerenderPropertiesTable(root, properties);
      setListDraftState('properties-msg', false);
    } catch (error) {
      toastResult('properties-msg', t.settings.properties.discardFailed(errorText(error)), 'error');
    }
  });
  const controller = createEditableListController<Property>({
    getItems: () => ss._properties,
    apply: (properties) => rerenderPropertiesTable(root, properties),
    msgId: 'properties-msg',
  });
  const edit = async (idx?: number) => {
    if (isCardBusy('properties')) return;
    const existing = idx === undefined ? undefined : controller.items()[idx];
    const baseline = ss._propertiesBaseline;
    try {
      const applied = await propertyDialog({
        existing,
        onRemove:
          idx === undefined
            ? undefined
            : () => {
                ss._propertiesBaseline = baseline;
                // Newer data may have moved the row, or removed it already.
                const at = controller.items().findIndex((item) => item.id === existing!.id);
                if (at >= 0) controller.toggleRemoval(at);
                root.querySelector<HTMLButtonElement>('#btn-add-property')?.focus();
              },
        // oxlint-disable-next-line require-await -- a throw must surface as a rejection
        onSave: async (property) => {
          // A sync during the dialog must not move the point the draft started from.
          ss._propertiesBaseline = baseline;
          if (idx === undefined) controller.previewAdd(property);
          else controller.previewUpdate(idx, property, existing);
        },
      });
      if (applied) root.querySelector<HTMLButtonElement>('#btn-add-property')?.focus();
    } catch (error) {
      toastResult('properties-msg', t.settings.properties.editFailed(errorText(error)), 'error');
    }
  };
  root.querySelector('#btn-add-property')?.addEventListener('click', () => void edit());
  root.querySelector('#settings-properties-tbl')?.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>(
      '.js-edit-property, .js-del-property',
    );
    if (!button || button.disabled || isCardBusy('properties')) return;
    const idx = Number(button.dataset.idx);
    if (!Number.isInteger(idx) || !controller.items()[idx]) return;
    if (button.matches('.js-edit-property')) void edit(idx);
    else controller.toggleRemoval(idx);
  });
  root.querySelector('#btn-save-properties')?.addEventListener('click', async () => {
    const button = root.querySelector<HTMLButtonElement>('#btn-save-properties')!;
    const all = controller.items();
    let properties = keptItems(all);
    try {
      const saved = await withCardGuard(
        'properties',
        button,
        async () => {
          const stored = () => parseProperties(getSettings()[PROPERTIES_KEY]);
          const opened =
            getSettings()[PROPERTIES_KEY] === ss._propertiesBaseline
              ? undefined
              : parseProperties(ss._propertiesBaseline);
          const { toRows, fromRows } = listRows<Property>(
            [opened ?? [], properties, stored()],
            'property',
            PROPERTIES_KEY,
            'id',
          );
          const list = await combineList(opened, properties, stored, toRows, fromRows);
          if (!list) return false;
          await setSettings({ [PROPERTIES_KEY]: serializeProperties(list) });
          properties = list;
          return true;
        },
        { busyText: t.settings.saving },
      );
      if (!saved) return;
      clearDraftMarks(all);
      ss._propertiesBaseline = getSettings()[PROPERTIES_KEY];
      rerenderPropertiesTable(root, properties);
      setListDraftState('properties-msg', false);
      toastResult('properties-msg', t.settings.properties.saved, 'success');
    } catch (error) {
      toastResult('properties-msg', t.settings.properties.saveFailed(errorText(error)), 'error');
    }
  });
}
