import { formatEnglishDay } from './dateFormat';
import './styles.css';
import { logEnvironment, injectEnvBanner } from './env';
import { checkStorageQuota } from './storage';
import { CONFIG } from './config';
import { appTemplate } from './template';
import { resetShowMore } from './views/pagination';
import {
  signIn as gisSignIn,
  signOut,
  isSignedIn,
  hasEverGranted,
  preloadGis,
  forgetToken,
  getRememberedAccount,
  rememberAccount,
} from './auth/google';
import { NeedsAuthError } from './auth/errors';
import { fetchAccountEmail } from './sync/drive';
import {
  loadSnapshots,
  loadTransactions,
  loadSettings,
  saveImportMeta,
  loadImportMeta,
  restoreAllData,
  logConfigChange,
  clearSyncMetadata,
  loadAllFxRates,
  restoreAllFxRates,
} from './db';
import {
  pullFromCloud,
  pushToCloud,
  scheduleUpload,
  cancelPendingUpload,
  SyncConflictError,
  getPendingSyncConflict,
  overwriteCloudWithLocal,
  hasPendingChanges,
  onPendingChange,
  loadPendingState,
  markLocalChange,
  getSyncStatus,
  getSyncError,
  hasPendingLocalChanges,
  onSyncStatus,
  isSyncing as isEngineSyncing,
} from './sync/engine';
import { createConflictRecovery } from './sync/conflictRecovery';
import {
  loadConfig,
  onConfigChange,
  getCostBasisMethod,
  getHoldings,
  getAccounts,
  getSettings,
  getAlertSettings,
  isConfigLoaded,
  hydrateConfigFromCache,
  setSetting,
} from './store/config';
import type { ConfigChangeKind } from './store/config';
import {
  buildBackup,
  backupFilename,
  validateBackup,
  summarizeBackup,
  migrateBackup,
} from './backup/exportImport';
import { parseProperties, PROPERTIES_KEY } from './model/properties';
import { validateFinancialData } from './db/accountData';
import { computePD } from './portfolio';
import { refreshCsvImportPreview } from './ui/csvImportPanel';
import { renderNW } from './views/networth';
import { renderAnalytics } from './views/analytics';
import { renderPortfolio, getMaxDrift } from './views/portfolio';
import { renderDCA } from './views/contributions';
import { renderDividends } from './views/dividends';
import {
  renderSettings,
  refreshSettingsAfterChange,
  applySyncBusyState,
  setSettingsView,
  getSettingsView,
  refreshSyncRecoveryControls,
} from './views/settings';
import { renderLog, applyLogView, setImportPanelOpen, isImportPanelOpen } from './views/log';
import { fmtMon, showMsg, reinjectPendingMsg, withButtonGuard } from './utils';
import { navHash, parseNavHash, LOG_VIEWS, type LogView, type SettingsView } from './nav';
import {
  isCacheValid,
  clearCache,
  getCachedConfig,
  setCachedConfig,
  getCachedSnapshots,
  setCachedSnapshots,
  getCachedTransactions,
  setCachedTransactions,
  getCachedAggregates,
  setCachedAggregates,
  getCachedImportMeta,
  setCachedImportMeta,
  getInputsHash,
  setInputsHash,
  computeInputsHash,
  holdingsSignature,
  setCollapseState,
} from './cache/db';
import { onThemeChange, setUserTheme, getUserThemePref } from './theme';
import { loadCharts, refreshChartsTheme } from './views/charts';
import { shouldAutoResync } from './sync/policy';
import { loadCollapseState, replaceCollapseState } from './ui/collapseState';
import { restoreCollapseFromSettings, backupCollapseToSettings } from './ui/collapseSync';
import { renderSignature } from './renderSignature';
import { confirmDialog } from './ui/confirmDialog';
import { showSigninOverlay, hideSigninOverlay } from './ui/signinOverlay';
import { initHeaderMenu, type HeaderMenu } from './ui/headerMenu';
import { initMobileNavigation, isMobileLayout, touchInput } from './ui/mobileNavigation';
import { initTabIndicators } from './ui/tabIndicator';
import { replaceRoute } from './ui/overlayHistory';
import { renderSyncChip, shortSyncError, syncChipView, type SyncStatus } from './ui/headerStatus';
import { attachScrollHint } from './ui/scrollHint';
import { refreshAttention, setAttentionSource } from './ui/attention';
import { notify } from './ui/toast';
import { withTimeout } from './sync/timeout';
import { isBusy, onBusyChange, setBusy } from './sync/lock';
import { registerSW } from 'virtual:pwa-register';
import type { Snapshot, Transaction, PortfolioData } from './types';
import { initCSVDrop } from './app/csvImport';
import { renderSetupBanner } from './app/setupBanner';
import {
  initSnapForm,
  editSnap,
  delSnap,
  delSnapsBulk,
  addManualTransaction,
  editManualTransaction,
  delManualTransaction,
  delTransactionsBulk,
} from './app/snapshotForm';
export { computePdOrThrow, persistTransactionsState } from './app/snapshotForm';

// ── App state ────────────────────────────────────────────
export const state: {
  snaps: Snapshot[];
  txs: Transaction[];
  pd: PortfolioData | null;
  importMeta: { last_import?: string };
  offline: boolean;
  cacheLoaded: boolean;
} = {
  snaps: [],
  txs: [],
  pd: null,
  importMeta: {},
  offline: !navigator.onLine,
  cacheLoaded: false,
};

// ── Render-on-show state ─────────────────────────────────
export let _activeSection = 'networth';
const _dirty = new Set<string>();
const ALL_SECTIONS = ['networth', 'portfolio', 'analytics', 'settings', 'log'] as const;

// ── Portfolio sub-view state ─────────────────────────────
let _portfolioSubview: 'holdings' | 'contributions' | 'dividends' = 'holdings';
let _logView: LogView = 'transactions';
let _analyticsRenderTimer: ReturnType<typeof setTimeout> | undefined;

/** Subview to encode in the URL hash for a top-level section. */
function sectionSubview(id: string): string | undefined {
  if (id === 'portfolio') return _portfolioSubview;
  if (id === 'log') return _logView;
  if (id === 'settings') return getSettingsView();
  return undefined;
}

