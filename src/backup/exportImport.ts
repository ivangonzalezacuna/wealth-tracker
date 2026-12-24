import type { Account, FxRateRecord, Holding, Settings, Snapshot, Transaction } from '../types';
import { isRecord } from '../model/guards';
import { formatEnglishDate } from '../dateFormat';
import { validateClosedPeriods, validateAccountLifecycle } from '../model/accounts';
import { ETF_VALUATION_SCHEMA, validateSnapshotPositions } from '../model/snapshotPositions';
import { parseProperties, PROPERTIES_KEY } from '../model/properties';
import { holdingFieldsValid, legacyHolding } from '../model/holdingKinds';

export const BACKUP_SCHEMA_VERSION = 8;

export interface BackupFile {
  schemaVersion: number;
  app: 'wealth-tracker';
  exportedAt: string;
  /** Absent in files exported before it was recorded. */
  build?: 'development' | 'production';
  data: {
    accounts: Account[];
    holdings: Holding[];
    settings: Settings;
    snapshots: Snapshot[];
    transactions: Transaction[];
    importMeta: Record<string, string>;
    /** FX rate cache. Optional for backwards-compatibility with pre-v4 backups;
     *  migrateBackup (v3→v4) always fills in an empty array when absent. */
    fxRates?: FxRateRecord[];
  };
}

type Migration = (data: BackupFile['data']) => BackupFile['data'];

/**
 * One entry per breaking change to a canonical type, keyed by the version migrated from. Bump
 * BACKUP_SCHEMA_VERSION only for renames, removals or meaning changes, not additive fields.
 */
export const MIGRATIONS: Record<number, Migration> = {
  1: (data) => {
    // v1->v2: holdings had `ticker` field, now replaced by `shortName`.
    // Transactions had `symbol` field, now removed (isin is the key).
    // Cast through unknown[] because v1 objects have different shapes than current types.
    const holdings = (data.holdings as unknown as Record<string, unknown>[]).map((h) => {
      const { ticker, ...rest } = h;
      return { ...rest, shortName: (rest.shortName as string) || (ticker as string) || '' };
    });
    const transactions = (data.transactions as unknown as Record<string, unknown>[]).map((t) => {
      const { symbol, ...rest } = t;
      return { ...rest, isin: (rest.isin as string) || (symbol as string) || '' };
    });
    return { ...data, holdings, transactions } as typeof data;
  },
  2: (data) => {
    // v2->v3: per-holding contribAmount/contribInterval removed; targetPct derived from weights.
    const INTERVAL_MULTIPLIER: Record<string, number> = {
      weekly: 52,
      biweekly: 26,
      monthly: 12,
      quarterly: 4,
    };
    const rawHoldings = data.holdings as unknown as Record<string, unknown>[];
    const totalAnnual = rawHoldings
      .filter((h) => h.active && Number(h.contribAmount) > 0)
      .reduce((sum, h) => {
        const mult = INTERVAL_MULTIPLIER[String(h.contribInterval || 'monthly')] ?? 12;
        return sum + Number(h.contribAmount) * mult;
      }, 0);
    const holdings = rawHoldings.map((h) => {
      const { contribAmount, contribInterval, ...rest } = h;
      if (
        (rest.targetPct === undefined || rest.targetPct === 0) &&
        Number(contribAmount) > 0 &&
        h.active &&
        totalAnnual > 0
      ) {
        const mult = INTERVAL_MULTIPLIER[String(contribInterval || 'monthly')] ?? 12;
        const tgt = Math.round(((Number(contribAmount) * mult * 100) / totalAnnual) * 10) / 10;
        return { ...rest, targetPct: tgt };
      }
      return rest;
    });
    // Seed calibration_interval in settings if not already present.
    const settings = { calibration_interval: 'monthly', ...data.settings };
    return { ...data, holdings, settings } as unknown as typeof data;
  },
  3: (data) => {
    // v3->v4: fxRates array added to backup; old backups simply get an empty array.
    if (!Array.isArray((data as unknown as Record<string, unknown>).fxRates)) {
      return { ...data, fxRates: [] } as unknown as typeof data;
    }
    return data;
  },
  5: (data) => {
    // v5->v6: reinvestment rules were removed.
    const settings = Object.fromEntries(
      Object.entries(data.settings).filter(([key]) => !/^rule_\d+_(label|value)$/.test(key)),
    );
    return { ...data, settings };
  },
  6: (data) => {
    // v6->v7: holdings got a kind; commodity and crypto funds became ETCs or ETPs.
    return { ...data, holdings: data.holdings.map(legacyHolding) };
  },
  7: (data) => {
    // v7->v8: Trade Republic dividends and interest are stored after tax.
    const transactions = data.transactions.map((t) =>
      t.source === 'trade_republic' && (t.type === 'DIVIDEND' || t.type === 'INTEREST') && t.tax
        ? { ...t, amount: Math.round((t.amount + t.tax) * 1e8) / 1e8 }
        : t,
    );
    return { ...data, transactions };
  },
};

