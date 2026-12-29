import { app, SYNC_CHANGED } from '../../app/state';
import { BACKUP_SCHEMA_VERSION } from '../../backup/exportImport';
import { BUILD_COMMIT, BUILD_DATE } from '../../buildInfo';
import { CACHE_VERSION } from '../../cache/db';
import { formatDateTime } from '../../dateFormat';
import { getLastSyncTimestamp } from '../../db/repositories/meta';
import { SCHEMA_VERSION } from '../../db/schema';
import { t } from '../../i18n';
import { hasPendingLocalChanges } from '../../sync/engine';
import { readSyncError } from '../../sync/lastError';
import { esc } from '../../utils';
import { toastResult } from './shared';

const unknownOnError = <T>(read: Promise<T>) => read.catch(() => undefined);

// Outlives a redraw of the settings view, which a sync can cause.
let open = false;
let latest = 0;
let shown = '';

// English in every language, as it is pasted into bug reports.
const BLOCK_TIME = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

async function readSync() {
  const [stored, pending] = await Promise.all([
    unknownOnError(getLastSyncTimestamp()),
    unknownOnError(hasPendingLocalChanges()),
  ]);
  return { syncedAt: app._lastSyncOkAt ?? stored, pending, error: readSyncError() };
}

type SyncState = Awaited<ReturnType<typeof readSync>>;

function asText({ syncedAt, pending, error }: SyncState): string {
  const waiting =
    pending === undefined ? 'pending unknown' : pending ? 'changes pending' : 'nothing pending';
  const installed =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  const failure = error
    ? `step ${error.step}${error.status ? `, HTTP ${error.status}` : ''}`
    : 'none';
  return [
    `Sync: ${app._syncStatus || 'unknown'} · ${navigator.onLine ? 'online' : 'offline'} · ${waiting}`,
    `Last sync: ${syncedAt ? BLOCK_TIME.format(new Date(syncedAt)) : 'none'}`,
    `Last error: ${failure}`,
    `App: ${BUILD_COMMIT} · ${BUILD_DATE} · ${installed ? 'installed' : 'browser'}`,
    `Versions: database ${SCHEMA_VERSION} · backup ${BACKUP_SCHEMA_VERSION} · cache ${CACHE_VERSION}`,
    navigator.userAgent,
  ].join('\n');
}

function rowHtml([label, value]: [string, string]): string {
  return `<div class="settings-item settings-item-compact"><div class="settings-item-header"><span class="settings-item-label">${label}</span><span class="settings-item-value">${esc(value)}</span></div></div>`;
}

/** Last sync and pending changes, plus whatever is wrong right now. */
function syncRows({ syncedAt, pending, error }: SyncState): string {
  const d = t.settings.diagnostics;
  const status = app._syncStatus;
  const failed = status === 'error' || status === 'conflict';
  const rows: [string, string][] = [];
  if (failed || status === 'offline') rows.push([d.status, status]);
  rows.push(
    [d.lastSync, syncedAt ? formatDateTime(new Date(syncedAt)) : d.none],
    [d.pending, pending === undefined ? d.unknown : pending ? d.yes : d.no],
  );
  if (!navigator.onLine) rows.push([d.online, d.no]);
  if (failed) rows.push([d.lastError, error ? d.failedStep(error.step, error.status) : d.none]);
  return `<div class="u-mt-7 settings-items settings-items-compact">${rows.map(rowHtml).join('')}</div>`;
}

/** Does nothing outside the settings view. */
async function refreshDiagnostics(): Promise<void> {
  if (!document.getElementById('diagnostics')) return;
  const run = ++latest;
  const state = await readSync();
  const sync = document.getElementById('diagnostics-sync');
  const body = document.getElementById('diagnostics-body');
  const copy = document.querySelector<HTMLButtonElement>('#btn-copy-diagnostics');
  if (run !== latest || !sync || !body || !copy) return;
  shown = asText(state);
  sync.innerHTML = syncRows(state);
  body.textContent = shown;
  copy.disabled = false;
}

// Once for the app's lifetime, so redraws add no listeners.
for (const event of ['online', 'offline']) {
  window.addEventListener(event, () => void refreshDiagnostics());
}
document.addEventListener(SYNC_CHANGED, () => void refreshDiagnostics());

export function renderDiagnostics(): string {
  const d = t.settings.diagnostics;
  return `<div id="diagnostics-sync"></div>
  <details class="settings-details" id="diagnostics" ${open ? 'open' : ''}>
    <summary>${d.title}</summary>
    <pre class="diagnostics-code" id="diagnostics-body"></pre>
    <div class="form-actions">
      <button type="button" class="btn btn-outline btn-sm" id="btn-copy-diagnostics" disabled>${d.copy}</button>
      <span id="diagnostics-msg" class="form-msg" role="status"></span>
    </div>
  </details>`;
}

export function attachDiagnosticsListeners(root: HTMLElement): void {
  const details = root.querySelector<HTMLDetailsElement>('#diagnostics');
  details?.addEventListener('toggle', () => {
    open = details.open;
    void refreshDiagnostics();
  });
  void refreshDiagnostics();
  // Copies the block as shown.
  root.querySelector('#btn-copy-diagnostics')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shown);
      toastResult('diagnostics-msg', t.settings.diagnostics.copied, 'success');
    } catch {
      toastResult('diagnostics-msg', t.settings.diagnostics.copyFailed, 'error');
    }
  });
}
