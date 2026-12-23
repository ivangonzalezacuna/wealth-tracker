import { registerBridge } from './app/bridge';
import { formatEnglishDay } from './dateFormat';
import './styles.css';
import './ui/numberInput';
import { logEnvironment, injectEnvBanner } from './env';
import { checkStorageQuota } from './storage';
import { APP_SUBTITLE } from './appInfo';
import { appTemplate } from './template';
import { resetShowMore } from './views/pagination';
import {
  signIn as gisSignIn,
  signOut,
  isSignedIn,
  hasEverGranted,
  preloadGis,
  forgetToken,
  dropToken,
  getRememberedAccount,
  rememberAccount,
} from './auth/google';
import { NeedsAuthError } from './auth/errors';
import { fetchAccountEmail } from './sync/drive';
import { loadSnapshots, loadTransactions, loadSettings, loadImportMeta } from './db';
import {
  pullFromCloud,
  pushToCloud,
  scheduleUpload,
  cancelPendingUpload,
  SyncConflictError,
  getPendingSyncConflict,
  hasPendingChanges,
  onPendingChange,
  loadPendingState,
  getSyncStatus,
  getSyncError,
  hasPendingLocalChanges,
  onSyncStatus,
  isSyncing as isEngineSyncing,
} from './sync/engine';
import { createNetworkRetry } from './sync/networkRetry';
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
} from './store/config';
import type { ConfigChangeKind } from './store/config';
import { parseProperties, PROPERTIES_KEY } from './model/properties';
import { validateFinancialData } from './db/accountData';
import { computePD, throughLatestSnapshot } from './portfolio';
import { refreshCsvImportPreview } from './ui/csvImportPanel';
import { renderNW, forgetPlanningSettings } from './views/networth';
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
import { SETTINGS_TABS } from './views/settings/shared';
import { renderLog, applyLogView, setImportPanelOpen, isImportPanelOpen } from './views/log';
import {
  currentMonth,
  fmtDay,
  fmtMon,
  showMsg,
  reinjectPendingMsg,
  withButtonGuard,
  plural,
} from './utils';
import { monthsBetween } from './model/insights';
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
} from './cache/db';
import { onThemeChange, setUserTheme, getUserThemePref } from './theme';
import { loadCharts, refreshChartsTheme } from './views/charts';
import { shouldAutoResync } from './sync/policy';
import { loadCollapseState } from './ui/collapseState';
import { restoreCollapseFromSettings, backupCollapseToSettings } from './ui/collapseSync';
import { renderSignature } from './renderSignature';
import { confirmDialog } from './ui/confirmDialog';
import { showSigninOverlay, hideSigninOverlay, setSigninStage } from './ui/signinOverlay';
import { initHeaderMenu } from './ui/headerMenu';
import {
  PHONE_QUERY,
  initMobileNavigation,
  isMobileLayout,
  touchInput,
} from './ui/mobileNavigation';
import { initTabIndicators } from './ui/tabIndicator';
import { pushRoute, replaceRoute, whenOverlayHistorySettled } from './ui/overlayHistory';
import { addFirstAccount } from './views/settings/accounts';
import { draftChipIds, initDraftBar } from './views/settings/draftBar';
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
  addSnapForMonth,
  delSnap,
  delSnapsBulk,
  addManualTransaction,
  editManualTransaction,
  delManualTransaction,
  delTransactionsBulk,
} from './app/snapshotForm';
import { app } from './app/state';
import {
  exportBackup,
  refreshStateFromLocalDb,
  openSyncConflictResolver,
  setSyncStatus,
  settleSyncStatus,
} from './app/restore';
export { exportBackup, restoreFromBackup } from './app/restore';
export { computePdOrThrow, persistTransactionsState } from './app/snapshotForm';

// App state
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

// Render-on-show state
const _dirty = new Set<string>();
const ALL_SECTIONS = ['networth', 'portfolio', 'analytics', 'settings', 'log'] as const;

// Portfolio sub-view state

/** Subview to encode in the URL hash for a top-level section. */
function sectionSubview(id: string): string | undefined {
  if (id === 'portfolio') return app._portfolioSubview;
  if (id === 'log') return app._logView;
  if (id === 'settings') return getSettingsView();
  return undefined;
}

