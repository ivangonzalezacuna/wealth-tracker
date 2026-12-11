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
} from '../../import/snapshotMapping';
import { getSnapshotParser, snapshotParsers } from '../../import/snapshotParsers';
import {
  snapshotMappingFields,
  wireSnapshotMappingFields,
  readSnapshotMappingFields,
} from '../../ui/snapshotMappingFields';
import { getFxTelemetry, getFxTelemetryMonthly, loadAllFxRates, restoreAllFxRates } from '../../db';
import { showMsg, esc } from '../../utils';
import type { FxTelemetry, FxTelemetryMonthly, Settings } from '../../types';
import { formatEnglishDateTime } from '../../dateFormat';
import { infoTip } from '../../ui/infoTip';
import { confirmDialog } from '../../ui/confirmDialog';
import {
  settingsCardHeader,
  trackFormDirty,
  toastResult,
  errorText,
  withCardGuard,
} from './shared';

// ── Integrations ──────────────────────────────────────────

export function renderFxIntegrationsCard(settings: Settings): string {
  const enabled = settings.fx_integration_enabled !== '0';
  return `
    <div class="card card-collapsible" id="settings-card-integrations" data-card-key="integrations">
      ${settingsCardHeader('integrations', 'Integrations', 'Statement imports and exchange rates')}
      <div class="card-body">
        ${renderStatementMapping(settings)}
        <div class="u-margin-top-1p25rem card-section-head">FRANKFURTER</div>
        <p class="note mb-3">On-demand FX rates for mixed-currency accounts.</p>
        <div class="settings-field">
          <label class="settings-field-label" for="fx-integration-enabled">
            Enable Frankfurter FX integration${infoTip('When disabled, FX lookups are skipped and the app keeps entered values unchanged. You can re-enable at any time.')}
          </label>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <input type="checkbox" id="fx-integration-enabled" ${enabled ? 'checked' : ''}>
            <button class="btn btn-primary btn-sm" id="btn-save-fx-integration">Save FX preference</button>
            <span id="fx-int-msg" class="form-msg"></span>
          </div>
        </div>
        <div class="u-margin-top-1rem card-section-head">STATUS</div>
        <div class="settings-items settings-items-compact" id="fx-status-items">
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">Status</span><span id="fx-status-enabled" class="settings-item-value">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">Cached rates</span><span id="fx-status-cache-entries" class="settings-item-value">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">Last successful fetch</span><span id="fx-status-last-fetch" class="settings-item-value">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">Last error</span><span id="fx-status-last-error" class="settings-item-value settings-item-value-error">-</span></div></div>
        </div>
        <details class="settings-details">
          <summary>FX diagnostics</summary>
          <div class="settings-items settings-items-compact">
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">This month</span><span id="fx-status-month-summary" class="settings-item-value fx-stat-inline">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">Prefetch</span><span id="fx-status-prefetch-summary" class="settings-item-value fx-stat-inline">-</span></div></div>
          <div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">Normalize</span><span id="fx-status-normalize-summary" class="settings-item-value fx-stat-inline">-</span></div></div>
        </div>
        </details>
        <div class="form-actions">
          <button class="btn btn-danger btn-sm" id="btn-fx-clear-cache">Clear FX cache</button>
        </div>
      </div>
    </div>`;
}

function renderStatementMappingDetails(settings: Settings, type: string): string {
  let mapping;
  let issue = '';
  try {
    mapping = getSnapshotMapping(settings[SNAPSHOT_MAPPINGS_KEY], type, getAccounts());
  } catch (error) {
    issue = (error as Error).message;
  }
  return `
    <p class="note">${esc(getSnapshotParser(type).label)} · ${mapping ? 'Mapping remembered' : 'Set up on first import or here'}. Preferences follow backups and sync; PDF contents and draft values do not.</p>
    ${issue ? `<p class="dialog-error" role="alert">${esc(issue)}</p>` : ''}
    ${snapshotMappingFields(getAccounts(), 'settings-statement', mapping, type)}
    <div class="form-actions">
      <button class="btn btn-primary btn-sm" id="btn-save-statement-mapping">Save mapping</button>
      <button class="btn btn-outline btn-sm" id="btn-reset-statement-mapping">Reset mapping</button>
      <span id="statement-mapping-msg" class="form-msg" role="status"></span>
    </div>
  `;
}