// ── Unified sync/write lock (shared with settings.ts - see sync/lock.ts) ──
let _lastSyncAt = 0;
// Header state (declared before boot runs initHeader()).
let _syncStatus: SyncStatus = '';
let _syncStatusMsg = '';
let _lastSyncOkAt: number | null = null;
let _headerMenu: HeaderMenu | null = null;
let _navScrollHint: (() => void) | null = null;
const _conflictRecovery = createConflictRecovery({
  localIsEmpty: async () => {
    const [snapshots, transactions, settings] = await Promise.all([
      loadSnapshots(),
      loadTransactions(),
      loadSettings(),
    ]);
    return (
      !snapshots.length && !transactions.length && !parseProperties(settings[PROPERTIES_KEY]).length
    );
  },
  backup: exportBackup,
  refresh: () => refreshStateFromLocalDb({ clearCaches: true, requireCache: true }),
  setBusy: setSyncing,
  setStatus: setSyncStatus,
  onComplete: () => {
    _lastSyncAt = Date.now();
    settleSyncStatus();
    renderAll();
  },
  onError: (message) =>
    notify(`Sync recovery failed: ${shortSyncError(message)}`, {
      variant: 'error',
      source: 'sync',
    }),
});
const AUTO_RESYNC_MIN_INTERVAL_MS = 2 * 60_000; // 2 minutes
export function setSyncing(v: boolean): void {
  setBusy(v);
  // Reconcile Settings button states immediately (not just at next renderAll).
  applySyncBusyState();
  // Also disable write controls outside Settings (snapshot Save, CSV import, etc.).
  applyReadOnlyMode();
  // Reflect saves and auto-syncs on the header chip too.
  renderHeaderStatus();
}
export function isSyncBusy(): boolean {
  return isBusy() || isEngineSyncing();
}

// Set when the user dismisses the Google popup, so later saves in this page
// session stay local instead of reopening it every time.
let _autoConnectDeclined = false;

function allowSyncWrite(): boolean {
  if (!getPendingSyncConflict() && !_conflictRecovery.needsRefresh()) return true;
  notify(
    'Resolve the sync conflict or finish recovery first, then retry saving. Nothing was saved.',
    {
      variant: 'error',
      source: 'sync',
    },
  );
  void openSyncConflictResolver();
  return false;
}
window.__allowSyncWrite = allowSyncWrite;

/** True when this browser may edit: connected now, or set up before (local-first). */
export function canEdit(): boolean {
  return isSignedIn() || hasEverGranted();
}

/**
 * Gate for every write. Edits always land locally; when not connected, the
 * triggering click is reused to reconnect (popups need a gesture). If that
 * fails, the edit stays pending until the next sync.
 */
export async function ensureWriteAccess(msgId: string): Promise<boolean> {
  if (!canEdit()) {
    showMsg(msgId, 'Please sign in first.', false);
    return false;
  }
  if (!allowSyncWrite()) return false;
  if (!isSignedIn() && !_autoConnectDeclined && navigator.onLine && !isSyncBusy()) {
    await connectAndSync({ auto: true });
  }
  if (!allowSyncWrite()) return false;
  if (isSyncBusy()) {
    showMsg(msgId, 'A sync or save is in progress. Try again in a moment.', false);
    return false;
  }
  return true;
}

export async function runSynchronizedWrite(opts: {
  action: () => Promise<void>;
  button?: HTMLButtonElement;
  busyText?: string;
  keepDisabledOnSuccess?: boolean;
}): Promise<void> {
  const run = async () => {
    setSyncing(true);
    try {
      await opts.action();
    } finally {
      setSyncing(false);
    }
  };
  if (opts.button) {
    await withButtonGuard(opts.button, run, {
      busyText: opts.busyText,
      keepDisabledOnSuccess: opts.keepDisabledOnSuccess,
    });
    return;
  }
  await run();
}

function showSyncAwareSuccess(msgId: string, onlineMessage: string, offlineMessage: string): void {
  const offline = state.offline || !navigator.onLine;
  showMsg(
    msgId,
    offline
      ? offlineMessage
      : isSignedIn()
        ? onlineMessage
        : 'Saved on this device. Select the sync status at the top to sync to Drive.',
    true,
  );
}

export async function performWriteAction(opts: {
  msgId: string;
  action: () => Promise<void>;
  button?: HTMLButtonElement;
  busyText?: string;
  keepDisabledOnSuccess?: boolean;
  onlineMessage?: string;
  offlineMessage?: string;
  errorPrefix?: string;
}): Promise<boolean> {
  if (!(await ensureWriteAccess(opts.msgId))) return false;
  try {
    await runSynchronizedWrite({
      action: opts.action,
      button: opts.button,
      busyText: opts.busyText,
      keepDisabledOnSuccess: opts.keepDisabledOnSuccess,
    });
    if (opts.onlineMessage && opts.offlineMessage) {
      showSyncAwareSuccess(opts.msgId, opts.onlineMessage, opts.offlineMessage);
    }
    return true;
  } catch (err) {
    showMsg(opts.msgId, (opts.errorPrefix || 'Error: ') + (err as Error).message, false);
    return false;
  }
}

function refreshConflictAccess(): void {
  renderHeaderStatus();
  refreshSyncRecoveryControls();
}

/**
 * Handle a SyncConflictError uniformly: update the status pill, refresh
 * ARIA attributes and open the resolver. Returns true when the error was a
 * conflict (caller should stop further processing), false otherwise.
 */
export function handleSyncConflict(err: unknown): boolean {
  if (!(err instanceof SyncConflictError)) return false;
  setSyncStatus('conflict');
  refreshConflictAccess();
  // The caller still owns the write lock until its finally block runs.
  window.setTimeout(() => void openSyncConflictResolver(), 0);
  return true;
}

/** True when data is shown from cache and this browser was never set up to edit. */
export function isReadOnly(): boolean {
  return state.cacheLoaded && !canEdit();
}

/**
 * Lock write controls while read-only or busy. Read-only takes tooltip priority.
 * Only read-only changes the entry-card layout; brief syncs must not collapse it.
 */
function applyReadOnlyMode(): void {
  const readOnly = isReadOnly();
  const busy = isSyncBusy();
  const disabled = readOnly || busy;
  const hint = readOnly
    ? 'Sign in to enable editing'
    : busy
      ? 'Sync in progress - try again in a moment'
      : '';

  // Disable write-action buttons
  const writeIds = ['btn-add-snap'];
  for (const id of writeIds) {
    const el = document.getElementById(id) as HTMLButtonElement | null;
    if (!el) continue;
    el.disabled = disabled;
    el.title = hint;
  }
  // The CSV import preview owns its Confirm button (it also blocks on oversells / empty imports).
  refreshCsvImportPreview();

  // Disable CSV drop zone and file input
  const zone = document.getElementById('drop-zone');
  const csvInput = document.getElementById('csv-file-input') as HTMLInputElement | null;
  if (zone) {
    zone.classList.toggle('drop-zone-disabled', disabled);
    zone.title = hint;
    const label = zone.querySelector('#csv-import-label');
    const detail = zone.querySelector('#csv-import-hint');
    if (label)
      label.textContent = readOnly
        ? 'Sign in to import CSV'
        : busy
          ? 'Import unavailable during sync'
          : touchInput()
            ? 'Choose CSV file'
            : 'Drop CSV file here';
    if (detail)
      detail.textContent = readOnly
        ? 'Your cached ledger is still available'
        : busy
          ? 'Try again when sync finishes'
          : 'or click to browse';
  }
  if (csvInput) {
    csvInput.disabled = disabled;
  }

  // Editing prepares a draft; only Delete and the later guarded Save write data.
  document.querySelectorAll<HTMLButtonElement>('.js-del-snap').forEach((el) => {
    el.disabled = disabled;
    el.title = hint;
  });

  // Collapse monthly update card in read-only mode
  const balanceCard = document.getElementById('balance-card');
  if (balanceCard) {
    const actionRow = document.getElementById('btn-add-snap');
    let roMsg = balanceCard.querySelector('.ro-msg') as HTMLElement | null;

    if (readOnly) {
      if (actionRow) actionRow.style.display = 'none';
      if (!roMsg) {
        roMsg = document.createElement('p');
        roMsg.className = 'note ro-msg';
        roMsg.style.marginTop = '0.5rem';
        roMsg.textContent = '📦 Read-only mode. Sign in to log monthly updates.';
        balanceCard.querySelector('.card-title')?.insertAdjacentElement('afterend', roMsg);
      }
      roMsg.style.display = '';
    } else {
      if (actionRow) actionRow.style.display = '';
      if (roMsg) roMsg.style.display = 'none';
    }
  }
}

