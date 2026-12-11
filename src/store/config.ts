/** Runtime config store - loads Accounts, Holdings, and Settings from local SQLite DB. */

import {
  loadAccounts as dbLoadAccounts,
  saveAccounts as dbSaveAccounts,
  loadHoldings as dbLoadHoldings,
  saveHoldings as dbSaveHoldings,
  loadSettings as dbLoadSettings,
  setSetting as dbSetSetting,
  replaceAllSettings as dbReplaceAllSettings,
  logConfigChange,
  saveAccountConfiguration,
} from '../db';
import { scheduleUpload } from '../sync/engine';
import type {
  Account,
  Holding,
  Settings,
  ContribInterval,
  NamedGoal,
  AlertSettings,
} from '../types';
import { INTERVAL_PER_YEAR } from '../model/contributions';
import type { CachedConfig } from '../cache/db';
import { configureFxService } from '../services/fxRateService';
import { UI_ONLY_SETTINGS } from '../renderSignature';
import {
  SNAPSHOT_MAPPINGS_KEY,
  updateSnapshotMapping,
  type SnapshotMapping,
} from '../import/snapshotMapping';

export async function saveSnapshotMapping(type: string, mapping: SnapshotMapping): Promise<void> {
  await setSettings({
    [SNAPSHOT_MAPPINGS_KEY]: updateSnapshotMapping(
      _settings[SNAPSHOT_MAPPINGS_KEY],
      type,
      mapping,
      _accounts,
    ),
  });
}

interface HoldingMeta {
  color: string;
  acc: boolean;
  active: boolean;
}

interface AccountEntry {
  key: string;
  label: string;
  color: string;
}

// ── In-memory state ──────────────────────────────────────
let _accounts: Account[] = [];
let _holdings: Holding[] = [];
let _settings: Settings = {};
let _loaded = false;
export type ConfigChangeKind = 'accounts' | 'holdings' | 'settings';
let _onChange: ((changed: ConfigChangeKind) => void | Promise<void>) | null = null;
let _warnedReservedAccountPrefix = false;

// ── Public accessors (read at render time) ───────────────

export function getAccounts(): Account[] {
  return _accounts;
}
export function getHoldings(): Holding[] {
  return _holdings;
}
export function getSettings(): Settings {
  return _settings;
}

/**
 * Sync the FX integration enabled/disabled state from settings to the service.
 * Called after any settings change and on initial load.
 * The fx_integration_enabled setting defaults to enabled when absent.
 */
function applyFxServiceConfig(): void {
  configureFxService({ enabled: _settings.fx_integration_enabled !== '0' });
}

/**
 * Read a settings key as a finite number.
 * Returns `defaultVal` when the key is absent, empty, or non-numeric.
 */
export function getNumberSetting(key: string, defaultVal: number): number {
  const n = parseFloat((_settings[key] ?? '').toString().trim());
  return Number.isFinite(n) ? n : defaultVal;
}

export function isConfigLoaded(): boolean {
  return _loaded;
}

/** Map accounts to the {key,label,color} shape used by chart legends. */
export function getACCTS(): AccountEntry[] {
  return _accounts.map((a) => ({
    key: a.id || a.key || '',
    label: a.label || `${a.moneyType} · ${a.institution}`,
    color: a.color || '',
  }));
}

/** Get ISIN → shortName map from holdings. */
export function getISINMap(): Record<string, string> {
  return Object.fromEntries(_holdings.map((h) => [h.isin, h.shortName]));
}

/** Get ISIN → metadata map from holdings. */
export function getMETA(): Record<string, HoldingMeta> {
  return Object.fromEntries(
    _holdings.map((h) => [
      h.isin,
      {
        color: h.color,
        acc: h.acc,
        active: h.active,
      },
    ]),
  );
}

/** Get ISINs in display order. */
export function getISIN_ORDER(): string[] {
  return _holdings.map((h) => h.isin);
}

/** Computed: global monthly contribution budget from settings (in EUR). */
export function getContributionBudgetAmount(): number {
  const raw = (_settings.monthly_contrib_budget || '').trim();
  const n = parseFloat(raw);
  return isNaN(n) || n <= 0 ? 0 : n;
}

/** Computed: global contribution cadence from settings (default 'monthly'). */
export function getContributionInterval(): ContribInterval {
  const raw = (_settings.contribution_interval || '').toLowerCase().trim();
  if (raw === 'weekly' || raw === 'biweekly' || raw === 'monthly' || raw === 'quarterly') {
    return raw as ContribInterval;
  }
  return 'monthly';
}

