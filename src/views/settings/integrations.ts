import { connectForEdit, needsConnect } from '../../app/bridge';
import { t } from '../../i18n';
import { forceFullResync, hasSyncConflict, openSyncConflictResolver } from '../../app/bridge';
import {
  getAccounts,
  getSettings,
  setSettings,
  setSetting,
  saveSnapshotMapping,
} from '../../store/config';
import {
  getSnapshotMapping,
  updateSnapshotMapping,
  SNAPSHOT_MAPPINGS_KEY,
  type SnapshotMapping,
} from '../../import/snapshotMapping';
import { getSnapshotParser, snapshotParsers } from '../../import/snapshotParsers';
import { importerDialog } from '../../ui/importerDialog';
import { builtInProfiles } from '../../import/profiles';
import { listHeaderHtml, listRowHtml } from './listRow';
import { getFxTelemetry, getFxTelemetryMonthly, loadAllFxRates, restoreAllFxRates } from '../../db';
import { esc, showMsg } from '../../utils';
import type { FxTelemetry, FxTelemetryMonthly, Settings } from '../../types';
import { formatDateTime } from '../../dateFormat';
import { infoTip } from '../../ui/infoTip';
import { confirmDialog } from '../../ui/confirmDialog';
import { attachDiagnosticsListeners, renderDiagnostics } from './diagnostics';
import { settingsCardHeader, toastResult, errorText, withCardGuard } from './shared';

export function renderFxIntegrationsCard(settings: Settings): string {
  const enabled = settings.fx_integration_enabled !== '0';
  return `
    <div class="card card-collapsible" id="settings-card-integrations" data-card-key="integrations">
      ${settingsCardHeader('integrations', t.settings.integrations.title, t.settings.integrations.summary)}
      <div class="card-body">
        ${renderStatementImports(settings)}
        <div class="u-mt-7 card-section-head">FRANKFURTER</div>
        <label class="settings-row form-label">
          <span>${t.settings.integrations.fetchRates}${infoTip(t.settings.integrations.fetchRatesTip)}</span>
          <input type="checkbox" id="fx-integration-enabled" aria-label="${t.settings.integrations.fetchRates}" ${enabled ? 'checked' : ''}>
        </label>
        <span id="fx-int-msg" class="form-msg" role="status"></span>
        <div class="settings-items settings-items-compact" id="fx-status-items">
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${t.settings.integrations.cachedRates}</span><span id="fx-status-cache-entries" class="settings-item-value">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${t.settings.integrations.lastFetch}</span><span id="fx-status-last-fetch" class="settings-item-value">-</span></div></div>
        </div>
        <details class="settings-details">
          <summary>${t.settings.integrations.diagnostics}</summary>
          <div class="settings-items settings-items-compact" id="fx-diagnostics-items">
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${t.settings.integrations.lastError}</span><span id="fx-status-last-error" class="settings-item-value settings-item-value-error">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${t.settings.integrations.thisMonth}</span><span id="fx-status-month-summary" class="settings-item-value fx-stat-inline">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${t.settings.integrations.prefetch}</span><span id="fx-status-prefetch-summary" class="settings-item-value fx-stat-inline">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${t.settings.integrations.normalize}</span><span id="fx-status-normalize-summary" class="settings-item-value fx-stat-inline">-</span></div></div>
          </div>
          <div class="form-actions">
            <button class="btn btn-danger btn-sm" id="btn-fx-clear-cache">${t.settings.integrations.clearCache}</button>
          </div>
        </details>
      </div>
    </div>`;
}

function importerState(settings: Settings, type: string) {
  try {
    const mapping = getSnapshotMapping(settings[SNAPSHOT_MAPPINGS_KEY], type, getAccounts());
    return {
      mapping,
      issue: '',
      status: mapping ? t.settings.integrations.remembered : t.settings.integrations.notSetUp,
    };
  } catch (error) {
    return {
      mapping: undefined,
      issue: (error as Error).message,
      status: t.settings.integrations.unreadable,
    };
  }
}