// ── Initial load overlay state ───────────────────────────
let _initialLoad = false;
export function isInitialLoad(): boolean {
  return _initialLoad;
}

// ── Boot ─────────────────────────────────────────────────
logEnvironment();
document.getElementById('app')!.innerHTML = appTemplate();
injectEnvBanner();
// Apply persisted theme preference before first render to avoid flash
setUserTheme(getUserThemePref());
initHeader();
const mobileNavigation = initMobileNavigation();
initTabIndicators();
void checkStorageQuota(); // fire-and-forget storage check
loadCollapseState(); // fire-and-forget: loads persisted UI collapse state from IDB
initNav();
initSnapForm();
initCSVDrop();
initAuth();
initOnlineListeners();
initThemeListener();
initPwaUpdate();

// ── Navigation ───────────────────────────────────────────
function initNav() {
  document.querySelectorAll<HTMLElement>('.nav button[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isMobileLayout() && btn.classList.contains('active')) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        mobileNavigation.reset();
        return;
      }
      showSection(btn.dataset.section!, btn);
      // Bring a half-hidden tab fully into view on narrow screens.
      if (!isMobileLayout()) btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
  const mainNav = document.querySelector<HTMLElement>('.nav[role="tablist"]');
  if (mainNav) _navScrollHint = attachScrollHint(mainNav);
  document.querySelectorAll<HTMLElement>('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.goto!;
      const navBtn = document.querySelector(`.nav button[data-section="${target}"]`);
      showSection(target, navBtn as HTMLElement | null);
    });
  });
  // Wire portfolio sub-nav (once)
  const subnav = document.getElementById('portfolio-subnav');
  subnav?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-subview]') as HTMLElement | null;
    if (btn) showPortfolioSubview(btn.dataset.subview!);
  });

  // Roving tabindex for WAI-ARIA Tabs Pattern on both tablists
  initRovingTabindex(document.querySelector('.nav[role="tablist"]'));
  initRovingTabindex(subnav);

  // Log tab: Transactions / Snapshots sub-views + collapsible CSV import
  const logSubnav = document.getElementById('log-subnav');
  logSubnav?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-logview]') as HTMLElement | null;
    if (btn) showLogView(btn.dataset.logview as LogView);
  });
  initRovingTabindex(logSubnav);
  document.getElementById('btn-toggle-import')?.addEventListener('click', () => {
    setImportPanelOpen(!isImportPanelOpen(), true);
  });

  // Hash-based initial routing
  window.addEventListener('hashchange', resolveInitialSection);
  resolveInitialSection();
}

/** WAI-ARIA Tabs Pattern: roving tabindex + arrow-key navigation. */
function initRovingTabindex(tablist: Element | null): void {
  if (!tablist) return;
  const tabs = () => [...tablist.querySelectorAll<HTMLElement>('[role="tab"]')];
  // Set initial tabindex: active tab = 0, rest = -1
  for (const t of tabs())
    t.setAttribute('tabindex', t.getAttribute('aria-selected') === 'true' ? '0' : '-1');
  tablist.addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent;
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(ev.key)) return;
    ev.preventDefault();
    const items = tabs();
    const cur = items.indexOf(document.activeElement as HTMLElement);
    if (cur < 0) return;
    let next: number;
    if (ev.key === 'ArrowRight') next = (cur + 1) % items.length;
    else if (ev.key === 'ArrowLeft') next = (cur - 1 + items.length) % items.length;
    else if (ev.key === 'Home') next = 0;
    else next = items.length - 1; // End
    for (const t of items) t.setAttribute('tabindex', '-1');
    items[next].setAttribute('tabindex', '0');
    items[next].focus({ preventScroll: isMobileLayout() });
    if (!isMobileLayout() || tablist !== document.querySelector('.nav'))
      items[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

function resolveInitialSection(): void {
  const { section: targetSection, subview } = parseNavHash(window.location.hash);
  const targetBtn = document.querySelector(
    `.nav button[data-section="${targetSection}"]`,
  ) as HTMLElement | null;
  if (targetSection === 'settings') setSettingsView(subview as SettingsView | null);
  showSection(targetSection, targetBtn);
  if (targetSection === 'portfolio') {
    showPortfolioSubview(subview || 'holdings');
  } else if (targetSection === 'log') {
    showLogView((subview as LogView | null) || 'transactions');
  }
}

export function showSection(id: string, btn: Element | null) {
  mobileNavigation.reset();
  const alreadyActive =
    _activeSection === id && document.getElementById(id)?.classList.contains('active');
  // Settings always repaints to reflect live config edits; others are no-ops when re-clicking.
  if (alreadyActive && id !== 'settings') {
    // Still worth a defensive re-sync of the hash in case it drifted (e.g. via
    // popstate or a stale deep link) - cheap, no DOM/render cost.
    replaceRoute(navHash(id, sectionSubview(id)));
    return;
  }
  if (resetShowMore() && _activeSection) _dirty.add(_activeSection);
  document.querySelectorAll('.section').forEach((s) => s.classList.remove('active'));
  document.querySelectorAll('.nav button').forEach((b) => {
    b.classList.remove('active');
    b.setAttribute('aria-selected', 'false');
    b.setAttribute('tabindex', '-1');
  });
  document.getElementById(id)?.classList.add('active');
  btn?.classList.add('active');
  btn?.setAttribute('aria-selected', 'true');
  btn?.setAttribute('tabindex', '0');
  _activeSection = id;
  if (_dirty.has(id)) {
    _dirty.delete(id);
    renderSection(id);
  } else if (id === 'settings') {
    renderSection('settings');
  } // settings reflects live config; always repaint
  if (id === 'portfolio') showPortfolioSubview(_portfolioSubview);
  if (id === 'log') applyLogView(_logView);
  replaceRoute(navHash(id, sectionSubview(id)));
  if (isMobileLayout() && !alreadyActive) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    mobileNavigation.reset();
  }
}

/** Switch the Log tab between the transaction ledger and the snapshot history. */
export function showLogView(view: LogView): void {
  _logView = (LOG_VIEWS as readonly string[]).includes(view) ? view : 'transactions';
  applyLogView(_logView);
  if (_activeSection === 'log') replaceRoute(navHash('log', _logView));
}

