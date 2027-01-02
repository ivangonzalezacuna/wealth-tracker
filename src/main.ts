import { X_ICON } from './views/icons';
import { type ConnectRefusal, registerBridge } from './app/bridge';
import { describeChanges } from './sync/describe';
import { pendingChangesDialog } from './ui/reviewDialog';
import { formatDay } from './dateFormat';
import './styles.css';
import './ui/numberInput';
import { initLanguageToggles } from './ui/languageToggle';
import { logEnvironment, markDevelopment } from './env';
import { checkStorageQuota } from './storage';
import { t } from './i18n';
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
  getRememberedProfile,
  rememberAccount,
  getDataOwner,
  confirmAccount,
} from './auth/google';
import { NeedsAuthError } from './auth/errors';
import { fetchAccount } from './sync/drive';
import type { Account } from './auth/google';
import { loadSnapshots, loadTransactions, loadSettings, loadImportMeta } from './db';
import {
  pullFromCloud,
  pushToCloud,
  scheduleUpload,
  cancelPendingUpload,
  SyncConflictError,
  getPendingSyncConflict,
  isDriveNewer,
  hasSyncedCopy,
  listPendingChanges,
  hasPendingChanges,
  isUploadQueued,
  onPendingChange,
  loadPendingState,
  getSyncStatus,
  getSyncError,
  hasPendingLocalChanges,
  onSyncStatus,
  isSyncing as isEngineSyncing,
} from './sync/engine';
import { flushPoints } from './sync/restorePoints';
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
import { openNewerDrive } from './views/settings/newerDrive';
import { SETTINGS_TABS } from './views/settings/shared';
import { renderLog, applyLogView, setImportPanelOpen, isImportPanelOpen } from './views/log';
import {
  currentMonth,
  fmtDay,
  fmtMon,
  showMsg,
  reinjectPendingMsg,
  withButtonGuard,
} from './utils';
import { monthsBetween } from './model/insights';
import { navHash, parseNavHash, LOG_VIEWS, type LogView, type SettingsView } from './nav';
import {
  isCacheValid,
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
import { takenOverDialog } from './ui/takenOverDialog';
import { claimDatabase, isTakenOver } from './db/tabOwner';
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
import { initPwaUpdate } from './app/pwaUpdate';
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
import { app, SYNC_CHANGED } from './app/state';
import {
  exportBackup,
  refreshStateFromLocalDb,
  openSyncConflictResolver,
  setSyncStatus,
  settleSyncStatus,
  removeDeviceData,
} from './app/restore';
export { exportBackup, restoreFromBackup } from './app/restore';
export { computePdOrThrow, persistTransactionsState } from './app/snapshotForm';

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

const _dirty = new Set<string>();
const ALL_SECTIONS = ['networth', 'portfolio', 'analytics', 'settings', 'log'] as const;

function sectionSubview(id: string): string | undefined {
  if (id === 'portfolio') return app._portfolioSubview;
  if (id === 'log') return app._logView;
  if (id === 'settings') return getSettingsView();
  return undefined;
}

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
  connect: reconnectIfExpired,
  setStatus: setSyncStatus,
  onComplete: () => {
    app._lastSyncAt = Date.now();
    settleSyncStatus();
    renderAll();
  },
  onError: (message) =>
    notify(t.sync.toast.recoveryFailed(shortSyncError(message)), {
      variant: 'error',
      source: 'sync',
    }),
});
const AUTO_RESYNC_MIN_INTERVAL_MS = 2 * 60_000;
export function setSyncing(v: boolean): void {
  setBusy(v);
  applySyncBusyState();
  applyReadOnlyMode();
  renderHeaderStatus();
}
export function isSyncBusy(): boolean {
  return isBusy() || isEngineSyncing();
}

async function reconnectIfExpired(): Promise<boolean> {
  if (isSignedIn() || !navigator.onLine) return true;
  // `auto` keeps the background sync from reopening the resolver that is waiting here.
  const connected = await connectAndSync({ auto: true });
  await whenOverlayHistorySettled();
  return connected && (await whenSyncIdle()) && isSignedIn();
}

