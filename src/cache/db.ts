/** IndexedDB cache for offline-first boot. CACHE_VERSION mismatch forces full resync. */

import { createStore, get, set, clear } from 'idb-keyval';
import type { Transaction, Snapshot, PortfolioData, Settings } from '../types';
import type { Account, Holding } from '../types';
import { isAccumulating } from '../model/holdingKinds';

export const CACHE_VERSION = 4;

const cacheStore = createStore('wealth-tracker-cache', 'kv-store');

// IndexedDB (Chrome's LevelDB backend) grows its on-disk log on every put(),
// even when the value is identical. Tracking lightweight fingerprints and
// skipping redundant writes prevents ~100KB/refresh storage bloat.
const _lastWritten = new Map<string, string>();

/** Compute a cheap fingerprint for dedup (not cryptographic). */
function _fingerprint(value: unknown): string {
  // Hash the whole value: nested changes (monthly totals, a middle row) must be detected.
  const s =
    JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) ?? 'undefined';
  // djb2-style: cheap, deterministic, good enough for cache dedup.
  let hash = 5381;
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) + hash + s.charCodeAt(i)) >>> 0;
  return `${s.length}:${hash}`;
}

/** set() wrapper that skips the write if the fingerprint hasn't changed. */
async function setIfChanged(key: string, value: unknown): Promise<void> {
  const fp = _fingerprint(value);
  if (_lastWritten.get(key) === fp) return;
  await set(key, value, cacheStore);
  _lastWritten.set(key, fp);
}

const KEYS = {
  CONFIG_ACCOUNTS: 'config:accounts',
  CONFIG_HOLDINGS: 'config:holdings',
  CONFIG_SETTINGS: 'config:settings',
  SNAPSHOTS: 'snapshots',
  TRANSACTIONS: 'transactions',
  AGGREGATES: 'aggregates',
  IMPORT_META: 'importMeta',
  SCHEMA_VERSION: 'meta:schemaVersion',
  INPUTS_HASH: 'meta:inputsHash',
  UI_COLLAPSE_STATE: 'ui:collapseState',
} as const;

export interface CachedConfig {
  accounts: Account[];
  holdings: Holding[];
  settings: Settings;
}

/**
 * Check if the cache is valid (schema version matches).
 * Returns false if cache should be treated as empty.
 */