// ── PWA update detection ──────────────────────────────────
// Explicit prompt, not a silent auto-reload: this app already guards every
// write behind visible status and an in-flight lock (isSyncBusy), so a
// service worker silently swapping the running bundle mid-edit would be the
// same category of risk in a different layer. The user always sees the
// prompt and decides when to reload.
const PWA_UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // hourly

function initPwaUpdate(): void {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      showUpdateBanner(() => {
        if (isSyncBusy()) {
          showMsg(
            'pwa-update-msg',
            'A save is in progress. Try reloading again in a moment.',
            false,
          );
          return;
        }
        updateSW(true);
      });
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      setInterval(() => registration.update().catch(() => {}), PWA_UPDATE_CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    },
  });
}

function showUpdateBanner(onReload: () => void): void {
  if (document.getElementById('pwa-update-banner')) return; // already showing
  const bar = document.createElement('div');
  bar.id = 'pwa-update-banner';
  bar.className = 'pwa-update-banner';
  bar.innerHTML = `
    <span>A new version of Wealth Tracker is available.</span>
    <button id="pwa-update-reload" class="btn btn-sm btn-primary" type="button">Reload</button>
    <span id="pwa-update-msg" class="pwa-update-msg"></span>
  `;
  document.body.appendChild(bar);
  document.getElementById('pwa-update-reload')?.addEventListener('click', onReload);
}

// ── Online/offline listeners ─────────────────────────────
function initOnlineListeners() {
  window.addEventListener('online', async () => {
    state.offline = false;
    if (getPendingSyncConflict() || _conflictRecovery.needsRefresh()) {
      renderHeaderStatus();
      return;
    }
    if (!isSignedIn()) {
      // Reconnecting to Google needs a click; the chip offers it.
      setSyncStatus(state.cacheLoaded ? 'cached' : '');
      return;
    }
    setSyncStatus('checking');
    // Push local DB immediately before any pull/resync path, so reconnect
    // never downloads cloud state on top of local offline writes.
    let pushed = false;
    try {
      pushed = await pushToCloud();
    } catch (err) {
      if (handleSyncConflict(err)) return;
      throw err;
    }
    if (!pushed) {
      // Retry soon and avoid a pull until push succeeds, preventing overwrite.
      scheduleUpload();
      return;
    }
    // Trigger a guarded background resync if conditions are met.
    autoResyncIfNeeded();
  });
  window.addEventListener('offline', () => {
    state.offline = true;
    setSyncStatus('offline');
  });

  // Auto-resync when user returns to the tab (visibility or focus)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoResyncIfNeeded();
  });
  window.addEventListener('focus', () => autoResyncIfNeeded());
}

/** Canvas charts bake colours in at render
 *  time, unlike CSS, which re-themes instantly via its own media query. Without
 *  this, a chart-bearing view stays stuck in the old colour scheme until some
 *  unrelated action triggers the next re-render. */
function initThemeListener() {
  // Warm the code-split ECharts chunk while idle so the first chart paints without a load delay.
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
  idle(() => void loadCharts().catch(() => {}));
  onThemeChange(() => {
    refreshChartsTheme();
    renderAll();
  });
}

// ── Header: sync chip + theme/account menu ───────────────

function initHeader(): void {
  onBusyChange(() => {
    if (
      !isSyncBusy() &&
      !_conflictRecovery.needsRefresh() &&
      getSyncStatus() === 'done' &&
      ['syncing', 'checking', 'uploading', 'downloading'].includes(_syncStatus)
    ) {
      settleSyncStatus();
    }
    renderHeaderStatus();
    applySyncBusyState();
    applyReadOnlyMode();
  });
  onSyncStatus((status) => {
    if (status === 'done') {
      if (!isSyncBusy() && !_conflictRecovery.needsRefresh()) settleSyncStatus();
    } else if (status === 'error') {
      setSyncStatus('error', getSyncError());
    } else if (status === 'idle' && !isSyncBusy()) {
      setSyncStatus('');
    } else if (status !== 'idle') {
      setSyncStatus(status === 'syncing' ? 'checking' : status);
    }
    if (status === 'conflict' && !isSyncBusy() && !_conflictRecovery.isOpen()) {
      window.setTimeout(() => void openSyncConflictResolver(), 0);
    }
    applySyncBusyState();
    applyReadOnlyMode();
  });
  _headerMenu = initHeaderMenu({
    getTheme: getUserThemePref,
    onTheme: (pref) => setUserTheme(pref),
    onSignOut: () => void confirmSignOut(),
  });
  // Keep "Synced · x min ago" current, and notice when the ~1h token expires.
  window.setInterval(() => {
    if (_syncStatus === 'ok' || hasEverGranted()) renderHeaderStatus();
  }, 60_000);
  onPendingChange(() => renderHeaderStatus());
}

/** Signing out forgets the account; push first, and warn if changes still never reached Drive. */
async function confirmSignOut(): Promise<void> {
  if (hasPendingChanges() && isSignedIn() && navigator.onLine) {
    cancelPendingUpload();
    // A conflict or Drive error leaves the changes pending: the dialog below explains.
    await pushToCloud().catch(() => false);
  }
  if (hasPendingChanges()) {
    const ok = await confirmDialog({
      title: 'Sign out with unsynced changes?',
      body:
        'Some changes on this device are not in Google Drive yet. They stay on this device ' +
        'and sync the next time you sign in with the same account. Sync first to be safe.',
      confirmLabel: 'Sign out anyway',
      danger: true,
    });
    if (!ok) return;
  }
  signOut();
}

/** Status for a browser that was set up before but has no token right now. */
function disconnectedStatus(status: SyncStatus): SyncStatus {
  if (isSignedIn() || !hasEverGranted() || isSyncBusy()) return status;
  if (status === 'offline' || status === 'loading' || status === 'syncing') return status;
  return hasPendingChanges() ? 'pending' : 'local';
}

function renderHeaderStatus(): void {
  const el = document.getElementById('sync-status');
  if (!el) return;
  renderSyncChip(
    el,
    syncChipView({
      status:
        state.offline || !navigator.onLine
          ? 'offline'
          : getPendingSyncConflict() && !isSyncBusy() && _syncStatus !== 'error'
            ? 'conflict'
            : disconnectedStatus(_syncStatus),
      msg: _syncStatusMsg,
      busy: isSyncBusy(),
      lastOkAt: _lastSyncOkAt,
      now: Date.now(),
      pending: hasPendingChanges(),
      conflict: !!getPendingSyncConflict(),
      refreshRequired: _conflictRecovery.needsRefresh(),
    }),
  );
}
/** Trigger syncInBackground only when shouldAutoResync passes. */
function autoResyncIfNeeded(): void {
  if (getPendingSyncConflict() || _conflictRecovery.needsRefresh() || _conflictRecovery.isOpen())
    return;
  if (
    shouldAutoResync({
      signedIn: isSignedIn(),
      online: navigator.onLine,
      // Closing the Google popup focuses the page: don't race connectAndSync.
      syncing: isSyncBusy() || _connecting,
      lastSyncAt: _lastSyncAt,
      now: Date.now(),
      minIntervalMs: AUTO_RESYNC_MIN_INTERVAL_MS,
    })
  ) {
    syncInBackground();
  }
}