function mappingSummary(mapping: SnapshotMapping): string {
  const label = (id = '') => getAccounts().find((a) => (a.id || a.key) === id)?.label ?? id;
  if (mapping.mode === 'balances')
    return Object.values(mapping.balanceAccounts).map(label).join(' · ');
  const securities = label(mapping.securitiesAccount);
  if (mapping.mode === 'split')
    return t.settings.integrations.split(securities, label(mapping.cashAccount));
  return mapping.mode === 'combined'
    ? t.settings.integrations.combined(securities)
    : t.settings.integrations.positionsOnly(securities);
}

function importerRows(settings: Settings): string {
  return (
    listHeaderHtml([t.settings.columns.importer, t.settings.columns.status, '', '', '']) +
    snapshotParsers
      .map((parser, idx) => {
        const { mapping, status, issue } = importerState(settings, parser.id);
        return listRowHtml(
          {
            name: parser.label,
            sub: mapping ? mappingSummary(mapping) : status,
            cols: [status, '', ''],
            warn: !!issue,
            editOnly: true,
          },
          parser,
          idx,
          'importer',
          'importer',
          'settings-importer-row',
        );
      })
      .join('')
  );
}

function csvFormatRows(): string {
  return (
    listHeaderHtml([t.settings.columns.format, t.settings.columns.imports, '', '', '']) +
    builtInProfiles
      .map((profile, idx) =>
        listRowHtml(
          {
            name: profile.label,
            sub: t.csv.profiles[profile.id] ?? profile.description,
            cols: [t.csv.profiles[profile.id] ?? profile.description ?? '', '', ''],
            readOnly: true,
          },
          profile,
          idx,
          'csv-format',
          'format',
          'settings-csv-row',
        ),
      )
      .join('')
  );
}

function renderStatementImports(settings: Settings): string {
  return `<section>
    <div class="card-section-head">${t.settings.integrations.transactionsHead}${infoTip(t.settings.integrations.transactionsTip)}</div>
    <div id="settings-csv-tbl" class="settings-items settings-list settings-grid">${csvFormatRows()}</div>
  </section>
  <section id="statement-mapping" class="u-mt-7">
    <div class="card-section-head">${t.settings.integrations.snapshotsHead}${infoTip(t.settings.integrations.snapshotsTip)}</div>
    <div id="settings-importers-tbl" class="settings-items settings-list settings-grid">${importerRows(settings)}</div>
  </section>`;
}

export function refreshImporterRows(root: ParentNode): void {
  const table = root.querySelector('#settings-importers-tbl');
  if (table) table.innerHTML = importerRows(getSettings());
}

async function guardedImporterWrite(
  button: HTMLButtonElement,
  write: () => Promise<void>,
): Promise<void> {
  const done = await withCardGuard('integrations', button, async () => {
    await write();
    return true;
  });
  if (!done) throw new Error(t.settings.busyRetry);
}

/** These save from a dialog, outside the cards that connect on Save. */
function connectImporter(): boolean | Promise<boolean> {
  return !needsConnect() || connectForEdit('importer-dialog-msg', t.settings.savingNext);
}

async function resetImporter(type: string, button: HTMLButtonElement): Promise<boolean> {
  const without = () =>
    updateSnapshotMapping(getSettings()[SNAPSHOT_MAPPINGS_KEY], type, null, getAccounts());
  const label = getSnapshotParser(type).label;
  let resetAll = false;
  try {
    without();
  } catch {
    resetAll = true;
  }
  const ok = await confirmDialog({
    title: resetAll
      ? t.settings.integrations.resetAllTitle
      : t.settings.integrations.resetTitle(label),
    body: resetAll
      ? t.settings.integrations.resetAllBody
      : t.settings.integrations.resetBody(label),
    confirmLabel: t.settings.integrations.resetConfirm,
    danger: true,
  });
  if (!ok || !(await connectImporter())) return false;
  await guardedImporterWrite(button, () =>
    setSettings({ [SNAPSHOT_MAPPINGS_KEY]: resetAll ? '' : without() }),
  );
  return true;
}