export function migrateBackup(b: BackupFile): BackupFile {
  let data = b.data;
  for (let v = b.schemaVersion; v < BACKUP_SCHEMA_VERSION; v++) {
    if (MIGRATIONS[v]) data = MIGRATIONS[v](data);
  }
  return { ...b, schemaVersion: BACKUP_SCHEMA_VERSION, data };
}

export function buildBackup(input: BackupFile['data'], development = false): BackupFile {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'wealth-tracker',
    exportedAt: new Date().toISOString(),
    build: development ? 'development' : 'production',
    data: {
      ...input,
      fxRates: input.fxRates ?? [],
      transactions: input.transactions.map(({ rowId: _rowId, ...tx }) => tx),
    },
  };
}

export function backupFilename(now: Date = new Date(), development = false): string {
  const prefix = development ? 'wealth-tracker-backup-dev' : 'wealth-tracker-backup';
  return `${prefix}-${now.toISOString().slice(0, 10)}.json`;
}

/** Returns null on shape mismatch; unsupported legacy ETF data throws an actionable error. */
export function validateBackup(raw: unknown): BackupFile | null {
  if (!isRecord(raw)) return null;
  const b = raw as Partial<BackupFile>;
  if (b.app !== 'wealth-tracker') return null;
  if (
    typeof b.schemaVersion !== 'number' ||
    !Number.isInteger(b.schemaVersion) ||
    b.schemaVersion < 1 ||
    b.schemaVersion > BACKUP_SCHEMA_VERSION
  )
    return null;
  if (!isIsoTimestamp(b.exportedAt)) return null;
  const d = b.data as Partial<BackupFile['data']> | undefined;
  if (!isRecord(d)) return null;
  if (
    !Array.isArray(d.accounts) ||
    !d.accounts.every(isValidAccount) ||
    !Array.isArray(d.holdings) ||
    !d.holdings.every((h) => isValidHolding(h, b.schemaVersion!)) ||
    !isValidSettings(d.settings) ||
    !Array.isArray(d.snapshots) ||
    !d.snapshots.every(isValidSnapshot) ||
    !Array.isArray(d.transactions) ||
    !d.transactions.every(isValidTransaction) ||
    !isStringMap(d.importMeta) ||
    // fxRates is optional for backwards compatibility: old backups omit it and
    // migrateBackup (v3→v4) fills in an empty array.
    (d.fxRates !== undefined &&
      (!Array.isArray(d.fxRates) || !d.fxRates.every(isValidFxRateRecord)))
  )
    return null;
  const repeated = d.snapshots.find(
    (s, i, all) => all.findIndex((x) => x.date === s.date) !== i,
  )?.date;
  if (repeated)
    throw new Error(
      `This backup has two snapshots for ${repeated}. Remove one from the file and try again.`,
    );
  for (const snapshot of d.snapshots) {
    if (
      Object.keys(snapshot).some(
        (key) =>
          key.startsWith('etf_') &&
          !d.accounts!.some((account) => account.id === key || account.key === key),
      )
    )
      throw new Error(
        'Legacy holding valuations are no longer supported. Restore an account-linked backup exported after migration in the previous release.',
      );
  }
  parseProperties(d.settings[PROPERTIES_KEY]);
  if (validateAccountLifecycle(d.accounts, d.snapshots)) return null;
  if (d.settings.etf_valuation_schema && d.settings.etf_valuation_schema !== ETF_VALUATION_SCHEMA)
    return null;
  if (d.snapshots.some((snap) => validateSnapshotPositions(snap, d.accounts!))) return null;
  return b as BackupFile;
}

export interface BackupSummary {
  accounts: number;
  holdings: number;
  snapshots: number;
  transactions: number;
  properties: number;
  latestSnapshot: string;
}