export function allowSyncWrite(): boolean {
  if (!getPendingSyncConflict() && !_conflictRecovery.needsRefresh()) return true;
  notify(t.shell.write.resolveFirst, { variant: 'error', source: 'sync' });
  void openSyncConflictResolver();
  return false;
}
registerBridge({
  allowSyncWrite,
  needsConnect,
  connectForEdit: async (msgId, next, refused) =>
    (await ensureWriteAccess(msgId, next, undefined, refused)) && isSignedIn(),
});

export function canEdit(): boolean {
  return isSignedIn() || hasEverGranted();
}

function needsConnect(): boolean {
  return canEdit() && !isSignedIn() && navigator.onLine;
}

/** Opening and drafting never ask for Google; only saving does. */
export async function ensureCanDraft(msgId: string): Promise<boolean> {
  if (!canEdit()) {
    showMsg(msgId, t.shell.write.signInFirst, false);
    return false;
  }
  if (!allowSyncWrite()) return false;
  if (isSyncBusy() && !(await whenSyncIdle())) {
    showMsg(msgId, t.shell.write.busy, false);
    return false;
  }
  return true;
}

/** All writes go through this: online writes need a connection, offline ones stay local. */
export async function ensureWriteAccess(
  msgId: string,
  next?: string,
  onCancel?: () => void,
  refused?: ConnectRefusal,
): Promise<boolean> {
  if (!canEdit()) {
    showMsg(msgId, t.shell.write.signInFirst, false);
    return false;
  }
  if (!allowSyncWrite()) return false;
  if (needsConnect()) {
    let stopped = false;
    await connectAndSync({
      auto: true,
      next,
      ownerOnly: true,
      needsOwner: refused?.needsOwner,
      onStop: () => (stopped = true),
    });
    // Wait so the next dialog can take its own history entry.
    await whenOverlayHistorySettled();
    if (stopped || needsConnect()) {
      onCancel?.();
      const failed = refused?.failed ?? t.shell.write.notConnected;
      // Settings saves have no message line of their own.
      if (document.getElementById(msgId)) showMsg(msgId, failed, false);
      else notify(failed, { variant: 'error', source: msgId });
      return false;
    }
  }
  return ensureCanDraft(msgId);
}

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

export function syncNote(): string {
  if (state.offline || !navigator.onLine) return t.shell.write.syncsWhenOnline;
  return isSignedIn() ? '' : t.shell.write.deviceOnly;
}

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
    const { message } = err as Error;
    showMsg(
      opts.msgId,
      opts.errorPrefix ? opts.errorPrefix + message : t.common.errorWith(message),
      false,
    );
    return false;
  }
}

export function refreshConflictAccess(): void {
  renderHeaderStatus();
  refreshSyncRecoveryControls();
}

export function handleSyncConflict(err: unknown): boolean {
  if (!(err instanceof SyncConflictError)) return false;
  setSyncStatus('conflict');
  refreshConflictAccess();
  window.setTimeout(() => void openSyncConflictResolver(), 0);
  return true;
}

export function isReadOnly(): boolean {
  return state.cacheLoaded && !canEdit();
}

function applyReadOnlyMode(): void {
  const readOnly = isReadOnly();
  const busy = isSyncBusy();
  const disabled = readOnly || busy;
  const hint = readOnly ? t.shell.write.signInToEdit : busy ? t.shell.write.syncInProgress : '';

  const writeIds = ['btn-add-snap'];
  for (const id of writeIds) {
    const el = document.getElementById(id) as HTMLButtonElement | null;
    if (!el) continue;
    el.disabled = disabled;
    el.title = hint;
  }
  refreshCsvImportPreview();

  const zone = document.getElementById('drop-zone');
  const csvInput = document.getElementById('csv-file-input') as HTMLInputElement | null;
  if (zone) {
    zone.classList.toggle('drop-zone-disabled', disabled);
    zone.title = hint;
    const label = zone.querySelector('#csv-import-label');
    const detail = zone.querySelector('#csv-import-hint');
    if (label)
      label.textContent = readOnly
        ? t.shell.csvZone.signIn
        : busy
          ? t.shell.csvZone.busy
          : touchInput()
            ? t.shell.csvZone.choose
            : t.shell.csvZone.drop;
    if (detail)
      detail.textContent = readOnly
        ? t.shell.csvZone.cached
        : busy
          ? t.shell.csvZone.retry
          : t.shell.csvZone.browse;
  }
  if (csvInput) {
    csvInput.disabled = disabled;
  }

  document.querySelectorAll<HTMLButtonElement>('.js-del-snap').forEach((el) => {
    el.disabled = disabled;
    el.title = hint;
  });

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
        roMsg.textContent = t.shell.readOnlyNote;
        balanceCard.querySelector('.card-title')?.insertAdjacentElement('afterend', roMsg);
      }
      roMsg.style.display = '';
    } else {
      if (actionRow) actionRow.style.display = '';
      if (roMsg) roMsg.style.display = 'none';
    }
  }
}