// ── Unified sync/write lock (shared with settings.ts - see sync/lock.ts) ──
// Header state (declared before boot runs initHeader()).
export const _conflictRecovery = createConflictRecovery({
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
    app._lastSyncAt = Date.now();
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

export function allowSyncWrite(): boolean {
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
registerBridge({
  allowSyncWrite,
  needsConnect,
  connectForEdit: async (msgId, next) => (await ensureWriteAccess(msgId, next)) && isSignedIn(),
});

/** True when this browser may edit: connected now, or set up before (local-first). */
export function canEdit(): boolean {
  return isSignedIn() || hasEverGranted();
}

/** True when the next write would sign in first. */
function needsConnect(): boolean {
  return canEdit() && !isSignedIn() && !app._autoConnectDeclined && navigator.onLine;
}

/**
 * Gate for every write: edits land locally, and a click reconnects when offline. Otherwise they
 * stay pending. `next` names the action on the connecting card.
 */
export async function ensureWriteAccess(
  msgId: string,
  next?: string,
  onCancel?: () => void,
): Promise<boolean> {
  if (!canEdit()) {
    showMsg(msgId, 'Please sign in first.', false);
    return false;
  }
  if (!allowSyncWrite()) return false;
  if (needsConnect()) {
    let stopped = false;
    await connectAndSync({ auto: true, next, onStop: () => (stopped = true) });
    // Closing the card releases its history entry; wait so the next dialog can take its own.
    await whenOverlayHistorySettled();
    if (stopped) {
      onCancel?.();
      return false;
    }
  }
  if (!allowSyncWrite()) return false;
  if (isSyncBusy() && !(await whenSyncIdle())) {
    showMsg(msgId, 'A sync or save is in progress. Try again in a moment.', false);
    return false;
  }
  return true;
}

/** Waits for a running sync or save; false if it is still running after half a minute. */
async function whenSyncIdle(): Promise<boolean> {
  for (let waited = 0; isSyncBusy() && waited < 30_000; waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return !isSyncBusy();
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

/** Says where a change is, when it has not simply gone to Drive. */
export function syncNote(): string {
  if (state.offline || !navigator.onLine)
    return ' It will sync to Drive when you\u2019re back online.';
  return isSignedIn() ? '' : ' Saved on this device only. Tap the sync status to sync to Drive.';
}

/** Results are toasts; only errors stay inline, so drop an earlier one. */
function showSuccess(msgId: string, message: string): void {
  showMsg(msgId, '', true);
  notify(message + syncNote(), { variant: 'success' });
}

export async function performWriteAction(opts: {
  msgId: string;
  action: () => Promise<void>;
  button?: HTMLButtonElement;
  busyText?: string;
  keepDisabledOnSuccess?: boolean;
  successMessage?: string;
  errorPrefix?: string;
  next?: string;
  /** The person cancelled the connecting card. */
  onCancel?: () => void;
}): Promise<boolean> {
  if (!(await ensureWriteAccess(opts.msgId, opts.next, opts.onCancel))) return false;
  try {
    await runSynchronizedWrite({
      action: opts.action,
      button: opts.button,
      busyText: opts.busyText,
      keepDisabledOnSuccess: opts.keepDisabledOnSuccess,
    });
    if (opts.successMessage) showSuccess(opts.msgId, opts.successMessage);
    return true;
  } catch (err) {
    showMsg(opts.msgId, (opts.errorPrefix || 'Error: ') + (err as Error).message, false);
    return false;
  }
}

export function refreshConflictAccess(): void {
  renderHeaderStatus();
  refreshSyncRecoveryControls();
}

/** Handles a SyncConflictError: updates the pill and ARIA and opens the resolver. True when it was one. */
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

// Initial load overlay state
export function isInitialLoad(): boolean {
  return app._initialLoad;
}

// Boot
logEnvironment();
// Test-only handles. Dead-code eliminated from every build except the e2e build.
if (import.meta.env.MODE === 'e2e') void import('./e2e/hooks').then((m) => m.installE2EHooks());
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
initDraftBar();
initAuth();
initOnlineListeners();
initThemeListener();
initPwaUpdate();

// Navigation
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
  if (mainNav) {
    app._navScrollHint = attachScrollHint(mainNav);
    // The same tablist is a sidebar on wide screens and a row (the dock) on phones.
    const phone = matchMedia(PHONE_QUERY);
    const orient = () =>
      mainNav.setAttribute('aria-orientation', phone.matches ? 'horizontal' : 'vertical');
    phone.addEventListener('change', orient);
    orient();
  }
  document.getElementById('btn-signin-screen')?.addEventListener('click', () => {
    document.getElementById('btn-signin-global')?.click();
  });
  const addSnapshot = () => {
    showSection('log', document.querySelector('.nav button[data-section="log"]'));
    document.getElementById('btn-add-snap')?.click();
  };
  const restore = () => {
    showSection('settings', document.querySelector('.nav button[data-section="settings"]'));
    document.getElementById('settings-tab-advanced')?.click();
    const header = document.getElementById('settings-heading-backup');
    if (header?.getAttribute('aria-expanded') === 'false') header.click();
    header?.scrollIntoView({ block: 'start' });
  };
  document.querySelector('[data-add-snapshot]')?.addEventListener('click', addSnapshot);
  document.querySelector('[data-restore]')?.addEventListener('click', restore);
  document.querySelectorAll('[data-first-snapshot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (getAccounts().length) return addSnapshot();
      showSection('settings', document.querySelector('.nav button[data-section="settings"]'));
      document.getElementById('settings-tab-portfolio')?.click();
      addFirstAccount({ restore, saved: addSnapshot });
    });
  });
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
    const vertical = tablist.getAttribute('aria-orientation') === 'vertical';
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (vertical) keys.push('ArrowUp', 'ArrowDown');
    if (!keys.includes(ev.key)) return;
    ev.preventDefault();
    const items = tabs();
    const cur = items.indexOf(document.activeElement as HTMLElement);
    if (cur < 0) return;
    let next: number;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (cur + 1) % items.length;
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp')
      next = (cur - 1 + items.length) % items.length;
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
  // Set every sub-tab before drawing, so a section never opens on its default first.
  if (targetSection === 'settings') setSettingsView(subview as SettingsView | null);
  if (targetSection === 'portfolio')
    app._portfolioSubview = (subview || 'holdings') as typeof app._portfolioSubview;
  if (targetSection === 'log') app._logView = (subview as LogView | null) || 'transactions';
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
    app._activeSection === id && document.getElementById(id)?.classList.contains('active');
  // Settings always repaints to reflect live config edits; others are no-ops when re-clicking.
  if (alreadyActive && id !== 'settings') {
    // Still worth a defensive re-sync of the hash in case it drifted (e.g. via
    // popstate or a stale deep link) - cheap, no DOM/render cost.
    replaceRoute(navHash(id, sectionSubview(id)));
    return;
  }
  if (resetShowMore() && app._activeSection) _dirty.add(app._activeSection);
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
  // A tab picked in the app adds a Back step; one that came from the URL is already in it.
  if (app._activeSection && parseNavHash(location.hash).section !== id) pushRoute(navHash(id));
  app._activeSection = id;
  const title = document.getElementById('page-title');
  const tabLabel = document.querySelector(`.nav button[data-section="${id}"] span`)?.textContent;
  if (title && tabLabel) title.textContent = tabLabel;
  if (_dirty.has(id)) {
    _dirty.delete(id);
    renderSection(id);
  } else if (id === 'settings') {
    renderSection('settings');
  } // settings reflects live config; always repaint
  if (id === 'portfolio') showPortfolioSubview(app._portfolioSubview);
  if (id === 'log') applyLogView(app._logView);
  updatePageSub(); // last: some lines read what was just rendered
  replaceRoute(navHash(id, sectionSubview(id)));
  if (isMobileLayout() && !alreadyActive) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    mobileNavigation.reset();
  }
}