/** Computed: global contribution budget normalized to a monthly amount in EUR. */
export function getMonthlyContribBudget(): number {
  const amount = getContributionBudgetAmount();
  const interval = getContributionInterval();
  return (amount * INTERVAL_PER_YEAR[interval]) / 12;
}

/** Computed: global calibration interval from settings (default 'monthly'). */
export function getCalibrationInterval(): ContribInterval {
  const raw = (_settings.calibration_interval || '').toLowerCase().trim();
  if (raw === 'weekly' || raw === 'biweekly' || raw === 'monthly' || raw === 'quarterly') {
    return raw as ContribInterval;
  }
  return 'monthly';
}

/** Computed: cost basis method from settings. */
export function getCostBasisMethod(): 'fifo' | 'avgco' | 'lifo' | 'hifo' {
  const v = (_settings.costBasisMethod || '').toLowerCase();
  return v === 'fifo' || v === 'lifo' || v === 'hifo' ? v : 'avgco';
}

const GOALS_KEY = 'goals';

/** Get the list of named goals. Migrates legacy single-goal settings on first call. */
export function getGoals(): NamedGoal[] {
  const raw = (_settings[GOALS_KEY] || '').trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as NamedGoal[];
    } catch {
      // fall through
    }
  }
  // Migrate legacy single goal if present
  const legacyNW = (_settings.targetNetWorth || '').trim();
  const legacyDate = (_settings.targetDate || '').trim();
  if (legacyNW) {
    return [{ label: 'Goal', targetNetWorth: legacyNW, targetDate: legacyDate }];
  }
  return [];
}

const ALERTS_KEY = 'alerts';
const DEFAULT_DRIFT_THRESHOLD = 5;

/** Get alert settings with defaults. */
export function getAlertSettings(): AlertSettings {
  const raw = (_settings[ALERTS_KEY] || '').trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return {
          driftThresholdPct:
            typeof parsed.driftThresholdPct === 'number'
              ? parsed.driftThresholdPct
              : DEFAULT_DRIFT_THRESHOLD,
        };
      }
    } catch {
      // fall through
    }
  }
  return { driftThresholdPct: DEFAULT_DRIFT_THRESHOLD };
}

// ── Register re-render callback ──────────────────────────
export function onConfigChange(fn: (changed: ConfigChangeKind) => void | Promise<void>): void {
  _onChange = fn;
}

// ── Cache hydration (offline/read-only boot) ─────────────
/** Populate the store from a cached IndexedDB snapshot (offline/read-only boot). */
export function hydrateConfigFromCache(cfg: CachedConfig): void {
  _accounts = cfg.accounts || [];
  _holdings = cfg.holdings || [];
  _settings = cfg.settings || {};
  _loaded = true;
  applyFxServiceConfig();
}

// ── Load config from SQLite ──────────────────────────────

export async function loadConfig(): Promise<void> {
  _accounts = await dbLoadAccounts();
  _holdings = await dbLoadHoldings();
  _settings = await dbLoadSettings();
  if (!_warnedReservedAccountPrefix && _accounts.some((a) => (a.id || '').startsWith('etf_'))) {
    _warnedReservedAccountPrefix = true;
    console.warn(
      '[wealth-tracker] One or more account IDs start with "etf_" which is now reserved. Rename those IDs in Settings > Accounts.',
    );
  }

  _loaded = true;

  applyFxServiceConfig();

  // Flush any pending retired account IDs
  void flushPendingRetiredIds();
}

// ── Persist updates ──────────────────────────────────────

export async function setAccounts(accounts: Account[]): Promise<void> {
  const previous = _accounts;
  _accounts = accounts;
  try {
    await dbSaveAccounts(accounts);
    await logConfigChange('Accounts', `updated ${accounts.length} accounts`);
    scheduleUpload();
    if (_onChange) _onChange('accounts');
  } catch (err) {
    _accounts = previous;
    throw err;
  }
}
export async function saveAccountLifecycle(
  accounts: Account[],
  settingsPatch: Record<string, string>,
): Promise<void> {
  await saveAccountConfiguration(accounts, settingsPatch);
  _accounts = accounts;
  _settings = { ..._settings, ...settingsPatch };
  scheduleUpload();
  await _onChange?.('accounts');
}

export async function setHoldings(holdings: Holding[]): Promise<void> {
  const previous = _holdings;
  _holdings = holdings;
  try {
    await dbSaveHoldings(holdings);
    await logConfigChange('Holdings', `updated ${holdings.length} holdings`);
    scheduleUpload();
    if (_onChange) _onChange('holdings');
  } catch (err) {
    _holdings = previous;
    throw err;
  }
}