// ── Auth ─────────────────────────────────────────────────
function initAuth() {
  document.getElementById('btn-signin')?.addEventListener('click', () => void connectAndSync());
  document
    .getElementById('btn-signin-global')
    ?.addEventListener('click', () => void connectAndSync());
  document.getElementById('sync-status')?.addEventListener('click', () => {
    if (isSyncBusy()) return;
    if (getPendingSyncConflict() || _conflictRecovery.needsRefresh()) {
      void openSyncConflictResolver();
      return;
    }
    const action = document.getElementById('sync-status')?.dataset.action;
    if (action !== 'sync' || isSyncBusy()) return;
    if (isSignedIn()) void syncInBackground({ userInitiated: true });
    else void connectAndSync();
  });

  // Boot: render from cache instantly, never open Google UI (popups need a
  // click). A browser set up before stays editable on its local database.
  bootFromCache().then(async () => {
    if (isSignedIn()) {
      updateAuthUI(true);
      syncInBackground();
    } else if (hasEverGranted()) {
      preloadGis();
      await openLocalData();
      updateAuthUI(false);
    } else {
      updateAuthUI(false);
    }
  });
}

/** Load the local database without contacting Drive (not connected right now). */
async function openLocalData(): Promise<void> {
  try {
    await refreshStateFromLocalDb();
    registerConfigListener();
    await loadPendingState();
  } catch (err) {
    console.error('[boot] local database load failed:', err);
  }
  renderAll();
}

const SIGNIN_TIMEOUT_MS = 90_000;
const SIGNIN_CANCELLED = new Set(['popup_closed', 'popup_failed_to_open']);
let _connecting = false;

/**
 * Get a Google token from a click, check the account, then sync. With
 * `auto` (a save triggered it) a dismissed popup keeps later saves local for
 * the rest of the page session instead of reopening it.
 */
export async function connectAndSync(opts: { auto?: boolean } = {}): Promise<boolean> {
  if (_connecting) return false;
  _connecting = true;
  let cancelled = false;
  showSigninOverlay(() => {
    cancelled = true;
  });
  try {
    setAuthStatus('Signing in…', false, true);
    await withTimeout(gisSignIn(), SIGNIN_TIMEOUT_MS);
    hideSigninOverlay();
    setAuthStatus('');
    if (!(await verifyAccount())) {
      _autoConnectDeclined = true;
      updateAuthUI(false);
      return false;
    }
    _autoConnectDeclined = false;
    updateAuthUI(true);
    if (state.cacheLoaded) await syncInBackground({ userInitiated: !opts.auto });
    else await loadAllData();
    return true;
  } catch (err) {
    hideSigninOverlay();
    const msg = (err as Error).message;
    if (opts.auto || cancelled || SIGNIN_CANCELLED.has(msg)) _autoConnectDeclined = true;
    if (cancelled) {
      setAuthStatus('');
    } else if (msg === 'popup_closed') {
      setAuthStatus('Sign-in cancelled', true);
    } else if (msg === 'popup_failed_to_open') {
      setAuthStatus('The Google sign-in window was blocked. Please try again.', true);
    } else if (msg === 'signin_timeout') {
      setAuthStatus('Sign-in timed out, please try again', true);
    } else {
      setAuthStatus('Sign-in failed: ' + msg, true);
    }
    if (hasEverGranted() && !cancelled && msg !== 'popup_closed') {
      // The auth status line is hidden once data is shown; use a toast instead.
      notify(
        msg === 'popup_failed_to_open'
          ? 'The Google sign-in window was blocked. Select the sync status to try again.'
          : `Could not connect to Google: ${shortSyncError(msg)}`,
        { variant: 'error', source: 'sync' },
      );
    }
    renderHeaderStatus();
    return false;
  } finally {
    _connecting = false;
  }
}

/**
 * Warn when the token belongs to a different Google account than the one
 * this browser used before: each account has its own separate Drive data.
 */
async function verifyAccount(): Promise<boolean> {
  const email = await fetchAccountEmail();
  if (!email) return true;
  const known = getRememberedAccount();
  if (known && known.toLowerCase() !== email.toLowerCase()) {
    const ok = await confirmDialog({
      title: 'Different Google account',
      body:
        `This device was last synced with ${known}, but you signed in as ${email}. ` +
        `Each Google account keeps its own separate data in Drive. Continue with ${email}?`,
      confirmLabel: `Use ${email}`,
      danger: true,
    });
    if (!ok) {
      forgetToken();
      return false;
    }
  }
  rememberAccount(email);
  _headerMenu?.setAccount(email);
  return true;
}

function updateAuthUI(signedIn: boolean) {
  const prompt = document.getElementById('auth-prompt');
  const content = document.getElementById('log-content');
  const signinGlobal = document.getElementById('btn-signin-global');
  const setUp = signedIn || hasEverGranted();
  _headerMenu?.setSignedIn(setUp);
  _headerMenu?.setAccount(getRememberedAccount());

  if (setUp) {
    prompt?.style.setProperty('display', 'none');
    content?.style.setProperty('display', 'block');
    signinGlobal?.style.setProperty('display', 'none');
    // The sync chip and the menu's account section say it; no extra text needed.
    // When not connected, the chip offers to connect.
    setAuthStatus('');
  } else {
    if (state.cacheLoaded) {
      // Read-only mode: show data but block writes. The chip says "Read-only".
      prompt?.style.setProperty('display', 'none');
      content?.style.setProperty('display', 'block');
      signinGlobal?.style.setProperty('display', 'inline-block');
      setAuthStatus('');
    } else {
      prompt?.style.setProperty('display', 'block');
      content?.style.setProperty('display', 'none');
      signinGlobal?.style.setProperty('display', 'inline-block');
      setAuthStatus('Not signed in');
    }
  }
  applyReadOnlyMode();
  renderSetupBanner();
  renderHeaderStatus();
}

function setAuthStatus(msg: string, isErr = false, isBusy = false) {
  const el = document.getElementById('auth-status');
  if (!el) return;
  el.textContent = msg;
  el.hidden = !msg;
  el.classList.toggle('auth-status-busy', isBusy);
  el.style.color = isErr ? 'var(--neg)' : 'var(--ink-2)';
}

// ── Cache-first boot ─────────────────────────────────────
/**
 * Attempt to render from IndexedDB cache immediately.
 * This allows offline-first UX and instant second-boot.
 */
async function bootFromCache() {
  try {
    const valid = await isCacheValid();
    if (!valid) return;

    const [cachedConfig, cachedSnaps, cachedTxs, cachedMeta, cachedPd] = await Promise.all([
      getCachedConfig(),
      getCachedSnapshots(),
      getCachedTransactions(),
      getCachedImportMeta(),
      getCachedAggregates(),
    ]);

    if (!cachedConfig || !cachedSnaps || !cachedTxs) return;
    validateFinancialData({
      accounts: cachedConfig.accounts,
      settings: cachedConfig.settings,
      snapshots: cachedSnaps,
    });

    // Hydrate the config store first - getACCTSList()/getAccounts()/
    // primaryInvestmentValue() depend on this before renderAll() runs.
    if (cachedConfig) {
      hydrateConfigFromCache(cachedConfig);
    }

    if (cachedSnaps || cachedTxs) {
      state.snaps = cachedSnaps || [];
      state.txs = cachedTxs || [];
      state.importMeta = cachedMeta || {};
      state.pd = cachedPd || null;
      state.cacheLoaded = true;
      renderAll();
      setSyncStatus('cached');
    }
  } catch (error) {
    console.warn(
      '[boot] Ignoring an incomplete or inconsistent cache; reloading the local database.',
      error,
    );
  }
}