/** Switch the Log tab between the transaction ledger and the snapshot history. */
export function showLogView(view: LogView): void {
  app._logView = (LOG_VIEWS as readonly string[]).includes(view) ? view : 'transactions';
  applyLogView(app._logView);
  if (app._activeSection === 'log') replaceRoute(navHash('log', app._logView));
}

// Updates are prompted, not applied silently: swapping the bundle mid-edit would bypass the status
// and lock guarding every write. The user decides when to reload.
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
      // Update checks are opportunistic; a failed check retries on the next tick.
      setInterval(() => registration.update().catch(() => {}), PWA_UPDATE_CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        // Same as above, on returning to the tab.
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

// Online/offline listeners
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
    // Pulls before pushing: this device may be behind Drive after being offline.
    await syncInBackground();
    // Retry unsent changes soon.
    if (hasPendingChanges() && !getPendingSyncConflict()) scheduleUpload();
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

/** Redraws charts when the theme flips, since canvases bake colours in, and preloads ECharts while idle. */
function initThemeListener() {
  // Warm the code-split ECharts chunk while idle so the first chart paints without a load delay.
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
  // A failed preload is retried when a chart first renders.
  idle(() => void loadCharts().catch(() => {}));
  onThemeChange(() => {
    refreshChartsTheme();
    renderAll();
  });
}

// Header: sync chip + theme/account menu

function initHeader(): void {
  onBusyChange(() => {
    if (
      !isSyncBusy() &&
      !_conflictRecovery.needsRefresh() &&
      getSyncStatus() === 'done' &&
      ['syncing', 'checking', 'uploading', 'downloading'].includes(app._syncStatus)
    ) {
      settleSyncStatus();
    }
    renderHeaderStatus();
    applySyncBusyState();
    applyReadOnlyMode();
  });
  onSyncStatus((status) => {
    if (status === 'done') {
      networkRetry.stop();
      if (!isSyncBusy() && !_conflictRecovery.needsRefresh()) settleSyncStatus();
    } else if (status === 'error' && isNetworkError(getSyncError())) {
      showNetworkFailure(getSyncError());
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
  app._headerMenu = initHeaderMenu({
    getTheme: getUserThemePref,
    onTheme: (pref) => setUserTheme(pref),
    onSignOut: () => void confirmSignOut(),
  });
  // Keep "Synced · x min ago" current, and notice when the ~1h token expires.
  window.setInterval(() => {
    if (app._syncStatus === 'ok' || hasEverGranted()) renderHeaderStatus();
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
          : getPendingSyncConflict() && !isSyncBusy() && app._syncStatus !== 'error'
            ? 'conflict'
            : disconnectedStatus(app._syncStatus),
      msg: app._syncStatusMsg,
      busy: isSyncBusy(),
      lastOkAt: app._lastSyncOkAt,
      now: Date.now(),
      pending: hasPendingChanges(),
      conflict: !!getPendingSyncConflict(),
      refreshRequired: _conflictRecovery.needsRefresh(),
      signedIn: isSignedIn(),
    }),
  );
}
/** Trigger syncInBackground only when shouldAutoResync passes. */
function autoResyncIfNeeded(): void {
  // Startup runs its own sync: one started before it would make it skip and finish without data.
  if (!document.documentElement.dataset.appReady) return;
  if (getPendingSyncConflict() || _conflictRecovery.needsRefresh() || _conflictRecovery.isOpen())
    return;
  if (
    shouldAutoResync({
      signedIn: isSignedIn(),
      online: navigator.onLine,
      // Closing the Google popup focuses the page: don't race connectAndSync.
      syncing: isSyncBusy() || app._connecting,
      lastSyncAt: networkRetry.active() ? 0 : app._lastSyncAt,
      now: Date.now(),
      minIntervalMs: AUTO_RESYNC_MIN_INTERVAL_MS,
    })
  ) {
    syncInBackground();
  }
}

// Auth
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

  document
    .getElementById('sync-sub')
    ?.addEventListener('click', () => document.getElementById('sync-status')?.click());

  // Boot: render from cache instantly, never open Google UI (popups need a
  // click). A browser set up before stays editable on its local database.
  bootFromCache().then(async () => {
    try {
      if (isSignedIn()) {
        updateAuthUI(true);
        await syncInBackground();
      } else if (hasEverGranted()) {
        preloadGis();
        await openLocalData();
        updateAuthUI(false);
      } else {
        updateAuthUI(false);
      }
    } finally {
      // Also on failure: a boot error must not leave tests waiting for a marker that never comes.
      markAppReady();
    }
  });
}

/**
 * Sets `data-app-ready` on <html> once boot has finished loading data (from cache, local
 * database or Drive) and rendered it. Tests wait for this instead of guessing.
 */
function markAppReady(): void {
  document.documentElement.dataset.appReady = 'true';
  // Without a cache, what was held back while pending is drawn now.
  if (state.cacheLoaded) updatePageSub();
  else renderAll();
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

/** Gets a token from a click, checks the account, then syncs. With `auto`, a dismissed popup keeps later saves local. */
export async function connectAndSync(
  opts: { auto?: boolean; next?: string; onStop?: () => void } = {},
): Promise<boolean> {
  if (app._connecting) return false;
  app._connecting = true;
  let cancelled = false;
  let signedIn = false;
  let verified = false;
  // Cancel answers at once; whatever is still running finishes behind it.
  let stop: (value: false) => void = () => {};
  const stopped = new Promise<false>((resolve) => (stop = resolve));
  showSigninOverlay(() => {
    cancelled = true;
    // Cancelled at Google: the next tap works locally instead of asking again.
    if (!signedIn) app._autoConnectDeclined = true;
    setAuthStatus('');
    // Never leave an unchecked account connected: it could sync into the wrong Drive.
    if (signedIn && !verified) {
      dropToken();
      updateAuthUI(false);
    }
    opts.onStop?.();
    stop(false);
  }, opts.next);
  try {
    return await Promise.race([signInAndLoad(), stopped]);
  } finally {
    app._connecting = false;
    hideSigninOverlay();
  }

  async function signInAndLoad(): Promise<boolean> {
    try {
      setAuthStatus('Signing in…', false, true);
      const popup = gisSignIn();
      // The Google window can still be finished after Cancel, even past the timeout.
      void popup.then(
        () => {
          if (!cancelled) return;
          dropToken();
          updateAuthUI(false);
        },
        () => {},
      );
      await withTimeout(popup, SIGNIN_TIMEOUT_MS);
      if (cancelled) return false;
      signedIn = true;
      setAuthStatus('');
      setSigninStage('Checking your account…');
      const accepted = await verifyAccount(() => cancelled);
      if (cancelled) return false;
      verified = true;
      if (!accepted) {
        app._autoConnectDeclined = true;
        updateAuthUI(false);
        return false;
      }
      app._autoConnectDeclined = false;
      updateAuthUI(true);
      if (!cancelled) setSigninStage('Getting your latest data…');
      await whenSyncIdle();
      if (state.cacheLoaded) await syncInBackground({ userInitiated: !opts.auto });
      else await loadAllData();
      return true;
    } catch (err) {
      const msg = (err as Error).message;
      if (cancelled) return false;
      if (opts.auto || SIGNIN_CANCELLED.has(msg)) app._autoConnectDeclined = true;
      if (msg === 'popup_closed') {
        setAuthStatus('Sign-in cancelled', true);
      } else if (msg === 'popup_failed_to_open') {
        setAuthStatus('The Google sign-in window was blocked. Please try again.', true);
      } else if (msg === 'signin_timeout') {
        setAuthStatus('Sign-in timed out, please try again', true);
      } else {
        setAuthStatus('Sign-in failed: ' + msg, true);
      }
      if (hasEverGranted() && msg !== 'popup_closed') {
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
    }
  }
}

/**
 * Warn when the token belongs to a different Google account than the one
 * this browser used before: each account has its own separate Drive data.
 */
async function verifyAccount(cancelled: () => boolean): Promise<boolean> {
  const email = await fetchAccountEmail();
  if (!email) return true;
  const known = getRememberedAccount();
  if (known && known.toLowerCase() !== email.toLowerCase()) {
    // Nobody is waiting for the question after a cancel, so stay signed out.
    if (cancelled()) return false;
    hideSigninOverlay();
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
  app._headerMenu?.setAccount(email);
  return true;
}

function updateAuthUI(signedIn: boolean) {
  const prompt = document.getElementById('auth-prompt');
  const content = document.getElementById('log-content');
  const signinGlobal = document.getElementById('btn-signin-global');
  const setUp = signedIn || hasEverGranted();
  app._headerMenu?.setSignedIn(setUp);
  app._headerMenu?.setAccount(getRememberedAccount());

  if (setUp) {
    prompt?.style.setProperty('display', 'none');
    content?.style.setProperty('display', 'block');
    signinGlobal?.toggleAttribute('hidden', true);
    // The sync chip and the menu's account section say it; no extra text needed.
    // When not connected, the chip offers to connect.
    setAuthStatus('');
  } else {
    if (state.cacheLoaded) {
      // Read-only mode: show data but block writes. The chip says "Read-only".
      prompt?.style.setProperty('display', 'none');
      content?.style.setProperty('display', 'block');
      signinGlobal?.toggleAttribute('hidden', false);
      setAuthStatus('');
    } else {
      prompt?.style.setProperty('display', 'block');
      content?.style.setProperty('display', 'none');
      signinGlobal?.toggleAttribute('hidden', false);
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
  // The sign-in screen covers the header, so it repeats progress and errors.
  const screenMsg = document.getElementById('signin-screen-msg');
  if (screenMsg) screenMsg.textContent = msg === 'Not signed in' ? '' : msg;
  el.classList.toggle('auth-status-busy', isBusy);
  el.style.color = isErr ? 'var(--neg)' : 'var(--ink-2)';
}

// Cache-first boot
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

// Background sync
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
    // A downloaded copy may carry other retirement and inflation settings.
    if (forceRender) forgetPlanningSettings();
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
    networkRetry.stop();
  } catch (err) {
    if (err instanceof NeedsAuthError) {
      // The token expired in the meantime: back to "not connected".
      updateAuthUI(false);
      setSyncStatus('');
    } else if (isNetworkError((err as Error).message)) {
      // No connection is not a failure: show it as offline and try again by itself.
      showNetworkFailure((err as Error).message);
      if (userInitiated) notify('No connection. Syncing again shortly.', { source: 'sync' });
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
    app._lastSyncAt = Date.now();
    renderAllIfChanged(forceRender);
  }
}

const networkRetry = createNetworkRetry(() => {
  if (isSignedIn()) void syncInBackground();
});

/** Shows as offline while retrying; after the last retry, as an error that can be tapped. */
function showNetworkFailure(message: string): void {
  if (navigator.onLine && networkRetry.exhausted()) setSyncStatus('error', message);
  else setSyncStatus('offline');
  networkRetry.schedule();
}

function isNetworkError(message: string): boolean {
  return /failed to fetch|load failed|networkerror/i.test(message);
}

// Cached aggregates with invalidation
/**
 * Compute aggregates only when inputs change.
 * Uses an inputsHash to detect whether recomputation is needed.
 */
async function computeAggregatesWithCache(txs: Transaction[]): Promise<PortfolioData | null> {
  if (!txs.length) return null;

  const method = getCostBasisMethod();
  const holdings = getHoldings();
  const currentHash = computeInputsHash(txs, method, holdingsSignature(holdings));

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
  app._initialLoad = !state.cacheLoaded;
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
    app._initialLoad = false;
    setSyncing(false);
    app._lastSyncAt = Date.now();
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

// Force full resync
/**
 * Clear the cache and do a clean full reload from local DB + Drive.
 * Exposed for the Settings UI "Force full resync" button.
 */
async function forceFullResync() {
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
registerBridge({ forceFullResync });

// Update subtitle
/** The line under the page title says what the page shows. */
function updatePageSub(): void {
  const el = document.getElementById('page-sub');
  if (el) el.textContent = pageSubText(app._activeSection || 'networth');
}

function pageSubText(section: string): string {
  const first = state.snaps[0];
  const latest = state.snaps[state.snaps.length - 1];
  if (section === 'settings') return SETTINGS_TABS.find((t) => t.view === getSettingsView())!.desc;
  if (section === 'networth' || section === 'analytics' || section === 'log') {
    // Stay silent until the data is in: "none yet" would be a guess.
    if (isDataPending()) return '';
  }
  if (section === 'networth') {
    if (!latest) return 'No snapshots yet';
    // Month ends that have passed since the latest snapshot and are not saved yet.
    const missing =
      latest.date < currentMonth() ? monthsBetween(latest.date, currentMonth()) - 1 : 0;
    return missing >= 2
      ? `${fmtMon(latest.date)} · ${missing} months old`
      : `Net worth at end of ${fmtMon(latest.date)}`;
  }
  if (section === 'analytics')
    return latest ? `${fmtMon(first.date)} to ${fmtMon(latest.date)}` : 'No snapshots yet';
  if (section === 'log') {
    if (document.getElementById('balance-card')?.hidden === false)
      return document.getElementById('snap-latest-meta')?.textContent || 'No snapshots yet';
    const dates = state.txs.map((t) => t.date).sort();
    return dates.length
      ? `${fmtDay(dates[0])} to ${fmtDay(dates[dates.length - 1])}`
      : 'No transactions yet';
  }
  // Declared here: boot can call this before module-level constants exist.
  const portfolio: Record<string, string> = {
    holdings: 'Holdings across all accounts',
    contributions: 'Into investments and pensions',
    dividends: 'Dividends and interest',
  };
  return portfolio[app._portfolioSubview] ?? '';
}

// Sub-tabs change what a page shows; refresh the line after they have switched.
for (const type of ['click', 'keyup'])
  document.addEventListener(type, (event) => {
    if ((event.target as Element).closest?.('[data-logview], [data-settings-view]'))
      setTimeout(updatePageSub);
  });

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
  if (el) el.textContent = parts.length > 0 ? parts.join(' · ') : APP_SUBTITLE;
}

// Portfolio sub-view helpers
function showPortfolioSubview(sub: string, force = false): void {
  const alreadyActive =
    !force &&
    app._portfolioSubview === sub &&
    document.getElementById(`subview-${sub}`)?.style.display === 'block';
  if (alreadyActive) {
    replaceRoute(navHash('portfolio', sub));
    return;
  }
  app._portfolioSubview = sub as typeof app._portfolioSubview;
  updatePageSub();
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

/** Figures that compare cost with market value stop at the latest snapshot month. */
function valuation() {
  const { through, later, month } = throughLatestSnapshot(state.txs, state.snaps);
  if (!later) return { pd: state.pd, note: '' };
  return {
    pd: computePD(through, { method: getCostBasisMethod() }),
    note: `${plural(later, 'transaction')} after ${fmtMon(month!)} will count from the next snapshot.`,
  };
}

function drawAnalytics(): void {
  const { pd, note } = valuation();
  renderAnalytics(pd, state.snaps, state.txs, note);
}

/** Before the cache or startup is done, an empty list only means "not read yet". */
function isDataPending(): boolean {
  return !state.cacheLoaded && !document.documentElement.dataset.appReady;
}

function renderPortfolioSubview(sub: string): void {
  if (isDataPending()) return;
  if (sub === 'holdings') {
    const { pd, note } = valuation();
    renderPortfolio(pd, state.snaps, note);
  } else if (sub === 'contributions') renderDCA(state.pd);
  else if (sub === 'dividends') renderDividends(state.pd, state.txs);
}

// Section dispatcher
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
        renderPortfolioSubview(app._portfolioSubview);
        break;
      case 'settings':
        if (changed) {
          refreshSettingsAfterChange(changed);
        } else {
          renderSettings({ preserveDrafts: true });
        }
        break;
      case 'analytics': {
        clearTimeout(app._analyticsRenderTimer);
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
          app._analyticsRenderTimer = setTimeout(() => {
            app._analyticsRenderTimer = undefined;
            if (app._activeSection !== 'analytics') {
              _dirty.add('analytics');
              return;
            }
            anContent.querySelector('.an-computing')?.remove();
            drawAnalytics();
          }, 0);
        } else {
          drawAnalytics();
        }
        break;
      }
      case 'log':
        renderLog({
          txs: state.txs,
          snaps: state.snaps,
          importMeta: state.importMeta,
          onEditSnap: editSnap,
          onAddSnap: addSnapForMonth,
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

// Render all
/** Fingerprint of the inputs behind the last full render (null: nothing rendered yet). */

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
  if (
    force ||
    app._renderedSignature === null ||
    currentRenderSignature() !== app._renderedSignature
  ) {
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
  app._renderedSignature = isInitialLoad() ? null : currentRenderSignature();
  updateSub();
  renderSetupBanner(); // update onboarding checklist
  _dirty.clear();
  for (const s of ALL_SECTIONS) _dirty.add(s);
  _dirty.delete(app._activeSection);
  renderSection(app._activeSection, changed);
  updatePageSub();
  applyReadOnlyMode();
  // Re-inject transient feedback message if still within its display window
  reinjectPendingMsg();
  refreshAttention();
  app._navScrollHint?.();
}

setAttentionSource(() => ({
  draftChipIds: draftChipIds(),
  maxDrift: getMaxDrift(valuation().pd, state.snaps),
  driftThresholdPct: getAlertSettings().driftThresholdPct,
  snapshotDates: canEdit() ? state.snaps.map((s) => s.date) : undefined,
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
  banner.className = 'status-bar status-warn cache-warn-banner';
  banner.innerHTML =
    'Local cache could not be saved. Reopen the app while online to reload from your backup.' +
    '<button class="cache-warn-dismiss" aria-label="Dismiss">&#x2715;</button>';
  banner.querySelector('button')?.addEventListener('click', () => banner.remove());
  const main = document.querySelector('main') || document.body;
  main.prepend(banner);
}