function renderStatementMapping(settings: Settings): string {
  const type = snapshotParsers[0].id;
  return `<section id="statement-mapping" data-document-type="${esc(type)}">
    <div class="card-section-head">STATEMENT IMPORTS</div>
    ${
      snapshotParsers.length > 1
        ? `<div class="dialog-field">
      <label class="dialog-label" for="statement-report-type">Report type</label>
      <select id="statement-report-type" class="form-input dialog-input">
        ${snapshotParsers.map((parser) => `<option value="${esc(parser.id)}">${esc(parser.label)}</option>`).join('')}
      </select>
    </div>`
        : ''
    }
    <div data-statement-details>${renderStatementMappingDetails(settings, type)}</div>
  </section>`;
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
  const enabled = (getSettings().fx_integration_enabled ?? '1') !== '0';
  const statusEnabled = root.querySelector('#fx-status-enabled') as HTMLElement | null;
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
  if (statusEnabled) statusEnabled.textContent = enabled ? 'Enabled' : 'Disabled';
  if (cacheEntries) {
    cacheEntries.textContent = `${rates.length} entr${rates.length === 1 ? 'y' : 'ies'}${lastCacheAt ? ` (last updated ${formatEnglishDateTime(new Date(lastCacheAt))})` : ''}`;
  }
  if (lastFetch) {
    lastFetch.textContent = telemetry.lastFetchAt
      ? formatEnglishDateTime(new Date(telemetry.lastFetchAt))
      : '-';
  }
  if (lastError) {
    const hasError = !!(telemetry.lastErrorAt && telemetry.lastError);
    lastError.textContent = hasError
      ? `${formatEnglishDateTime(new Date(telemetry.lastErrorAt))}, ${telemetry.lastError}`
      : '-';
    lastError.classList.toggle('settings-item-value-error--active', hasError);
  }
  if (monthSummary) {
    monthSummary.textContent = `${monthly.fetchCount} req / ${monthly.cacheHitCount} hits / ${monthly.errorCount} err`;
  }
  if (prefetchSummary) {
    prefetchSummary.textContent = `${telemetry.prefetchSuccessCount} ok / ${telemetry.prefetchFailureCount} failed`;
  }
  if (normalizeSummary) {
    normalizeSummary.textContent = `${telemetry.normalizeSuccessCount} ok / ${telemetry.normalizeFailureCount} failed`;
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

function mappingRemembered(type: string): boolean {
  try {
    return !!getSnapshotMapping(getSettings()[SNAPSHOT_MAPPINGS_KEY], type, getAccounts());
  } catch {
    return false;
  }
}

export function attachFxIntegrationListeners(root: HTMLElement): void {
  const mappingRoot = root.querySelector<HTMLElement>('#statement-mapping');
  if (mappingRoot) wireSnapshotMappingFields(mappingRoot);
  const mappingDirty = mappingRoot
    ? trackFormDirty(
        mappingRoot,
        'statement-mapping',
        '[data-statement-details]',
        undefined,
        // A suggested, never-saved mapping is worth saving as-is.
        () => !mappingRemembered(mappingRoot.dataset.documentType!),
      )
    : null;
  const fxDirty = trackFormDirty(
    root,
    'fx-integration',
    root.querySelector('#fx-integration-enabled')?.parentElement ?? null,
  );
  mappingRoot
    ?.querySelector<HTMLSelectElement>('#statement-report-type')
    ?.addEventListener('change', (event) => {
      const type = (event.currentTarget as HTMLSelectElement).value;
      mappingRoot.dataset.documentType = type;
      mappingRoot.querySelector<HTMLElement>('[data-statement-details]')!.innerHTML =
        renderStatementMappingDetails(getSettings(), type);
      wireSnapshotMappingFields(mappingRoot);
      mappingDirty?.commit();
    });
  mappingRoot?.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
      '#btn-save-statement-mapping',
    );
    if (!button) return;
    const type = mappingRoot.dataset.documentType!;
    try {
      const mapping = readSnapshotMappingFields(mappingRoot, getAccounts(), type);
      const saved = await withCardGuard('integrations', button, async () => {
        await saveSnapshotMapping(type, mapping);
        return true;
      });
      if (!saved) throw new Error('A sync or save is in progress. Try again in a moment.');
      if (mappingRoot.dataset.documentType !== type) return;
      mappingDirty?.commit();
      toastResult(
        'statement-mapping-msg',
        'Mapping saved. Future imports fill the draft automatically.',
        'success',
      );
    } catch (error) {
      if (mappingRoot.dataset.documentType === type)
        showMsg('statement-mapping-msg', (error as Error).message, false);
    }
  });
  mappingRoot?.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
      '#btn-reset-statement-mapping',
    );
    if (!button) return;
    const type = mappingRoot.dataset.documentType!;
    const label = getSnapshotParser(type).label;
    let resetAll = false;
    try {
      updateSnapshotMapping(getSettings()[SNAPSHOT_MAPPINGS_KEY], type, null, getAccounts());
    } catch {
      resetAll = true;
    }
    const ok = await confirmDialog({
      title: resetAll ? 'Reset unreadable import preferences?' : `Reset ${label} mapping?`,
      body: resetAll
        ? 'The preferences cannot be read. This explicitly removes ALL statement mappings, including other providers. Your snapshots and accounts are unchanged.'
        : `The next ${label} import will ask for a mapping again. Other providers and snapshots are unchanged.`,
      confirmLabel: 'Reset mapping',
      danger: true,
    });
    if (!ok) return;
    try {
      const reset = await withCardGuard('integrations', button, async () => {
        await setSettings({
          [SNAPSHOT_MAPPINGS_KEY]: resetAll
            ? ''
            : updateSnapshotMapping(
                getSettings()[SNAPSHOT_MAPPINGS_KEY],
                type,
                null,
                getAccounts(),
              ),
        });
        return true;
      });
      if (!reset) throw new Error('A sync or save is in progress. Try again in a moment.');
      if (mappingRoot.dataset.documentType !== type) return;
      mappingDirty?.commit();
      toastResult(
        'statement-mapping-msg',
        'Mapping reset. Set up your next import again.',
        'success',
      );
    } catch (error) {
      if (mappingRoot.dataset.documentType === type)
        showMsg('statement-mapping-msg', (error as Error).message, false);
    }
  });
  void refreshFxIntegrationStatus(root).catch((err) => {
    showMsg('fx-int-msg', 'Status load failed: ' + (err as Error).message, false);
  });

  root.querySelector('#btn-save-fx-integration')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-fx-integration') as HTMLButtonElement;
    const enabled = !!(root.querySelector('#fx-integration-enabled') as HTMLInputElement | null)
      ?.checked;
    try {
      await withCardGuard(
        'integrations',
        btn,
        () => setSetting('fx_integration_enabled', enabled ? '1' : '0'),
        {
          busyText: 'Saving...',
        },
      );
      await refreshFxIntegrationStatus(root);
      fxDirty.commit();
      toastResult('fx-int-msg', 'FX preference saved', 'success');
    } catch (err) {
      toastResult('fx-int-msg', 'Could not save FX preference: ' + errorText(err), 'error');
    }
  });

  root.querySelector('#btn-fx-clear-cache')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-fx-clear-cache') as HTMLButtonElement;
    const ok = await confirmDialog({
      title: 'Clear cached FX rates?',
      body: 'This removes cached rates. Future mixed-currency snapshots may need a new fetch.',
      confirmLabel: 'Clear cache',
      danger: true,
    });
    if (!ok) return;
    try {
      await withCardGuard('integrations', btn, () => restoreAllFxRates([]), {
        busyText: 'Clearing...',
      });
      await refreshFxIntegrationStatus(root);
      toastResult('fx-int-msg', 'FX cache cleared', 'success');
    } catch (err) {
      toastResult('fx-int-msg', 'Could not clear FX cache: ' + errorText(err), 'error');
    }
  });
}