// ── Background sync ──────────────────────────────────────
/**
 * Sync data from local SQLite DB, with Drive AppData pull if cloud is newer.
 */
async function syncInBackground({ userInitiated = false } = {}) {
  if (isSyncBusy()) return; // re-entrancy guard
  if (getPendingSyncConflict() || _conflictRecovery.needsRefresh()) {
    if (userInitiated) await openSyncConflictResolver();
    return;
  }
  if (state.offline) {
    if (!state.cacheLoaded) await openLocalData();
    setSyncStatus('offline');
    return;
  }
  setSyncing(true);
  setSyncStatus('syncing');
  // A downloaded Drive copy (or restored UI prefs) always repaints; otherwise only changed data does.
  let forceRender = false;
  try {
    // Pull from Drive if cloud is newer (replaces local DB if so)
    forceRender = await pullFromCloud();
    if (await hasPendingLocalChanges()) {
      cancelPendingUpload();
      if (!(await pushToCloud())) throw new Error(getSyncError() || 'Sync did not complete.');
    }
    setSyncStatus('refreshing');

    // Load from local SQLite
    await loadConfig();
    // Restore UI prefs if IDB was empty (new device)
    if (restoreCollapseFromSettings()) forceRender = true;
    const [snaps, txs, meta] = await Promise.all([
      loadSnapshots(),
      loadTransactions(),
      loadImportMeta(),
    ]);

    // Update state
    state.snaps = snaps;
    state.txs = txs;
    state.importMeta = meta;

    // Compute aggregates (with caching)
    state.pd = await computeAggregatesWithCache(txs);

    registerConfigListener();

    // Persist to IDB cache for next boot
    const [configCached, snapsCached, txsCached] = await Promise.all([
      setCachedConfig({
        accounts: getAccounts(),
        holdings: getHoldings(),
        settings: getSettings(),
      }),
      setCachedSnapshots(snaps),
      setCachedTransactions(txs),
      setCachedImportMeta(meta),
    ]);
    if (!configCached || !snapsCached || !txsCached) showCacheWriteWarning();

    await backupCollapseToSettings();
    settleSyncStatus();
  } catch (err) {
    if (err instanceof NeedsAuthError) {
      // The token expired in the meantime: back to "not connected".
      updateAuthUI(false);
      setSyncStatus('');
    } else if (!handleSyncConflict(err)) {
      setSyncStatus('error', (err as Error).message);
      // A tooltip is invisible on touch: tell the person who asked for the sync why it failed.
      if (userInitiated) {
        notify(`Sync failed: ${shortSyncError((err as Error).message)}`, {
          variant: 'error',
          source: 'sync',
        });
      }
    }
    // If we had cached data, keep showing it
    if (!state.cacheLoaded) {
      // No cache either - show error
    }
  } finally {
    setSyncing(false);
    _lastSyncAt = Date.now();
    renderAllIfChanged(forceRender);
  }
}

// ── Cached aggregates with invalidation ──────────────────
/**
 * Compute aggregates only when inputs change.
 * Uses an inputsHash to detect whether recomputation is needed.
 */
async function computeAggregatesWithCache(txs: Transaction[]): Promise<PortfolioData | null> {
  if (!txs.length) return null;

  const method = getCostBasisMethod();
  const holdings = getHoldings();
  const currentHash = computeInputsHash(
    txs.length,
    txs[txs.length - 1]?.date || '',
    method,
    holdingsSignature(holdings),
  );

  // Check if cached aggregates are still valid
  const storedHash = await getInputsHash();
  if (storedHash === currentHash) {
    const cached = await getCachedAggregates();
    if (cached) return cached;
  }

  // Recompute
  const pd = computePD(txs, { method });

  // Cache the result
  await Promise.all([setCachedAggregates(pd), setInputsHash(currentHash)]);

  return pd;
}

// ── Data loading (full, used for first sign-in or force resync) ──
async function loadAllData() {
  _initialLoad = !state.cacheLoaded;
  setSyncStatus('loading');
  setSyncing(true);
  try {
    // Pull from Drive if cloud is newer
    await pullFromCloud();
    if (await hasPendingLocalChanges()) {
      cancelPendingUpload();
      if (!(await pushToCloud())) throw new Error(getSyncError() || 'Sync did not complete.');
    }

    setSyncStatus('refreshing');
    await refreshStateFromLocalDb();
    registerConfigListener();
    await backupCollapseToSettings();
    settleSyncStatus();
  } catch (err) {
    if (err instanceof NeedsAuthError) {
      updateAuthUI(false);
      setSyncStatus('');
    } else if (!handleSyncConflict(err)) {
      setSyncStatus('error', (err as Error).message);
    }
  } finally {
    _initialLoad = false;
    setSyncing(false);
    _lastSyncAt = Date.now();
    renderAll();
  }
}

/** Keep derived data and the IndexedDB cache current after every config write. */
function registerConfigListener(): void {
  onConfigChange(async (changed) => {
    if (changed === 'accounts') {
      await refreshStateFromLocalDb({ requireCache: true });
      renderAll(changed);
      return;
    }
    if (state.txs.length) {
      state.pd = await computeAggregatesWithCache(state.txs);
    }
    // Keep IndexedDB cache authoritative after every config write,
    // so bootFromCache() never re-hydrates stale data on next refresh.
    const cached = await setCachedConfig({
      accounts: getAccounts(),
      holdings: getHoldings(),
      settings: getSettings(),
    });
    if (!cached) showCacheWriteWarning();
    renderAll(changed);
  });
}

// ── Force full resync ────────────────────────────────────
/**
 * Clear the cache and do a clean full reload from local DB + Drive.
 * Exposed for the Settings UI "Force full resync" button.
 */
export async function forceFullResync() {
  if (!allowSyncWrite()) return;
  // Needs Drive: connect first (this runs from a button click) so a missing
  // token can't leave the app with its cache cleared and nothing loaded.
  if (!isSignedIn()) {
    if (!(await connectAndSync())) return;
  }
  await clearCache();
  state.snaps = [];
  state.txs = [];
  state.pd = null;
  state.importMeta = {};
  state.cacheLoaded = false;
  await loadAllData();
}
// Make it available on window for the settings button
window.__forceFullResync = forceFullResync;

// ── Backup export ─────────────────────────────────────────
export async function exportBackup(): Promise<void> {
  const fxRates = await loadAllFxRates();
  const backup = buildBackup({
    accounts: getAccounts(),
    holdings: getHoldings(),
    settings: getSettings(),
    snapshots: state.snaps,
    transactions: state.txs,
    importMeta: state.importMeta,
    fxRates,
  });
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFilename();
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  await setSetting('last_backup_at', new Date().toISOString());
}
window.__exportBackup = exportBackup;