export async function setSetting(key: string, value: string): Promise<void> {
  const previous = { ..._settings };
  _settings[key] = value;
  // UI-only keys (collapse state backup) change nothing on screen: no audit entry, no re-render.
  const uiOnly = UI_ONLY_SETTINGS.has(key);
  try {
    await dbSetSetting(key, value);
    // Integration-toggle settings are kept out of the config history audit log.
    if (key !== 'fx_integration_enabled' && !uiOnly) {
      await logConfigChange('Settings', `${key} = ${value}`);
    }
    if (key === 'fx_integration_enabled') applyFxServiceConfig();
    scheduleUpload();
    if (_onChange && !uiOnly) _onChange('settings');
  } catch (err) {
    _settings = previous;
    throw err;
  }
}

export async function setSettings(
  settings: Record<string, string | null | undefined>,
): Promise<void> {
  const previous = { ..._settings };
  for (const [k, v] of Object.entries(settings)) {
    if (v === null || v === undefined) {
      delete _settings[k];
    } else {
      _settings[k] = v;
    }
  }
  try {
    await persistSettings();
    await logConfigChange('Settings', `updated ${Object.keys(settings).join(', ')}`);
    if ('fx_integration_enabled' in settings) applyFxServiceConfig();
    scheduleUpload();
    if (_onChange) _onChange('settings');
  } catch (err) {
    _settings = previous;
    throw err;
  }
}

async function persistSettings(): Promise<void> {
  await dbReplaceAllSettings(_settings);
}

// ── Retired account IDs ──────────────────────────────────

const RETIRED_IDS_KEY = 'retired_account_ids';

// localStorage-only queue for ids whose retireAccountIds() DB write
// failed after the account was already removed locally (setAccounts
// succeeded). Kept outside the DB-backed Settings store on purpose:
// the whole point is to survive a moment where that store's write path
// is failing. Merged into getRetiredAccountIds() so a pending id is
// treated as taken immediately, even before it reaches the DB.
const PENDING_RETIRED_IDS_KEY = 'wt_pending_retired_ids';

function getPendingRetiredIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_RETIRED_IDS_KEY) || '[]');
  } catch {
    return [];
  }
}

function setPendingRetiredIds(ids: string[]): void {
  try {
    localStorage.setItem(PENDING_RETIRED_IDS_KEY, JSON.stringify(ids));
  } catch {
    /* quota - best effort only, flushPendingRetiredIds retries next time */
  }
}

export function getRetiredAccountIds(): string[] {
  let persisted: string[];
  try {
    persisted = JSON.parse(_settings[RETIRED_IDS_KEY] || '[]');
  } catch {
    persisted = [];
  }
  return [...new Set([...persisted, ...getPendingRetiredIds()])];
}

/** Called once per deleted account from Settings, so no future account can
 *  reuse (and inherit the Snapshots column of) a retired id. Throws on
 *  failure - callers that must never lose the id on a failed write should
 *  use retireAccountIdsSafely instead. */
export async function retireAccountIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const existing = new Set(getRetiredAccountIds());
  for (const id of ids) if (id) existing.add(id);
  await setSetting(RETIRED_IDS_KEY, JSON.stringify([...existing]));
}

/** Retire ids without ever losing them to a failed write. If the DB
 *  write fails (e.g. error mid-write), the
 *  ids are queued in localStorage instead of being dropped - they still
 *  count as "taken" via getRetiredAccountIds() immediately, and the queue
 *  is flushed opportunistically by flushPendingRetiredIds(). Returns false
 *  (never throws) when the id had to be queued instead of persisted. */
export async function retireAccountIdsSafely(ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  try {
    await retireAccountIds(ids);
    return true;
  } catch {
    const queued = new Set([...getPendingRetiredIds(), ...ids]);
    setPendingRetiredIds([...queued]);
    return false;
  }
}

/** Best-effort retry of any ids queued by retireAccountIdsSafely. Never
 *  throws. Safe to call opportunistically (on load, after any successful
 *  settings write) - a no-op when the queue is empty. */
export async function flushPendingRetiredIds(): Promise<void> {
  const pending = getPendingRetiredIds();
  if (!pending.length) return;
  try {
    await retireAccountIds(pending);
    setPendingRetiredIds([]);
  } catch {
    // Still failing - leave queued, getRetiredAccountIds() still protects
    // against reuse in the meantime.
  }
}