export function isInitialLoad(): boolean {
  return app._initialLoad;
}

logEnvironment();
claimDatabase(() => {
  cancelPendingUpload();
  void takenOverDialog().then(() => location.reload());
});
if (import.meta.env.MODE === 'e2e') void import('./e2e/hooks').then((m) => m.installE2EHooks());
document.getElementById('app')!.innerHTML = appTemplate();
markDevelopment();
setUserTheme(getUserThemePref());
initHeader();
const mobileNavigation = initMobileNavigation();
initTabIndicators();
void checkStorageQuota();
loadCollapseState();
initNav();
initSnapForm();
initCSVDrop();
initDraftBar();
initLanguageToggles(isSyncBusy);
initAuth();
initOnlineListeners();
initThemeListener();
initPwaUpdate({
  isSyncBusy: () => isSyncBusy() || app._connecting || isUploadQueued(),
  hasConflict: () =>
    !!getPendingSyncConflict() || _conflictRecovery.needsRefresh() || _conflictRecovery.isOpen(),
});

function initNav() {
  document.querySelectorAll<HTMLElement>('.nav button[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isMobileLayout() && btn.classList.contains('active')) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        mobileNavigation.reset();
        return;
      }
      showSection(btn.dataset.section!, btn);
      if (!isMobileLayout()) btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
  const mainNav = document.querySelector<HTMLElement>('.nav[role="tablist"]');
  if (mainNav) {
    app._navScrollHint = attachScrollHint(mainNav);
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
    if (isDriveNewer()) return void openNewerDrive();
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
  const subnav = document.getElementById('portfolio-subnav');
  subnav?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-subview]') as HTMLElement | null;
    if (btn) showPortfolioSubview(btn.dataset.subview!);
  });

  initRovingTabindex(document.querySelector('.nav[role="tablist"]'));
  initRovingTabindex(subnav);

  const logSubnav = document.getElementById('log-subnav');
  logSubnav?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-logview]') as HTMLElement | null;
    if (btn) showLogView(btn.dataset.logview as LogView);
  });
  initRovingTabindex(logSubnav);
  document.getElementById('btn-close-import')?.addEventListener('click', () => {
    setImportPanelOpen(false, true);
  });
  document.getElementById('btn-toggle-import')?.addEventListener('click', () => {
    setImportPanelOpen(!isImportPanelOpen(), true);
  });

  window.addEventListener('hashchange', resolveInitialSection);
  resolveInitialSection();
}

function initRovingTabindex(tablist: Element | null): void {
  if (!tablist) return;
  const tabs = () => [...tablist.querySelectorAll<HTMLElement>('[role="tab"]')];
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
    else next = items.length - 1;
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
    app._activeSection === id && document.getElementById(id)?.classList.contains('active');
  if (alreadyActive && id !== 'settings') {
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
  }
  if (id === 'portfolio') showPortfolioSubview(app._portfolioSubview);
  if (id === 'log') applyLogView(app._logView);
  updatePageSub();
  replaceRoute(navHash(id, sectionSubview(id)));
  if (isMobileLayout() && !alreadyActive) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    mobileNavigation.reset();
  }
}

export function showLogView(view: LogView): void {
  app._logView = (LOG_VIEWS as readonly string[]).includes(view) ? view : 'transactions';
  applyLogView(app._logView);
  if (app._activeSection !== 'log') return;
  updatePageSub();
  replaceRoute(navHash('log', app._logView));
}