async function refreshStateFromLocalDb(
  opts: { clearCaches?: boolean; requireCache?: boolean } = {},
): Promise<void> {
  if (opts.clearCaches) await clearCache();

  await loadConfig();
  restoreCollapseFromSettings();
  const [snaps, txs, meta] = await Promise.all([
    loadSnapshots(),
    loadTransactions(),
    loadImportMeta(),
  ]);
  state.snaps = snaps;
  state.txs = txs;
  state.importMeta = meta;
  state.pd = txs.length ? computePD(txs, { method: getCostBasisMethod() }) : null;
  state.cacheLoaded = true;

  const cached = await Promise.all([
    setCachedConfig({
      accounts: getAccounts(),
      holdings: getHoldings(),
      settings: getSettings(),
    }),
    setCachedSnapshots(snaps),
    setCachedTransactions(txs),
    setCachedImportMeta(meta),
    state.pd ? setCachedAggregates(state.pd) : Promise.resolve(true),
    state.pd
      ? setInputsHash(
          computeInputsHash(
            txs.length,
            txs[txs.length - 1]?.date || '',
            getCostBasisMethod(),
            holdingsSignature(getHoldings()),
          ),
        )
      : Promise.resolve(true),
  ]);
  if (cached.some((saved) => saved === false)) {
    showCacheWriteWarning();
    if (opts.requireCache)
      throw new Error('Local cache could not be saved. Retry updating local data.');
  }
}

function openSyncConflictResolver(): Promise<void> {
  return _conflictRecovery.open();
}
window.__openSyncConflictResolver = openSyncConflictResolver;
window.__hasSyncConflict = () => !!getPendingSyncConflict();

// ── Backup restore ────────────────────────────────────────
export async function restoreFromBackup(file: File): Promise<'cancelled' | 'done'> {
  if (!isSignedIn())
    throw new Error('Connect to Google first: select the sync status at the top of the page.');
  if (!allowSyncWrite()) return 'cancelled';
  // Note: no isSyncBusy() check here - the caller (withCardGuard) already
  // holds the busy lock, so checking it would always self-deadlock.

  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const parsed = validateBackup(raw);
  if (!parsed) throw new Error('That file is not a recognized Wealth Tracker backup.');
  const backup = migrateBackup(parsed);

  const ok = await confirmDialog({
    title: 'Restore from backup?',
    body: summarizeBackup(backup),
    confirmLabel: 'Restore',
    danger: true,
  });
  if (!ok) return 'cancelled';
  if (!allowSyncWrite()) return 'cancelled';

  setSyncing(true);
  // Cancel any in-flight pre-restore upload so stale data is never pushed.
  cancelPendingUpload();
  try {
    const { accounts, holdings, settings, snapshots, transactions, importMeta, fxRates } =
      backup.data;

    // Replace core financial data atomically; auxiliary metadata is restored below.
    await restoreAllData({ accounts, holdings, settings, snapshots, transactions });

    // Restore FX rate cache (non-critical; failures are tolerated).
    // Only call when there are rates to restore, restoreAllFxRates always
    // runs DELETE FROM fx_rates first, so passing [] would wipe the cache.
    if (fxRates && fxRates.length > 0) {
      await restoreAllFxRates(fxRates);
    }

    // Reload in-memory config store from the freshly written SQLite tables.
    await loadConfig();
    await logConfigChange('Restore', 'restored from backup');

    // Reapply collapse/expand UI state from the backup
    const rawCollapse = settings['ui_collapse_state'];
    if (rawCollapse) {
      try {
        const parsedCollapse = JSON.parse(rawCollapse);
        if (parsedCollapse && typeof parsedCollapse === 'object') {
          replaceCollapseState(parsedCollapse);
          await setCollapseState(parsedCollapse);
        }
      } catch {
        /* malformed; leave current collapse state as-is */
      }
    }

    if (importMeta.last_import) await saveImportMeta(importMeta.last_import);
    // The restored data replaces Drive by design, so overwrite it explicitly.
    await clearSyncMetadata();
    markLocalChange();
    if (!(await overwriteCloudWithLocal())) scheduleUpload();

    state.snaps = snapshots;
    state.txs = transactions;
    state.importMeta = importMeta;
    state.pd = transactions.length
      ? computePD(transactions, { method: getCostBasisMethod() })
      : null;

    await Promise.all([
      setCachedConfig({
        accounts: getAccounts(),
        holdings: getHoldings(),
        settings: getSettings(),
      }),
      setCachedSnapshots(snapshots),
      setCachedTransactions(transactions),
      setCachedImportMeta(importMeta),
      state.pd ? setCachedAggregates(state.pd) : Promise.resolve(),
      state.pd
        ? setInputsHash(
            computeInputsHash(
              transactions.length,
              transactions[transactions.length - 1]?.date || '',
              getCostBasisMethod(),
              holdingsSignature(getHoldings()),
            ),
          )
        : Promise.resolve(),
    ]);
    await setSetting('last_backup_at', new Date().toISOString());
    renderAll();
    return 'done';
  } finally {
    setSyncing(false);
    _lastSyncAt = Date.now();
  }
}
window.__restoreFromBackup = restoreFromBackup;

function setSyncStatus(status: SyncStatus, msg = '') {
  // "ok" with a message (e.g. "Back online") is a state change, not a completed sync.
  if (status === 'ok' && !msg) _lastSyncOkAt = Date.now();
  _syncStatus = status;
  _syncStatusMsg = msg;
  refreshConflictAccess();
}

function settleSyncStatus(): void {
  const status = getSyncStatus();
  if (getPendingSyncConflict()) {
    setSyncStatus(status === 'error' ? 'error' : 'conflict', getSyncError());
  } else if (status === 'pending') {
    setSyncStatus('pending');
  } else if (status === 'error') {
    setSyncStatus('error', getSyncError());
  } else {
    setSyncStatus('ok');
  }
}
// ── Update subtitle ───────────────────────────────────────
function updateSub() {
  const parts = [];
  if (state.importMeta?.last_import && state.txs.length) {
    parts.push(`Transactions imported ${formatEnglishDay(state.importMeta.last_import)}`);
  }
  if (state.snaps.length > 0) {
    parts.push(
      `${state.snaps.length} snapshot${state.snaps.length > 1 ? 's' : ''} · latest ${fmtMon(state.snaps[state.snaps.length - 1].date)}`,
    );
  }
  const el = document.getElementById('app-sub');
  if (el) el.textContent = parts.length > 0 ? parts.join(' · ') : CONFIG.app.subtitle;
}

