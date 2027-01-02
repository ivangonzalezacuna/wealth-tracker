import { keepPoint } from '../sync/restorePoints';
import {
  loadAccounts as dbLoadAccounts,
  saveAccounts as dbSaveAccounts,
  loadHoldings as dbLoadHoldings,
  saveHoldings as dbSaveHoldings,
  loadSettings as dbLoadSettings,
  setSetting as dbSetSetting,
  replaceAllSettings as dbReplaceAllSettings,
  logConfigChanges,
  saveAccountConfiguration,
  addDeviceOnlyKeys,
} from '../db';
import { scheduleUpload } from '../sync/engine';
import { isSignedIn } from '../auth/google';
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
import { isAccumulating } from '../model/holdingKinds';
import { configureFxService } from '../services/fxRateService';
import { UI_ONLY_SETTINGS } from '../renderSignature';
import { diffAccounts, diffHoldings, diffSettings } from '../model/configChanges';
import { parseAlertSettings } from '../model/alerts';
import { parseGoals } from '../model/goals';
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

let _accounts: Account[] = [];
let _holdings: Holding[] = [];
let _settings: Settings = {};
let _loaded = false;
export type ConfigChangeKind = 'accounts' | 'holdings' | 'settings';
let _onChange: ((changed: ConfigChangeKind) => void | Promise<void>) | null = null;
let _warnedReservedAccountPrefix = false;

export function getAccounts(): Account[] {
  return _accounts;
}
export function getHoldings(): Holding[] {
  return _holdings;
}
export function getSettings(): Settings {
  return _settings;
}

function applyFxServiceConfig(): void {
  configureFxService({ enabled: _settings.fx_integration_enabled !== '0' });
}

export function getNumberSetting(key: string, defaultVal: number): number {
  const n = parseFloat((_settings[key] ?? '').toString().trim());
  return Number.isFinite(n) ? n : defaultVal;
}

export function isConfigLoaded(): boolean {
  return _loaded;
}

export function getACCTS(): AccountEntry[] {
  return _accounts.map((a) => ({
    key: a.id || a.key || '',
    label: a.label || `${a.moneyType} · ${a.institution}`,
    color: a.color || '',
  }));
}

export function getISINMap(): Record<string, string> {
  return Object.fromEntries(_holdings.map((h) => [h.isin, h.shortName]));
}

export function getMETA(): Record<string, HoldingMeta> {
  return Object.fromEntries(
    _holdings.map((h) => [
      h.isin,
      {
        color: h.color,
        acc: isAccumulating(h),
        active: h.active,
      },
    ]),
  );
}

export function getISIN_ORDER(): string[] {
  return _holdings.map((h) => h.isin);
}

export function getContributionBudgetAmount(): number {
  const raw = (_settings.monthly_contrib_budget || '').trim();
  const n = parseFloat(raw);
  return isNaN(n) || n <= 0 ? 0 : n;
}

export function getContributionInterval(): ContribInterval {
  const raw = (_settings.contribution_interval || '').toLowerCase().trim();
  if (raw === 'weekly' || raw === 'biweekly' || raw === 'monthly' || raw === 'quarterly') {
    return raw as ContribInterval;
  }
  return 'monthly';
}

export function getMonthlyContribBudget(): number {
  const amount = getContributionBudgetAmount();
  const interval = getContributionInterval();
  return (amount * INTERVAL_PER_YEAR[interval]) / 12;
}

export function getCalibrationInterval(): ContribInterval {
  const raw = (_settings.calibration_interval || '').toLowerCase().trim();
  if (raw === 'weekly' || raw === 'biweekly' || raw === 'monthly' || raw === 'quarterly') {
    return raw as ContribInterval;
  }
  return 'monthly';
}

export function getCostBasisMethod(): 'fifo' | 'avgco' | 'lifo' | 'hifo' {
  const v = (_settings.costBasisMethod || '').toLowerCase();
  return v === 'fifo' || v === 'lifo' || v === 'hifo' ? v : 'avgco';
}

const GOALS_KEY = 'goals';

export function getGoals(): NamedGoal[] {
  return parseGoals(_settings[GOALS_KEY] || '');
}

const ALERTS_KEY = 'alerts';

export function getAlertSettings(): AlertSettings {
  return parseAlertSettings(_settings[ALERTS_KEY] || '');
}