function initOnlineListeners() {
  window.addEventListener('online', async () => {
    state.offline = false;
    applySyncBusyState();
    if (getPendingSyncConflict() || _conflictRecovery.needsRefresh()) {
      renderHeaderStatus();
      return;
    }
    if (!isSignedIn()) {
      setSyncStatus(state.cacheLoaded ? 'cached' : '');
      return;
    }
    // Pull first: this device may be behind Drive.
    await syncInBackground();
    if (hasPendingChanges() && !getPendingSyncConflict()) scheduleUpload();
  });
  window.addEventListener('offline', () => {
    state.offline = true;
    setSyncStatus('offline');
    applySyncBusyState();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoResyncIfNeeded();
  });
  window.addEventListener('focus', () => autoResyncIfNeeded());
}

function initThemeListener() {
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
  idle(() => void loadCharts().catch(() => {}));
  onThemeChange(() => {
    refreshChartsTheme();
    renderAll();
  });
}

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
    account: getRememberedProfile(),
    connected: isSignedIn(),
    onSeeChanges: () => void showPendingChanges(),
  });
  window.setInterval(() => {
    if (app._syncStatus === 'ok' || hasEverGranted()) renderHeaderStatus();
  }, 60_000);
  onPendingChange(() => {
    renderHeaderStatus();
    document.dispatchEvent(new Event(SYNC_CHANGED));
  });
}

async function confirmSignOut(): Promise<void> {
  if (hasPendingChanges() && isSignedIn() && navigator.onLine) {
    cancelPendingUpload();
    await pushToCloud().catch(() => false);
  }
  if (hasPendingChanges()) {
    const ok = await confirmDialog({
      title: t.shell.signOutUnsynced.title,
      body: t.shell.signOutUnsynced.body,
      confirmLabel: t.shell.signOutUnsynced.confirm,
      danger: true,
    });
    if (!ok) return;
  }
  signOut();
}

function disconnectedStatus(status: SyncStatus): SyncStatus {
  if (isSignedIn() || !hasEverGranted() || isSyncBusy()) return status;
  if (status === 'offline' || status === 'loading' || status === 'syncing') return status;
  return hasPendingChanges() ? 'pending' : 'local';
}

function renderHeaderStatus(): void {
  app._headerMenu?.setConnected(isSignedIn());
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
      driveNewer: isDriveNewer(),
      signedIn: isSignedIn(),
      changes: hasPendingChanges() && hasSyncedCopy() && !getPendingSyncConflict(),
    }),
  );
}
async function showPendingChanges(): Promise<void> {
  const list = await listPendingChanges();
  if (!list) return;
  const rows = describeChanges(list.changes, list.before, list.after);
  const label = !navigator.onLine ? null : isSignedIn() ? t.compare.syncNow : t.sync.signInAndSync;
  if (await pendingChangesDialog(rows, label)) document.getElementById('sync-status')?.click();
}