export async function isCacheValid(): Promise<boolean> {
  try {
    const version = await get<number>(KEYS.SCHEMA_VERSION, cacheStore);
    if (version === CACHE_VERSION) {
      _lastWritten.set(KEYS.SCHEMA_VERSION, _fingerprint(version));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function getCachedConfig(): Promise<CachedConfig | null> {
  try {
    if (!(await isCacheValid())) return null;
    const [accounts, holdings, settings] = await Promise.all([
      get<Account[]>(KEYS.CONFIG_ACCOUNTS, cacheStore),
      get<Holding[]>(KEYS.CONFIG_HOLDINGS, cacheStore),
      get<Settings>(KEYS.CONFIG_SETTINGS, cacheStore),
    ]);
    if (!accounts || !holdings || !settings) return null;
    // Seed fingerprints so subsequent writes of the same data are skipped
    _lastWritten.set(KEYS.CONFIG_ACCOUNTS, _fingerprint(accounts));
    _lastWritten.set(KEYS.CONFIG_HOLDINGS, _fingerprint(holdings));
    _lastWritten.set(KEYS.CONFIG_SETTINGS, _fingerprint(settings));
    return { accounts, holdings, settings };
  } catch {
    return null;
  }
}

export async function setCachedConfig(config: CachedConfig): Promise<boolean> {
  try {
    await Promise.all([
      setIfChanged(KEYS.CONFIG_ACCOUNTS, config.accounts),
      setIfChanged(KEYS.CONFIG_HOLDINGS, config.holdings),
      setIfChanged(KEYS.CONFIG_SETTINGS, config.settings),
      setIfChanged(KEYS.SCHEMA_VERSION, CACHE_VERSION),
    ]);
    return true;
  } catch {
    // Quota or other IDB error - degrade gracefully
    return false;
  }
}

export async function getCachedSnapshots(): Promise<Snapshot[] | null> {
  try {
    if (!(await isCacheValid())) return null;
    const val = await get<Snapshot[]>(KEYS.SNAPSHOTS, cacheStore);
    if (val) _lastWritten.set(KEYS.SNAPSHOTS, _fingerprint(val));
    return val ?? null;
  } catch {
    return null;
  }
}

export async function setCachedSnapshots(snaps: Snapshot[]): Promise<boolean> {
  try {
    await setIfChanged(KEYS.SNAPSHOTS, snaps);
    return true;
  } catch {
    /* degrade */
    return false;
  }
}

export async function getCachedTransactions(): Promise<Transaction[] | null> {
  try {
    if (!(await isCacheValid())) return null;
    const val = await get<Transaction[]>(KEYS.TRANSACTIONS, cacheStore);
    if (val) _lastWritten.set(KEYS.TRANSACTIONS, _fingerprint(val));
    return val ?? null;
  } catch {
    return null;
  }
}

export async function setCachedTransactions(txs: Transaction[]): Promise<boolean> {
  try {
    await setIfChanged(KEYS.TRANSACTIONS, txs);
    return true;
  } catch {
    /* degrade */
    return false;
  }
}

export async function getCachedAggregates(): Promise<PortfolioData | null> {
  try {
    if (!(await isCacheValid())) return null;
    const val = await get<PortfolioData>(KEYS.AGGREGATES, cacheStore);
    // Aggregates cached by an older build lack newer fields: recompute them.
    if (!val || val.otherTax === undefined) return null;
    _lastWritten.set(KEYS.AGGREGATES, _fingerprint(val));
    return val;
  } catch {
    return null;
  }
}

export async function setCachedAggregates(pd: PortfolioData): Promise<boolean> {
  try {
    await setIfChanged(KEYS.AGGREGATES, pd);
    return true;
  } catch {
    /* degrade */
    return false;
  }
}

export async function getCachedImportMeta(): Promise<Record<string, string> | null> {
  try {
    if (!(await isCacheValid())) return null;
    const val = await get<Record<string, string>>(KEYS.IMPORT_META, cacheStore);
    if (val) _lastWritten.set(KEYS.IMPORT_META, _fingerprint(val));
    return val ?? null;
  } catch {
    return null;
  }
}

export async function setCachedImportMeta(meta: Record<string, string>): Promise<boolean> {
  try {
    await setIfChanged(KEYS.IMPORT_META, meta);
    return true;
  } catch {
    /* degrade */
    return false;
  }
}

export async function getInputsHash(): Promise<string | null> {
  try {
    if (!(await isCacheValid())) return null;
    const val = await get<string>(KEYS.INPUTS_HASH, cacheStore);
    if (val) _lastWritten.set(KEYS.INPUTS_HASH, _fingerprint(val));
    return val ?? null;
  } catch {
    return null;
  }
}

export async function setInputsHash(hash: string): Promise<boolean> {
  try {
    await setIfChanged(KEYS.INPUTS_HASH, hash);
    return true;
  } catch {
    /* degrade */
    return false;
  }
}

/** Deterministic hash of aggregate computation inputs. */
export function computeInputsHash(
  txs: Transaction[],
  costBasisMethod: string,
  holdingsSignature: string,
): string {
  // Every field counts: an edited amount or date leaves the number of rows unchanged.
  return `${txs.length}|${_fingerprint(txs)}|${costBasisMethod}|${holdingsSignature}`;
}

/** Signature of every holding field that computePD output reflects, so edits invalidate the cache. */
export function holdingsSignature(holdings: Holding[]): string {
  return holdings
    .map(
      (h) =>
        `${h.isin}:${h.active}:${isAccumulating(h)}:${h.foldInto}:${h.shortName}:${h.color}:${h.name}`,
    )
    .sort()
    .join(',');
}

/** Record of section/key → true (collapsed) or absent (expanded). */
export type CollapseState = Record<string, boolean>;

/** Persisted UI collapse state. Not gated on isCacheValid(), so preferences survive a CACHE_VERSION bump. */
export async function getCollapseState(): Promise<CollapseState | null> {
  try {
    const val = await get<CollapseState>(KEYS.UI_COLLAPSE_STATE, cacheStore);
    if (val) _lastWritten.set(KEYS.UI_COLLAPSE_STATE, _fingerprint(val));
    return val ?? null;
  } catch {
    return null;
  }
}

export async function setCollapseState(state: CollapseState): Promise<void> {
  try {
    await setIfChanged(KEYS.UI_COLLAPSE_STATE, state);
  } catch {
    /* degrade */
  }
}

export async function clearCache(): Promise<void> {
  try {
    await clear(cacheStore);
    _lastWritten.clear();
  } catch {
    /* degrade */
  }
}
