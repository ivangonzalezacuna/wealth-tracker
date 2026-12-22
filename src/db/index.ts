/** Re-exports every repository module so callers import from one place. */

export {
  loadTransactions,
  mergeTransactions,
  restoreTransactions,
  insertTransaction,
  updateTransaction,
  deleteTransaction,
  deleteTransactions,
  txKey,
  countAmendedRows,
  isAmended,
  selectNewTransactions,
} from './repositories/transactions';

export { loadSnapshots, upsertSnapshot, saveSnapshots } from './repositories/snapshots';
export { saveAccountConfiguration } from './repositories/lifecycle';

export {
  loadAccounts,
  saveAccounts,
  loadHoldings,
  saveHoldings,
  loadSettings,
  setSetting,
  deleteSetting,
  replaceAllSettings,
  restoreAllData,
  logConfigChanges,
  loadConfigHistory,
} from './repositories/config';
export type { ConfigHistoryEntry } from './repositories/config';

export {
  getMeta,
  setMeta,
  deleteMeta,
  saveImportMeta,
  loadImportMeta,
  getLastSyncTimestamp,
  setLastSyncTimestamp,
  getDriveVersion,
  setDriveVersion,
  clearSyncMetadata,
} from './repositories/meta';

export {
  getRate,
  upsertRate,
  getRatesForPairs,
  loadAllFxRates,
  restoreAllFxRates,
} from './repositories/fxRates';

export {
  getFxTelemetry,
  getFxTelemetryMonthly,
  recordFxFetch,
  recordFxRequest,
  recordFxError,
  recordFxCacheHit,
  recordFxPrefetch,
  recordFxNormalize,
} from './repositories/fxTelemetry';

export { getDb, persistDb, exportDb, importDb, destroyDb, summarizeDb } from './connection';
export type { DbSummary } from './connection';