// ── Cache / Force resync ──────────────────────────────────

export function renderCacheCard(): string {
  const hasConflict = hasSyncConflict();
  return `
    <div class="card card-collapsible" id="settings-card-cache" data-card-key="cache">
      ${settingsCardHeader('cache', 'Cache &amp; sync', hasConflict ? 'Sync conflict needs attention' : 'Sync recovery and local cache')}
      <div class="card-body">
        <p class="note mb-3">Data is stored locally in SQLite and synced to Google Drive. If sync pauses because both copies changed, resolve the conflict here and export a backup first if you want the safest path.</p>
        <p class="note js-sync-conflict-note" ${hasConflict ? '' : 'hidden'} style="margin-bottom:.75rem;color:var(--warn-fg)">Sync is paused because Drive changed elsewhere and this device also has local changes. Closing the dialog leaves sync paused; resolve it before saving more changes.</p>
        <div style="display:flex;gap:10px;margin-top:.5rem;align-items:center;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" id="btn-resolve-sync-conflict" ${hasConflict ? '' : 'hidden'}>Resolve sync conflict</button>
          <button class="btn btn-outline btn-sm" id="btn-force-resync">Force full resync</button>
          <span id="resync-msg" class="form-msg"></span>
        </div>
        <p class="note mt-3">Force full resync clears cached views and re-checks Drive. It is not the primary tool for resolving a sync conflict.</p>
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
  root.querySelector('#btn-resolve-sync-conflict')?.addEventListener('click', async () => {
    try {
      await openSyncConflictResolver();
    } catch (err) {
      toastResult('resync-msg', 'Could not open the conflict resolver: ' + errorText(err), 'error');
    }
  });
  root.querySelector('#btn-force-resync')?.addEventListener('click', async () => {
    if (!navigator.onLine) {
      toastResult('resync-msg', 'Unavailable offline. Connect to the internet first.', 'error');
      return;
    }
    const btn = root.querySelector('#btn-force-resync') as HTMLButtonElement;
    try {
      await withCardGuard('cache', btn, () => forceFullResync(), {
        busyText: 'Resyncing...',
      });
      toastResult('resync-msg', 'Full resync complete', 'success');
    } catch (err) {
      toastResult('resync-msg', 'Resync failed: ' + errorText(err), 'error');
    }
  });
}