function autoResyncIfNeeded(): void {
  // An earlier sync would make startup skip and finish without data.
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

function initAuth() {
  document.getElementById('btn-signin')?.addEventListener('click', () => void connectAndSync());
  document
    .getElementById('btn-signin-global')
    ?.addEventListener('click', () => void connectAndSync());
  document.getElementById('sync-status')?.addEventListener('click', () => {
    if (isSyncBusy()) return;
    if (document.getElementById('sync-status')?.dataset.action === 'newer')
      return void openNewerDrive();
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

  // No Google UI at boot: popups need a click.
  bootFromCache().then(async () => {
    try {
      if (isSignedIn()) {
        updateAuthUI(true);
        // The token can expire mid-session, and the renewal popup must open within the click.
        preloadGis();
        // A start from the cache reads no database, and the sync may not get far enough to.
        await loadPendingState().catch((err) => console.error('[boot] pending state:', err));
        await syncInBackground();
      } else if (hasEverGranted()) {
        preloadGis();
        await openLocalData();
        updateAuthUI(false);
      } else {
        updateAuthUI(false);
      }
    } finally {
      markAppReady();
    }
  });
}

function markAppReady(): void {
  announceRemovedAccount();
  document.documentElement.dataset.appReady = 'true';
  if (!state.cacheLoaded) renderAll();
}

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

export async function connectAndSync(
  opts: {
    auto?: boolean;
    next?: string;
    ownerOnly?: boolean;
    needsOwner?: ConnectRefusal['needsOwner'];
    onStop?: () => void;
  } = {},
): Promise<boolean> {
  if (app._connecting) return false;
  app._connecting = true;
  let cancelled = false;
  let signedIn = false;
  let verified = false;
  let stop: (value: false) => void = () => {};
  const stopped = new Promise<false>((resolve) => (stop = resolve));
  showSigninOverlay(() => {
    cancelled = true;
    setAuthStatus('');
    // An unchecked account could sync into the wrong Drive.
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
      setAuthStatus(t.shell.signin.signingIn, false, true);
      const popup = gisSignIn();
      // The popup can still complete after Cancel or timeout.
      void popup.then(
        () => {
          if (!cancelled) return;
          dropToken();
          updateAuthUI(false);
        },
        () => {},
      );
      const token = await withTimeout(popup, SIGNIN_TIMEOUT_MS);
      if (cancelled) return false;
      signedIn = true;
      setAuthStatus('');
      setSigninStage(t.shell.signin.checking);
      const accepted = await verifyAccount(token, () => cancelled, opts.ownerOnly, opts.needsOwner);
      if (cancelled) return false;
      verified = true;
      if (!accepted) {
        updateAuthUI(false);
        return false;
      }
      updateAuthUI(true);
      if (!cancelled) setSigninStage(t.shell.signin.loading);
      await whenSyncIdle();
      if (state.cacheLoaded) await syncInBackground({ userInitiated: !opts.auto });
      else await loadAllData();
      return true;
    } catch (err) {
      const msg = (err as Error).message;
      if (cancelled) return false;
      if (msg === 'popup_closed') {
        setAuthStatus(t.shell.signin.cancelled, true);
      } else if (msg === 'popup_failed_to_open') {
        setAuthStatus(t.shell.signin.blocked, true);
      } else if (msg === 'signin_timeout') {
        setAuthStatus(t.shell.signin.timedOut, true);
      } else {
        setAuthStatus(t.shell.signin.failed(msg), true);
      }
      if (hasEverGranted() && msg !== 'popup_closed') {
        notify(
          msg === 'popup_failed_to_open'
            ? t.shell.signin.blockedToast
            : t.shell.signin.connectFailed(shortSyncError(msg)),
          { variant: 'error', source: 'sync' },
        );
      }
      renderHeaderStatus();
      return false;
    }
  }
}

async function verifyAccount(
  token: string,
  cancelled: () => boolean,
  ownerOnly = false,
  needsOwner: ConnectRefusal['needsOwner'] = t.shell.signin.saveNeedsOwner,
): Promise<boolean> {
  const account = await fetchAccount(token);
  if (cancelled()) return false;
  if (!account) {
    dropToken();
    throw new Error(t.shell.signin.accountUnchecked);
  }
  const { email } = account;
  const owner = getDataOwner();
  if (owner && owner.toLowerCase() !== email.toLowerCase()) {
    // Switching reloads the app, which would throw away what is being saved.
    if (!ownerOnly) return switchAccount(owner, account);
    dropToken();
    notify(needsOwner(owner), { variant: 'error', source: 'sync' });
    return false;
  }
  confirmAccount(email);
  rememberAccount(account);
  app._headerMenu?.setAccount(account);
  return true;
}

const REMOVED_ACCOUNT_KEY = 'wt_removed_account';

/** Two accounts' data never mix: the old copy goes, and the reload starts clean. */
async function switchAccount(owner: string, account: Account): Promise<boolean> {
  const { email } = account;
  if (await hasPendingLocalChanges()) {
    hideSigninOverlay();
    // The export reads memory, which a signed-out start fills only from the cache.
    await refreshStateFromLocalDb();
    const ok = await confirmDialog({
      title: t.shell.signin.otherAccountTitle,
      body: t.shell.signin.otherAccountBody(owner, email),
      confirmLabel: t.shell.signin.removeAndContinue,
      danger: true,
      onExport: exportBackup,
    });
    if (!ok) {
      forgetToken();
      renderAll();
      return false;
    }
  }
  hideSigninOverlay();
  await whenSyncIdle();
  await removeDeviceData();
  confirmAccount(email);
  rememberAccount(account);
  sessionStorage.setItem(REMOVED_ACCOUNT_KEY, owner);
  await whenOverlayHistorySettled();
  location.reload();
  // Never resolves, so no pending action runs against the removed data.
  return new Promise<boolean>(() => {});
}

function announceRemovedAccount(): void {
  const owner = sessionStorage.getItem(REMOVED_ACCOUNT_KEY);
  if (!owner) return;
  sessionStorage.removeItem(REMOVED_ACCOUNT_KEY);
  notify(t.shell.signin.accountRemoved(owner), { source: 'sync' });
}

function updateAuthUI(signedIn: boolean) {
  const prompt = document.getElementById('auth-prompt');
  const content = document.getElementById('log-content');
  const signinGlobal = document.getElementById('btn-signin-global');
  const setUp = signedIn || hasEverGranted();
  app._headerMenu?.setSignedIn(setUp);
  app._headerMenu?.setAccount(getRememberedProfile());

  if (setUp) {
    prompt?.style.setProperty('display', 'none');
    content?.style.setProperty('display', 'block');
    signinGlobal?.toggleAttribute('hidden', true);
    setAuthStatus('');
  } else {
    if (state.cacheLoaded) {
      prompt?.style.setProperty('display', 'none');
      content?.style.setProperty('display', 'block');
      signinGlobal?.toggleAttribute('hidden', false);
      setAuthStatus('');
    } else {
      prompt?.style.setProperty('display', 'block');
      content?.style.setProperty('display', 'none');
      signinGlobal?.toggleAttribute('hidden', false);
      setAuthStatus(t.shell.signin.notSignedIn);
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
  const screenMsg = document.getElementById('signin-screen-msg');
  if (screenMsg) screenMsg.textContent = msg === t.shell.signin.notSignedIn ? '' : msg;
  el.classList.toggle('auth-status-busy', isBusy);
  el.style.color = isErr ? 'var(--neg)' : 'var(--ink-2)';
}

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

async function syncInBackground({ userInitiated = false } = {}) {
  if (isTakenOver() || isSyncBusy()) return;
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
  let forceRender = false;
  try {
    forceRender = await pullFromCloud();
    if (await hasPendingLocalChanges()) {
      cancelPendingUpload();
      if (!(await pushToCloud())) throw new Error(getSyncError() || t.sync.didNotComplete);
    }
    setSyncStatus('refreshing');

    await loadConfig();
    if (forceRender) forgetPlanningSettings();
    if (restoreCollapseFromSettings()) forceRender = true;
    const [snaps, txs, meta] = await Promise.all([
      loadSnapshots(),
      loadTransactions(),
      loadImportMeta(),
    ]);

    state.snaps = snaps;
    state.txs = txs;
    state.importMeta = meta;

    state.pd = await computeAggregatesWithCache(txs);

    registerConfigListener();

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
    void flushPoints();
  } catch (err) {
    if (err instanceof NeedsAuthError) {
      updateAuthUI(false);
      setSyncStatus('');
    } else if (isNetworkError((err as Error).message)) {
      showNetworkFailure((err as Error).message);
      if (userInitiated) notify(t.sync.toast.noConnection, { source: 'sync' });
    } else if (!handleSyncConflict(err)) {
      setSyncStatus('error', (err as Error).message);
      if (userInitiated) {
        notify(t.sync.toast.failed(shortSyncError((err as Error).message)), {
          variant: 'error',
          source: 'sync',
        });
      }
    }
    if (!state.cacheLoaded) {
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

function showNetworkFailure(message: string): void {
  if (navigator.onLine && networkRetry.exhausted()) setSyncStatus('error', message);
  else setSyncStatus('offline');
  networkRetry.schedule();
}

function isNetworkError(message: string): boolean {
  return /failed to fetch|load failed|networkerror/i.test(message);
}

async function computeAggregatesWithCache(txs: Transaction[]): Promise<PortfolioData | null> {
  if (!txs.length) return null;

  const method = getCostBasisMethod();
  const holdings = getHoldings();
  const currentHash = computeInputsHash(txs, method, holdingsSignature(holdings));

  const storedHash = await getInputsHash();
  if (storedHash === currentHash) {
    const cached = await getCachedAggregates();
    if (cached) return cached;
  }

  const pd = computePD(txs, { method });

  await Promise.all([setCachedAggregates(pd), setInputsHash(currentHash)]);

  return pd;
}

/** Returns why the load failed, if it did. */
async function loadAllData(opts: { clearCaches?: boolean } = {}): Promise<string | undefined> {
  app._initialLoad = !state.cacheLoaded;
  setSyncStatus('loading');
  setSyncing(true);
  try {
    await pullFromCloud();
    if (await hasPendingLocalChanges()) {
      cancelPendingUpload();
      if (!(await pushToCloud())) throw new Error(getSyncError() || t.sync.didNotComplete);
    }

    setSyncStatus('refreshing');
    await refreshStateFromLocalDb(opts);
    registerConfigListener();
    await backupCollapseToSettings();
    settleSyncStatus();
    void flushPoints();
  } catch (err) {
    if (err instanceof NeedsAuthError) {
      updateAuthUI(false);
      setSyncStatus('');
      return t.misc.connectFirst;
    }
    if (handleSyncConflict(err)) return t.settings.resolveFirst;
    const { message } = err as Error;
    setSyncStatus('error', message);
    return message;
  } finally {
    app._initialLoad = false;
    setSyncing(false);
    app._lastSyncAt = Date.now();
    renderAll();
  }
}

export function registerConfigListener(): void {
  onConfigChange(async (changed) => {
    if (changed === 'accounts') {
      await refreshStateFromLocalDb({ requireCache: true });
      renderAll(changed);
      return;
    }
    if (state.txs.length) {
      state.pd = await computeAggregatesWithCache(state.txs);
    }
    const cached = await setCachedConfig({
      accounts: getAccounts(),
      holdings: getHoldings(),
      settings: getSettings(),
    });
    if (!cached) showCacheWriteWarning();
    renderAll(changed);
  });
}

async function forceFullResync() {
  if (!allowSyncWrite()) return;
  // Caches are rebuilt only after the download, so a failure keeps what is on screen.
  const failure = await loadAllData({ clearCaches: true });
  if (failure) throw new Error(failure);
}
registerBridge({ forceFullResync });

function updatePageSub(): void {
  const el = document.getElementById('page-sub');
  if (el) el.textContent = pageSubText(app._activeSection || 'networth');
}

function pageSubText(section: string): string {
  const first = state.snaps[0];
  const latest = state.snaps[state.snaps.length - 1];
  if (section === 'settings') return SETTINGS_TABS.find((t) => t.view === getSettingsView())!.desc;
  if (section === 'networth' || section === 'analytics' || section === 'log') {
    if (isDataPending()) return '';
  }
  if (section === 'networth') {
    if (!latest) return t.shell.pageSub.noSnapshots;
    const missing =
      latest.date < currentMonth() ? monthsBetween(latest.date, currentMonth()) - 1 : 0;
    return missing >= 2
      ? t.shell.pageSub.monthsOld(fmtMon(latest.date), missing)
      : t.shell.pageSub.netWorthAt(fmtMon(latest.date));
  }
  if (section === 'analytics')
    return latest
      ? t.shell.pageSub.range(fmtMon(first.date), fmtMon(latest.date))
      : t.shell.pageSub.noSnapshots;
  if (section === 'log') {
    if (document.getElementById('balance-card')?.hidden === false)
      return (
        document.getElementById('snap-latest-meta')?.textContent || t.shell.pageSub.noSnapshots
      );
    const dates = state.txs.map((tx) => tx.date).sort();
    return dates.length
      ? t.shell.pageSub.range(fmtDay(dates[0]), fmtDay(dates[dates.length - 1]))
      : t.shell.pageSub.noTransactions;
  }
  // Boot can call this before module constants exist.
  const portfolio: Record<string, string> = {
    holdings: t.shell.pageSub.holdings,
    contributions: t.shell.pageSub.contributions,
    dividends: t.shell.pageSub.dividends,
  };
  return portfolio[app._portfolioSubview] ?? '';
}

for (const type of ['click', 'keyup'])
  document.addEventListener(type, (event) => {
    if ((event.target as Element).closest?.('[data-settings-view]')) setTimeout(updatePageSub);
  });

function updateSub() {
  const parts = [];
  if (state.importMeta?.last_import && state.txs.length) {
    parts.push(t.shell.headerImported(formatDay(state.importMeta.last_import)));
  }
  if (state.snaps.length > 0) {
    const latest = fmtMon(state.snaps[state.snaps.length - 1].date);
    parts.push(t.shell.headerSnapshots(state.snaps.length, latest));
  }
  const el = document.getElementById('app-sub');
  if (el) el.textContent = parts.length > 0 ? parts.join(' · ') : t.shell.appSubtitle;
}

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

function valuation() {
  const { through, later, month } = throughLatestSnapshot(state.txs, state.snaps);
  if (!later) return { pd: state.pd, note: '' };
  return {
    pd: computePD(through, { method: getCostBasisMethod() }),
    note: t.shell.laterTransactions(later, fmtMon(month!)),
  };
}

function drawAnalytics(): void {
  const { pd, note } = valuation();
  renderAnalytics(pd, state.snaps, state.txs, note);
}

function isDataPending(): boolean {
  return !state.cacheLoaded && !document.documentElement.dataset.appReady;
}

function renderPortfolioSubview(sub: string): void {
  if (isDataPending()) return;
  if (sub === 'holdings') {
    const { pd, note } = valuation();
    renderPortfolio(pd, state.snaps, note);
  } else if (sub === 'contributions') {
    const { month } = throughLatestSnapshot(state.txs, state.snaps);
    const lastBuy = state.pd?.months.at(-1);
    renderDCA(state.pd, month && lastBuy && lastBuy > month ? fmtMon(month) : '');
  } else if (sub === 'dividends') renderDividends(state.pd, state.txs);
}

function renderSection(id: string, changed?: ConfigChangeKind): void {
  if (isInitialLoad()) {
    const section = document.getElementById(id);
    if (section && !section.querySelector('.section-loading')) {
      const overlay = document.createElement('div');
      overlay.className = 'section-loading';
      overlay.innerHTML = `<span class="spinner"></span> ${t.shell.loading}`;
      overlay.style.cssText =
        'display:flex;align-items:center;gap:0.5rem;padding:2rem 1rem;font-size:13px;color:var(--ink-2)';
      section.prepend(overlay);
    }
    return;
  }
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
            placeholder.innerHTML = `<span class="spinner"></span> ${t.shell.computing}`;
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
      msg.textContent = t.shell.renderError;
      section.prepend(msg);
    }
  }
}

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

function renderAllIfChanged(force = false): void {
  if (
    force ||
    app._renderedSignature === null ||
    currentRenderSignature() !== app._renderedSignature
  ) {
    renderAll();
    return;
  }
  renderSetupBanner();
  applyReadOnlyMode();
  refreshAttention();
}

export function renderAll(changed?: ConfigChangeKind) {
  app._renderedSignature = isInitialLoad() ? null : currentRenderSignature();
  updateSub();
  renderSetupBanner();
  _dirty.clear();
  for (const s of ALL_SECTIONS) _dirty.add(s);
  _dirty.delete(app._activeSection);
  renderSection(app._activeSection, changed);
  updatePageSub();
  applyReadOnlyMode();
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

export function showCacheWriteWarning(): void {
  if (document.getElementById('cache-warn-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'cache-warn-banner';
  banner.className = 'status-bar status-warn cache-warn-banner';
  banner.innerHTML = `${t.shell.cacheWarning}<button class="cache-warn-dismiss" aria-label="${t.common.dismiss}">${X_ICON}</button>`;
  banner.querySelector('button')?.addEventListener('click', () => banner.remove());
  const main = document.querySelector('main') || document.body;
  main.prepend(banner);
}