function editImporter(root: HTMLElement, idx: number): void {
  const parser = snapshotParsers[idx];
  if (!parser) return;
  const done = (message: string) => {
    refreshImporterRows(root);
    toastResult('statement-mapping-msg', message, 'success');
  };
  const { mapping, issue, status } = importerState(getSettings(), parser.id);
  void importerDialog({
    type: parser.id,
    label: parser.label,
    status,
    accounts: getAccounts,
    mapping,
    issue,
    onSave: async (next, button) => {
      if (!(await connectImporter())) throw new Error(t.shell.write.notConnected);
      await guardedImporterWrite(button, () => saveSnapshotMapping(parser.id, next));
      done(t.settings.integrations.mappingSaved);
    },
    onReset: async (button) => {
      const reset = await resetImporter(parser.id, button);
      if (reset) done(t.settings.integrations.mappingReset);
      return reset;
    },
  }).then(() => {
    root.querySelector<HTMLElement>(`.js-edit-importer[data-idx="${idx}"]`)?.focus();
  });
}

export async function refreshFxIntegrationStatus(root: HTMLElement): Promise<void> {
  const telemetry = await loadFxTelemetrySafe();
  const currentMonth = (() => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${now.getFullYear()}-${mm}`;
  })();
  const monthly = await loadFxTelemetryMonthlySafe(currentMonth);
  const rates = await loadAllFxRates();
  const cacheEntries = root.querySelector('#fx-status-cache-entries') as HTMLElement | null;
  const lastFetch = root.querySelector('#fx-status-last-fetch') as HTMLElement | null;
  const lastError = root.querySelector('#fx-status-last-error') as HTMLElement | null;
  const monthSummary = root.querySelector('#fx-status-month-summary') as HTMLElement | null;
  const prefetchSummary = root.querySelector('#fx-status-prefetch-summary') as HTMLElement | null;
  const normalizeSummary = root.querySelector('#fx-status-normalize-summary') as HTMLElement | null;

  const cachedTimes = rates
    .map((r) => r.fetchedAt)
    .filter(Boolean)
    .sort();
  const lastCacheAt = cachedTimes.length > 0 ? cachedTimes[cachedTimes.length - 1] : '';
  if (cacheEntries) {
    cacheEntries.textContent = lastCacheAt
      ? t.settings.integrations.entriesUpdated(rates.length, formatDateTime(new Date(lastCacheAt)))
      : t.settings.integrations.entries(rates.length);
  }
  if (lastFetch) {
    lastFetch.textContent = telemetry.lastFetchAt
      ? formatDateTime(new Date(telemetry.lastFetchAt))
      : '-';
  }
  if (lastError) {
    const hasError = !!(telemetry.lastErrorAt && telemetry.lastError);
    lastError.textContent = hasError
      ? `${formatDateTime(new Date(telemetry.lastErrorAt))}, ${telemetry.lastError}`
      : '-';
    lastError.classList.toggle('settings-item-value-error--active', hasError);
    const row = lastError.closest('.settings-item')!;
    if (hasError) root.querySelector('#fx-status-items')?.append(row);
    else root.querySelector('#fx-diagnostics-items')?.prepend(row);
  }
  if (monthSummary) {
    monthSummary.textContent = t.settings.integrations.monthStats(
      monthly.fetchCount,
      monthly.cacheHitCount,
      monthly.errorCount,
    );
  }
  if (prefetchSummary) {
    prefetchSummary.textContent = t.settings.integrations.okFailed(
      telemetry.prefetchSuccessCount,
      telemetry.prefetchFailureCount,
    );
  }
  if (normalizeSummary) {
    normalizeSummary.textContent = t.settings.integrations.okFailed(
      telemetry.normalizeSuccessCount,
      telemetry.normalizeFailureCount,
    );
  }
}

async function loadFxTelemetrySafe(): Promise<FxTelemetry> {
  try {
    return await getFxTelemetry();
  } catch (err) {
    if (String(err).includes('no such table: fx_telemetry')) {
      return {
        lastFetchAt: '',
        lastRequestUrl: '',
        lastErrorAt: '',
        lastError: '',
        fetchCount: 0,
        cacheHitCount: 0,
        prefetchAttemptCount: 0,
        prefetchSuccessCount: 0,
        prefetchFailureCount: 0,
        normalizeAttemptCount: 0,
        normalizeSuccessCount: 0,
        normalizeFailureCount: 0,
      };
    }
    throw err;
  }
}

async function loadFxTelemetryMonthlySafe(month: string): Promise<FxTelemetryMonthly> {
  try {
    return await getFxTelemetryMonthly(month);
  } catch {
    return { month, fetchCount: 0, cacheHitCount: 0, errorCount: 0 };
  }
}

export function attachFxIntegrationListeners(root: HTMLElement): void {
  root.querySelector('#settings-importers-tbl')?.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('.js-edit-importer');
    if (button && !button.disabled) editImporter(root, Number(button.dataset.idx));
  });
  const showStatus = () =>
    void refreshFxIntegrationStatus(root).catch((err) => {
      showMsg('fx-int-msg', t.settings.integrations.statusFailed((err as Error).message), false);
    });
  showStatus();

  const fxToggle = root.querySelector<HTMLInputElement>('#fx-integration-enabled');
  fxToggle?.addEventListener('change', async () => {
    const enabled = fxToggle.checked;
    try {
      const saved = await withCardGuard('integrations', fxToggle, async () => {
        await setSetting('fx_integration_enabled', enabled ? '1' : '0');
        return true;
      });
      if (!saved) throw new Error(t.settings.busyRetry);
    } catch (err) {
      fxToggle.checked = !enabled;
      toastResult('fx-int-msg', t.settings.integrations.preferenceFailed(errorText(err)), 'error');
      return;
    } finally {
      if (document.activeElement === document.body) fxToggle.focus({ preventScroll: true });
    }
    toastResult('fx-int-msg', t.settings.integrations.preferenceSaved, 'success');
    showStatus();
  });

  root.querySelector('#btn-fx-clear-cache')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-fx-clear-cache') as HTMLButtonElement;
    const ok = await confirmDialog({
      title: t.settings.integrations.clearTitle,
      body: t.settings.integrations.clearBody,
      confirmLabel: t.settings.integrations.clearConfirm,
      danger: true,
    });
    if (!ok) return;
    try {
      await withCardGuard('integrations', btn, () => restoreAllFxRates([]), {
        busyText: t.settings.integrations.clearing,
      });
      await refreshFxIntegrationStatus(root);
      toastResult('fx-int-msg', t.settings.integrations.cleared, 'success');
    } catch (err) {
      toastResult('fx-int-msg', t.settings.integrations.clearFailed(errorText(err)), 'error');
    }
  });
}

export function renderCacheCard(): string {
  const hasConflict = hasSyncConflict();
  return `
    <div class="card card-collapsible" id="settings-card-cache" data-card-key="cache">
      ${settingsCardHeader('cache', esc(t.settings.cache.title), hasConflict ? t.settings.cache.conflictSummary : t.settings.cache.summary)}
      <div class="card-body">
        <p class="note u-mb-4">${t.settings.cache.intro}</p>
        <p class="note js-sync-conflict-note" ${hasConflict ? '' : 'hidden'}>${t.settings.cache.paused}</p>
        <p class="note js-offline-note" hidden>${t.settings.offline}</p>
        <div class="form-actions">
          <button class="btn btn-primary btn-sm" id="btn-resolve-sync-conflict" ${hasConflict ? '' : 'hidden'}>${t.settings.cache.resolve}</button>
          <button class="btn btn-outline btn-sm" id="btn-force-resync" data-needs-online>${t.settings.cache.resync}</button>
          <span id="resync-msg" class="form-msg"></span>
        </div>
        ${renderDiagnostics()}
      </div>
    </div>`;
}

export function refreshSyncRecoveryControls(): void {
  const pending = hasSyncConflict();
  const button = document.getElementById('btn-resolve-sync-conflict');
  if (button) button.hidden = !pending;
  const note = document.querySelector<HTMLElement>('.js-sync-conflict-note');
  if (note) note.hidden = !pending;
}

export function attachCacheListeners(root: HTMLElement): void {
  attachDiagnosticsListeners(root);
  root.querySelector('#btn-resolve-sync-conflict')?.addEventListener('click', async () => {
    try {
      await openSyncConflictResolver();
    } catch (err) {
      toastResult('resync-msg', t.settings.cache.resolverFailed(errorText(err)), 'error');
    }
  });
  root.querySelector('#btn-force-resync')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-force-resync') as HTMLButtonElement;
    try {
      await withCardGuard('cache', btn, () => forceFullResync(), {
        busyText: t.settings.cache.resyncing,
      });
      toastResult('resync-msg', t.settings.cache.resynced, 'success');
    } catch (err) {
      toastResult('resync-msg', t.settings.cache.resyncFailed(errorText(err)), 'error');
    }
  });
}