// ── Portfolio sub-view helpers ─────────────────────────────
function showPortfolioSubview(sub: string, force = false): void {
  const alreadyActive =
    !force &&
    _portfolioSubview === sub &&
    document.getElementById(`subview-${sub}`)?.style.display === 'block';
  if (alreadyActive) {
    replaceRoute(navHash('portfolio', sub));
    return;
  }
  _portfolioSubview = sub as typeof _portfolioSubview;
  ['holdings', 'contributions', 'dividends'].forEach((s) => {
    const el = document.getElementById(`subview-${s}`);
    if (el) el.style.display = s === sub ? 'block' : 'none';
  });
  document.querySelectorAll('#portfolio-subnav [data-subview]').forEach((b) => {
    const isActive = (b as HTMLElement).dataset.subview === sub;
    b.classList.toggle('active', isActive);
    b.setAttribute('aria-selected', String(isActive));
    b.setAttribute('tabindex', isActive ? '0' : '-1');
  });
  renderPortfolioSubview(sub);
  replaceRoute(navHash('portfolio', sub));
}

function renderPortfolioSubview(sub: string): void {
  if (sub === 'holdings') renderPortfolio(state.pd, state.snaps);
  else if (sub === 'contributions') renderDCA(state.pd);
  else if (sub === 'dividends') renderDividends(state.pd, state.txs);
}

// ── Section dispatcher ────────────────────────────────────
function renderSection(id: string, changed?: ConfigChangeKind): void {
  if (isInitialLoad()) {
    const section = document.getElementById(id);
    if (section && !section.querySelector('.section-loading')) {
      const overlay = document.createElement('div');
      overlay.className = 'section-loading';
      overlay.innerHTML = '<span class="spinner"></span> Loading\u2026';
      overlay.style.cssText =
        'display:flex;align-items:center;gap:0.5rem;padding:2rem 1rem;font-size:13px;color:var(--ink-2)';
      section.prepend(overlay);
    }
    return;
  }
  // Remove any leftover overlay
  document.getElementById(id)?.querySelector('.section-loading')?.remove();
  try {
    switch (id) {
      case 'networth':
        renderNW(state.snaps);
        break;
      case 'portfolio':
        renderPortfolioSubview(_portfolioSubview);
        break;
      case 'settings':
        if (changed) {
          refreshSettingsAfterChange(changed);
        } else {
          renderSettings({ preserveDrafts: true });
        }
        break;
      case 'analytics': {
        clearTimeout(_analyticsRenderTimer);
        const anContent = document.getElementById('an-content');
        if (anContent && state.snaps.length > 0) {
          if (!anContent.dataset.rendered && !anContent.querySelector('.an-computing')) {
            const placeholder = document.createElement('div');
            placeholder.className = 'an-computing';
            placeholder.innerHTML = '<span class="spinner"></span> Computing\u2026';
            placeholder.style.cssText =
              'display:flex;align-items:center;gap:0.5rem;padding:2rem 1rem;font-size:13px;color:var(--ink-2)';
            anContent.prepend(placeholder);
          }
          _analyticsRenderTimer = setTimeout(() => {
            _analyticsRenderTimer = undefined;
            if (_activeSection !== 'analytics') {
              _dirty.add('analytics');
              return;
            }
            anContent.querySelector('.an-computing')?.remove();
            renderAnalytics(state.pd, state.snaps, state.txs);
          }, 0);
        } else {
          renderAnalytics(state.pd, state.snaps, state.txs);
        }
        break;
      }
      case 'log':
        renderLog({
          txs: state.txs,
          snaps: state.snaps,
          importMeta: state.importMeta,
          onEditSnap: editSnap,
          onDelSnap: delSnap,
          onBulkDelSnaps: delSnapsBulk,
          onAddTx: addManualTransaction,
          onEditTx: editManualTransaction,
          onDelTx: delManualTransaction,
          onBulkDelTxs: delTransactionsBulk,
          readOnly: isReadOnly(),
        } as Parameters<typeof renderLog>[0] & {
          onBulkDelSnaps: typeof delSnapsBulk;
          onBulkDelTxs: typeof delTransactionsBulk;
        });
        break;
    }
  } catch (err: unknown) {
    console.error(`[renderSection] error in section "${id}":`, err);
    const section = document.getElementById(id);
    if (section && !section.querySelector('.section-error')) {
      const msg = document.createElement('div');
      msg.className = 'section-error';
      msg.style.cssText = 'padding:1.5rem 1rem;font-size:13px;color:var(--neg)';
      msg.textContent =
        'Something went wrong rendering this section. Try a Force full resync from Settings, or reload the page.';
      section.prepend(msg);
    }
  }
}

// ── Render all ────────────────────────────────────────────
/** Fingerprint of the inputs behind the last full render (null: nothing rendered yet). */
let _renderedSignature: string | null = null;

function currentRenderSignature(): string {
  return renderSignature({
    snaps: state.snaps,
    txs: state.txs,
    pd: state.pd,
    importMeta: state.importMeta,
    accounts: getAccounts(),
    holdings: getHoldings(),
    settings: getSettings(),
    readOnly: isReadOnly(),
  });
}

/** Repaint only when the render inputs changed, so a no-op sync does not rebuild the charts. */
function renderAllIfChanged(force = false): void {
  if (force || _renderedSignature === null || currentRenderSignature() !== _renderedSignature) {
    renderAll();
    return;
  }
  // Sync-dependent chrome still needs a refresh (the banner hides while syncing).
  renderSetupBanner();
  applyReadOnlyMode();
  refreshAttention();
}

export function renderAll(changed?: ConfigChangeKind) {
  // Sections show a loading overlay during the initial load, so nothing real is on screen yet.
  _renderedSignature = isInitialLoad() ? null : currentRenderSignature();
  updateSub();
  renderSetupBanner(); // update onboarding checklist
  _dirty.clear();
  for (const s of ALL_SECTIONS) _dirty.add(s);
  _dirty.delete(_activeSection);
  renderSection(_activeSection, changed);
  applyReadOnlyMode();
  // Re-inject transient feedback message if still within its display window
  reinjectPendingMsg();
  refreshAttention();
  _navScrollHint?.();
}

setAttentionSource(() => ({
  maxDrift: getMaxDrift(state.pd, state.snaps),
  driftThresholdPct: getAlertSettings().driftThresholdPct,
  backup:
    canEdit() && isConfigLoaded()
      ? {
          lastBackupAt: getSettings()['last_backup_at'] || undefined,
          hasData: state.snaps.length > 0,
        }
      : undefined,
}));

/**
 * Shows a one-time dismissible warning banner when an IDB cache write fails.
 * Multiple failures within a session only show the banner once.
 */
export function showCacheWriteWarning(): void {
  if (document.getElementById('cache-warn-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'cache-warn-banner';
  banner.className = 'status-bar status-warn';
  banner.style.cssText =
    'position:sticky;top:0;z-index:100;padding:8px 12px;display:flex;align-items:center;gap:8px';
  banner.innerHTML =
    'Local cache could not be saved. Reopen the app while online to reload from your backup.' +
    '<button aria-label="Dismiss" style="margin-left:auto;background:none;border:none;cursor:pointer;font-size:16px;line-height:1;color:inherit">&#x2715;</button>';
  banner.querySelector('button')?.addEventListener('click', () => banner.remove());
  const main = document.querySelector('main') || document.body;
  main.prepend(banner);
}