export function summarizeData(
  data: Pick<
    BackupFile['data'],
    'accounts' | 'holdings' | 'settings' | 'snapshots' | 'transactions'
  >,
): BackupSummary {
  const latest = data.snapshots
    .map((s) => s.date)
    .sort()
    .at(-1);
  return {
    accounts: data.accounts.length,
    holdings: data.holdings.length,
    snapshots: data.snapshots.length,
    transactions: data.transactions.length,
    properties: parseProperties(data.settings[PROPERTIES_KEY]).length,
    latestSnapshot: latest
      ? formatEnglishDate(new Date(latest.length <= 7 ? `${latest}-01` : latest), {
          month: 'short',
          year: 'numeric',
        })
      : 'None',
  };
}

const BACKUP_REMINDER_DAYS = 30;

export function isBackupStale(lastBackupAt: string | undefined, now: Date = new Date()): boolean {
  if (!lastBackupAt) return true;
  const last = new Date(lastBackupAt).getTime();
  if (isNaN(last)) return true;
  return (now.getTime() - last) / 86_400_000 >= BACKUP_REMINDER_DAYS;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string';
}

function isOptionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === 'boolean';
}

function isOptionalFiniteNumber(value: unknown): value is number | undefined {
  return value === undefined || isFiniteNumber(value);
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !isNaN(new Date(value).getTime());
}

function isMonthOrDayDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = value.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return false;
  if (match[3] === undefined) return true;
  const day = Number(match[3]);
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day >= 1 && day <= daysInMonth[month - 1];
}

function isStringMap(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function isValidSettings(value: unknown): value is Settings {
  return (
    isRecord(value) &&
    Object.values(value).every((entry) => entry == null || typeof entry === 'string')
  );
}

function isValidAccount(value: unknown): value is Account {
  if (!isRecord(value) || typeof value.label !== 'string') return false;
  return (
    isOptionalString(value.id) &&
    isOptionalString(value.key) &&
    isOptionalString(value.moneyType) &&
    isOptionalString(value.institution) &&
    isOptionalString(value.country) &&
    isOptionalString(value.group) &&
    validateClosedPeriods(value.closedPeriods) === null &&
    isOptionalString(value.color) &&
    isOptionalBoolean(value.isPrimaryInvestment) &&
    isOptionalFiniteNumber(value.order) &&
    isOptionalFiniteNumber(value.annualReturnPct) &&
    isOptionalFiniteNumber(value.contribAmount) &&
    isOptionalString(value.contribInterval) &&
    isOptionalBoolean(value.locked) &&
    isOptionalString(value.lockedUntil) &&
    isOptionalFiniteNumber(value.extraContrib)
  );
}

function isValidHolding(value: unknown, schemaVersion: number): boolean {
  if (!isRecord(value)) return false;
  const base =
    typeof value.isin === 'string' &&
    typeof value.name === 'string' &&
    typeof value.shortName === 'string' &&
    typeof value.color === 'string' &&
    typeof value.active === 'boolean' &&
    isOptionalFiniteNumber(value.targetPct) &&
    typeof value.foldInto === 'string' &&
    isFiniteNumber(value.order) &&
    isOptionalString(value.notes);
  if (!base) return false;
  if (schemaVersion < 7) {
    return (
      typeof value.acc === 'boolean' &&
      typeof value.assetClass === 'string' &&
      typeof value.region === 'string' &&
      isOptionalFiniteNumber(value.ter)
    );
  }
  return holdingFieldsValid(value);
}

function isValidSnapshot(value: unknown): value is Snapshot {
  if (!isRecord(value) || !isMonthOrDayDate(value.date)) return false;
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'date') continue;
    if (key === 'notes') {
      if (!isOptionalString(entry)) return false;
      continue;
    }
    if (!isFiniteNumber(entry)) return false;
  }
  return true;
}

function isValidTransaction(value: unknown): value is Transaction {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    isMonthOrDayDate(value.date) &&
    typeof value.source === 'string' &&
    isOptionalString(value.category) &&
    typeof value.type === 'string' &&
    typeof value.name === 'string' &&
    typeof value.isin === 'string' &&
    isFiniteNumber(value.shares) &&
    isFiniteNumber(value.price) &&
    isFiniteNumber(value.amount) &&
    isFiniteNumber(value.fee) &&
    isFiniteNumber(value.tax) &&
    typeof value.currency === 'string' &&
    isFiniteNumber(value.fxRate) &&
    isOptionalString(value.note)
  );
}

function isValidFxRateRecord(value: unknown): value is FxRateRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.base === 'string' &&
    typeof value.target === 'string' &&
    typeof value.date === 'string' &&
    isFiniteNumber(value.rate) &&
    typeof value.effectiveDate === 'string' &&
    typeof value.fetchedAt === 'string'
  );
}