export function onConfigChange(fn: (changed: ConfigChangeKind) => void | Promise<void>): void {
  _onChange = fn;
}

export function hydrateConfigFromCache(cfg: CachedConfig): void {
  _accounts = cfg.accounts || [];
  _holdings = cfg.holdings || [];
  _settings = cfg.settings || {};
  _loaded = true;
  applyFxServiceConfig();
}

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

  void flushPendingRetiredIds();
}

const accountId = (a: Account) => a.id || a.key;

async function keepIfRemoved<T>(
  reason: 'account' | 'holding',
  before: T[],
  after: T[],
  id: (item: T) => unknown,
): Promise<void> {
  const kept = new Set(after.map(id));
  if (before.some((item) => !kept.has(id(item)))) await keepPoint(reason);
}

export async function setAccounts(accounts: Account[]): Promise<void> {
  const previous = _accounts;
  _accounts = accounts;
  try {
    const stored = await dbLoadAccounts();
    const changes = diffAccounts(stored, accounts);
    await keepIfRemoved('account', stored, accounts, accountId);
    await dbSaveAccounts(accounts);
    await logConfigChanges(changes);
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
  const stored = await dbLoadAccounts();
  const changes = [...diffAccounts(stored, accounts), ...diffSettings(_settings, settingsPatch)];
  await keepIfRemoved('account', stored, accounts, accountId);
  await saveAccountConfiguration(accounts, settingsPatch, changes);
  _accounts = accounts;
  _settings = { ..._settings, ...settingsPatch };
  scheduleUpload();
  await _onChange?.('accounts');
}

export async function setHoldings(holdings: Holding[]): Promise<void> {
  const previous = _holdings;
  _holdings = holdings;
  try {
    const stored = await dbLoadHoldings();
    const changes = diffHoldings(stored, holdings);
    await keepIfRemoved('holding', stored, holdings, (h) => h.isin);
    await dbSaveHoldings(holdings);
    await logConfigChanges(changes);
    scheduleUpload();
    if (_onChange) _onChange('holdings');
  } catch (err) {
    _holdings = previous;
    throw err;
  }
}

/** Device-only inputs: not marked unsent, so a newer Drive copy may replace them. */
function staysOnDevice(keys: string[]): boolean {
  return !isSignedIn() && keys.every((k) => k.startsWith('dd_') || k === 'nw_inflation_rate');
}

async function queueUpload(keys: string[]): Promise<void> {
  if (staysOnDevice(keys)) await addDeviceOnlyKeys(keys);
  else scheduleUpload();
}

export async function setSetting(
  key: string,
  value: string,
  { log = true }: { log?: boolean } = {},
): Promise<void> {
  const previous = { ..._settings };
  _settings[key] = value;
  const uiOnly = UI_ONLY_SETTINGS.has(key);
  try {
    await dbSetSetting(key, value);
    if (log) await logConfigChanges(diffSettings(previous, { [key]: value }));
    if (key === 'fx_integration_enabled') applyFxServiceConfig();
    if (!uiOnly) {
      await queueUpload([key]);
      _onChange?.('settings');
    }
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
    await logConfigChanges(diffSettings(previous, settings));
    if ('fx_integration_enabled' in settings) applyFxServiceConfig();
    await queueUpload(Object.keys(settings));
    if (_onChange) _onChange('settings');
  } catch (err) {
    _settings = previous;
    throw err;
  }
}

async function persistSettings(): Promise<void> {
  await dbReplaceAllSettings(_settings);
}

const RETIRED_IDS_KEY = 'retired_account_ids';

// localStorage, since the Settings write path may be what failed.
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
  } catch {}
}

export function clearPendingRetiredIds(): void {
  setPendingRetiredIds([]);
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

/** Retired ids are never reused: a new account would inherit old snapshot data. */
export async function retireAccountIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const existing = new Set(getRetiredAccountIds());
  for (const id of ids) if (id) existing.add(id);
  await setSetting(RETIRED_IDS_KEY, JSON.stringify([...existing]));
}

/** On failure the ids queue in localStorage and still count as taken. */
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

export async function flushPendingRetiredIds(): Promise<void> {
  const pending = getPendingRetiredIds();
  if (!pending.length) return;
  try {
    await retireAccountIds(pending);
    setPendingRetiredIds([]);
  } catch {}
}
