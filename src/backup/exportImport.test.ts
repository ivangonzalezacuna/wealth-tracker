import { describe, it, expect, vi } from 'vitest';
import {
  buildBackup,
  backupFilename,
  validateBackup,
  summarizeData,
  migrateBackup,
  isBackupStale,
  MIGRATIONS,
  BACKUP_SCHEMA_VERSION,
} from './exportImport';
import type { BackupFile } from './exportImport';
import { PROPERTIES_KEY, serializeProperties } from '../model/properties';

const FIXTURE_DATA: BackupFile['data'] = {
  accounts: [
    {
      id: 'a1',
      label: 'Main',
      moneyType: 'investment',
      institution: 'TR',
      color: '#111',
      isPrimaryInvestment: true,
      order: 1,
    },
  ],
  holdings: [
    {
      isin: 'IE00B4L5Y983',
      shortName: 'IWDA',
      name: 'iShares MSCI World',
      color: '#4a90d9',
      kind: 'fund',
      acc: true,
      active: true,
      targetPct: 100,
      assetClass: 'equity',
      region: 'developed',
      foldInto: '',
      order: 1,
    },
  ],
  settings: { costBasisMethod: 'avgco' },
  snapshots: [{ date: '2026-01', a1: 5000, notes: '' }],
  transactions: [
    {
      id: 'tx1',
      date: '2025-12-01',
      source: 'trade_republic',
      type: 'BUY',
      name: 'iShares MSCI World',
      isin: 'IE00B4L5Y983',
      shares: 10,
      price: 75,
      amount: -750,
      fee: 0,
      tax: 0,
      currency: 'EUR',
      fxRate: 0,
    },
  ],
  importMeta: { last_import: '2026-01-15' },
  fxRates: [],
};

function validBackupObj(): BackupFile {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'wealth-tracker',
    exportedAt: '2026-06-15T10:00:00.000Z',
    data: structuredClone(FIXTURE_DATA),
  };
}

describe('buildBackup', () => {
  it('roundtrips informational properties without adding accounts, balances or transactions', () => {
    const raw = serializeProperties([
      {
        id: 'home',
        label: 'Home',
        use: 'Home',
        value: 420000,
        share: 50,
        valueDate: '2026-10-31',
        mortgage: 'known',
        debt: 140000,
        debtDate: '2026-10-31',
      },
    ]);
    const backup = buildBackup({
      ...FIXTURE_DATA,
      settings: { ...FIXTURE_DATA.settings, [PROPERTIES_KEY]: raw },
    });
    const restored = validateBackup(JSON.parse(JSON.stringify(backup)));
    expect(restored?.data.settings[PROPERTIES_KEY]).toBe(raw);
    expect(restored?.data.accounts).toEqual(FIXTURE_DATA.accounts);
    expect(restored?.data.snapshots).toEqual(FIXTURE_DATA.snapshots);
    expect(restored?.data.transactions).toEqual(FIXTURE_DATA.transactions);
    expect(summarizeData(backup.data).properties).toBe(1);
  });
  it('rejects malformed or unsupported property registers before restoring', () => {
    const backup = validBackupObj();
    backup.data.settings[PROPERTIES_KEY] = '{"version":2,"properties":[]}';
    expect(() => validateBackup(backup)).toThrow(/property register/);
  });
  it('roundtrips statement mapping preferences without document metadata or a schema bump', () => {
    const raw = JSON.stringify({
      version: 1,
      mappings: {
        'trade-republic:valuation': { mode: 'combined', securitiesAccount: 'fictional-broker' },
      },
    });
    const backup = buildBackup({ ...FIXTURE_DATA, settings: { snapshot_import_mappings: raw } });
    const restored = validateBackup(JSON.parse(JSON.stringify(backup)));
    expect(restored?.data.settings.snapshot_import_mappings).toBe(raw);
    expect(restored?.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
  });
  it('echoes input under data with valid schemaVersion/app/exportedAt', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-01T12:00:00.000Z'));

    const result = buildBackup(FIXTURE_DATA);

    expect(result.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(result.app).toBe('wealth-tracker');
    expect(result.exportedAt).toBe('2026-07-01T12:00:00.000Z');
    expect(result.data.accounts).toEqual(FIXTURE_DATA.accounts);
    expect(result.data.holdings).toEqual(FIXTURE_DATA.holdings);
    expect(result.data.settings).toEqual(FIXTURE_DATA.settings);
    expect(result.data.snapshots).toEqual(FIXTURE_DATA.snapshots);
    expect(result.data.transactions).toEqual(FIXTURE_DATA.transactions);
    expect(result.data.importMeta).toEqual(FIXTURE_DATA.importMeta);

    vi.useRealTimers();
  });

  it('strips SQLite rowId values so backup JSON stays serializable', () => {
    const result = buildBackup({
      ...FIXTURE_DATA,
      transactions: [{ ...FIXTURE_DATA.transactions[0], rowId: 42n }],
    });

    expect(result.data.transactions).toEqual([{ ...FIXTURE_DATA.transactions[0] }]);
    expect('rowId' in result.data.transactions[0]).toBe(false);
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('round-trips extra holding values, explicit zeros, omitted ETFs and retired balances without creating holdings or transactions', () => {
    const snapshots = [
      {
        date: '2026-01',
        a1: 5000,
        retired_account: 123.45,
        'position:a1:IE00B4L5Y983': 0,
        'position:a1:IE0000000001': 250.75,
        'position:a1:IE0000000002': 100,
        notes: 'Extra positions recorded only in snapshot',
      },
    ];
    const exported = buildBackup({ ...FIXTURE_DATA, snapshots });
    const restored = validateBackup(JSON.parse(JSON.stringify(exported)));
    expect(restored).not.toBeNull();
    expect(restored!.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(restored!.data.snapshots).toEqual(snapshots);
    expect(restored!.data.snapshots[0]).not.toHaveProperty('position:a1:IE0000000003');
    expect(restored!.data.holdings).toEqual(FIXTURE_DATA.holdings);
    expect(restored!.data.transactions).toEqual(FIXTURE_DATA.transactions);
    expect(restored!.data.accounts).toEqual(FIXTURE_DATA.accounts);
  });
});

describe('backupFilename', () => {
  it('returns expected filename for a fixed date', () => {
    const d = new Date('2026-06-15T10:00:00.000Z');
    expect(backupFilename(d)).toBe('wealth-tracker-backup-2026-06-15.json');
  });

  it('marks development exports in the filename', () => {
    const d = new Date('2026-06-15T10:00:00.000Z');
    expect(backupFilename(d, true)).toBe('wealth-tracker-backup-dev-2026-06-15.json');
  });

  it('records the build inside the file', () => {
    const { data } = validBackupObj();
    expect(buildBackup(data).build).toBe('production');
    expect(buildBackup(data, true).build).toBe('development');
  });
});

describe('validateBackup', () => {
  it.each([1, 4, 5])(
    'rejects legacy holding values in schema %s rather than converting or dropping them',
    (schemaVersion) => {
      const backup = { ...validBackupObj(), schemaVersion };
      backup.data.snapshots = [{ date: '2026-01', a1: 100, etf_IE00B4L5Y983: 100 }];
      const before = JSON.stringify(backup);
      expect(() => validateBackup(backup)).toThrow(
        'Legacy holding valuations are no longer supported',
      );
      expect(JSON.stringify(backup)).toBe(before);
      backup.data.snapshots[0].etf_IE00B4L5Y983 = 0;
      expect(() => validateBackup(backup)).toThrow('account-linked backup');
    },
  );
  it('valid fixture returns object', () => {
    const result = validateBackup(validBackupObj());
    expect(result).not.toBeNull();
    expect(result!.app).toBe('wealth-tracker');
  });

  it('missing app returns null', () => {
    const obj = validBackupObj();
    delete (obj as any).app;
    expect(validateBackup(obj)).toBeNull();
  });

  it('wrong app returns null', () => {
    const obj = { ...validBackupObj(), app: 'other-app' };
    expect(validateBackup(obj)).toBeNull();
  });

  it('missing schemaVersion returns null', () => {
    const obj = validBackupObj();
    delete (obj as any).schemaVersion;
    expect(validateBackup(obj)).toBeNull();
  });

  it('a backup from a newer app says so', () => {
    const obj = { ...validBackupObj(), schemaVersion: BACKUP_SCHEMA_VERSION + 1 };
    expect(() => validateBackup(obj)).toThrow('needs a newer app version');
  });

  it('missing data returns null', () => {
    const obj = validBackupObj();
    delete (obj as any).data;
    expect(validateBackup(obj)).toBeNull();
  });

  it('data.accounts not array returns null', () => {
    const obj = validBackupObj();
    (obj.data as any).accounts = 'not-array';
    expect(validateBackup(obj)).toBeNull();
  });

  it('data.settings not object returns null', () => {
    const obj = validBackupObj();
    (obj.data as any).settings = 'not-obj';
    expect(validateBackup(obj)).toBeNull();
  });

  it('invalid exportedAt returns null', () => {
    const obj = { ...validBackupObj(), exportedAt: 'not-a-date' };
    expect(validateBackup(obj)).toBeNull();
  });

  it('transaction with non-finite amount returns null', () => {
    const obj = validBackupObj();
    (obj.data.transactions as any)[0].amount = Number.NaN;
    expect(validateBackup(obj)).toBeNull();
  });

  it('snapshot with invalid date returns null', () => {
    const obj = validBackupObj();
    (obj.data.snapshots as any)[0].date = '2026/01';
    expect(validateBackup(obj)).toBeNull();
  });

  it.each(['2024-02-30', '2024-04-31', '2024-13', '2023-02-29'])(
    'rejects impossible calendar date %s in snapshots and transactions',
    (date) => {
      const snapshotBackup = validBackupObj();
      (snapshotBackup.data.snapshots as any)[0].date = date;
      expect(validateBackup(snapshotBackup)).toBeNull();

      const transactionBackup = validBackupObj();
      (transactionBackup.data.transactions as any)[0].date = date;
      expect(validateBackup(transactionBackup)).toBeNull();
    },
  );

  it('importMeta with non-string value returns null', () => {
    const obj = validBackupObj();
    (obj.data.importMeta as any).last_import = 123;
    expect(validateBackup(obj)).toBeNull();
  });

  it('null input returns null', () => {
    expect(validateBackup(null)).toBeNull();
  });

  it('JSON array returns null', () => {
    expect(validateBackup([1, 2, 3])).toBeNull();
  });
});

describe('summarizeData', () => {
  it('counts the data and labels the latest snapshot', () => {
    const { data } = validBackupObj();
    expect(summarizeData(data)).toMatchObject({
      accounts: data.accounts.length,
      holdings: data.holdings.length,
      snapshots: data.snapshots.length,
      transactions: data.transactions.length,
      latestSnapshot: 'Jan 2026',
    });
  });

  it('reports no latest snapshot without snapshots', () => {
    const { data } = validBackupObj();
    expect(summarizeData({ ...data, snapshots: [] }).latestSnapshot).toBe('None');
  });
});

describe('migrateBackup', () => {
  it('already-current-version backup → returned with structurally identical data', () => {
    const b = validBackupObj();
    const result = migrateBackup(b);
    expect(result.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(result.data).toEqual(b.data);
  });

  it('applies migrations in order from old version to current', () => {
    const originalMigrations = { ...MIGRATIONS };

    MIGRATIONS[1] = (data) => ({
      ...data,
      settings: { ...data.settings, migrated_v1: 'yes' },
    });
    MIGRATIONS[2] = (data) => ({
      ...data,
      settings: { ...data.settings, migrated_v2: 'yes' },
    });

    const oldBackup: BackupFile = {
      ...validBackupObj(),
      schemaVersion: 1,
    };

    let data = oldBackup.data;
    for (let v = 1; v < 4; v++) {
      if (MIGRATIONS[v]) data = MIGRATIONS[v](data);
    }

    expect(data.settings.migrated_v1).toBe('yes');
    expect(data.settings.migrated_v2).toBe('yes');

    delete MIGRATIONS[1];
    delete MIGRATIONS[2];
    Object.assign(MIGRATIONS, originalMigrations);
  });

  it('skips versions with no migration entry', () => {
    const b: BackupFile = { ...validBackupObj(), schemaVersion: BACKUP_SCHEMA_VERSION };
    const result = migrateBackup(b);
    expect(result.data).toEqual(b.data);
  });
});

describe('isBackupStale', () => {
  const now = new Date('2026-07-01T12:00:00.000Z');

  it('undefined → true (never backed up)', () => {
    expect(isBackupStale(undefined, now)).toBe(true);
  });

  it('40 days ago → true', () => {
    const fortyDaysAgo = new Date(now.getTime() - 40 * 86_400_000).toISOString();
    expect(isBackupStale(fortyDaysAgo, now)).toBe(true);
  });

  it('5 days ago → false', () => {
    const fiveDaysAgo = new Date(now.getTime() - 5 * 86_400_000).toISOString();
    expect(isBackupStale(fiveDaysAgo, now)).toBe(false);
  });

  it('malformed string → true', () => {
    expect(isBackupStale('not-a-date', now)).toBe(true);
  });

  it('exactly 30 days → true (threshold is >=)', () => {
    const thirtyDays = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    expect(isBackupStale(thirtyDays, now)).toBe(true);
  });

  it('29 days ago → false', () => {
    const twentyNine = new Date(now.getTime() - 29 * 86_400_000).toISOString();
    expect(isBackupStale(twentyNine, now)).toBe(false);
  });
});

describe('validateBackup duplicate months', () => {
  it('names the month that appears twice', () => {
    const backup = buildBackup({
      accounts: [],
      holdings: [],
      settings: {},
      snapshots: [{ date: '2024-01' }, { date: '2024-01' }],
      transactions: [],
      importMeta: {},
    });
    expect(() => validateBackup(backup)).toThrow('two snapshots for 2024-01');
  });
});

describe('backup schema 7 holdings', () => {
  const legacy = {
    isin: 'IE00B579F325',
    shortName: 'GLD',
    name: 'Gold',
    color: '#c90',
    acc: false,
    active: true,
    ter: 0.12,
    assetClass: 'commodity',
    region: '',
    foldInto: '',
    order: 1,
  };

  it('stores Trade Republic income after tax when restoring a schema 7 backup', () => {
    const b = { ...validBackupObj(), schemaVersion: 7 };
    const base = b.data.transactions[0];
    b.data.transactions = [
      { ...base, id: 'd', type: 'DIVIDEND', amount: 0.32, tax: -0.08 },
      { ...base, id: 'i', type: 'INTEREST', amount: 10, tax: -2.5 },
      { ...base, id: 'n', source: 'n26', type: 'INTEREST', amount: 0.55, tax: -0.2 },
      { ...base, id: 's', type: 'SELL', amount: 100, tax: -5 },
    ];
    const migrated = migrateBackup(validateBackup(b)!);
    expect(migrated.data.transactions.map((t) => t.amount)).toEqual([0.24, 7.5, 0.55, 100]);
    expect(migrateBackup(migrated).data.transactions[0].amount).toBe(0.24);
  });

  it('gives goals in a schema 8 backup the latest snapshot month', () => {
    const b = { ...validBackupObj(), schemaVersion: 8 };
    b.data.snapshots = [{ date: '2026-11' }, { date: '2026-10' }] as never;
    b.data.settings = { goals: JSON.stringify([{ label: 'A' }]) };
    const migrated = migrateBackup(b);
    expect(JSON.parse(migrated.data.settings.goals!)).toEqual([{ label: 'A', since: '2026-11' }]);
  });

  it('restores a schema 6 backup, turning commodity funds into ETCs', () => {
    const b = { ...validBackupObj(), schemaVersion: 6 };
    b.data.holdings = [legacy as never];
    const parsed = validateBackup(b);
    expect(parsed).not.toBeNull();
    const migrated = migrateBackup(parsed!);
    expect(migrated.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(migrated.data.holdings[0]).toMatchObject({
      kind: 'etc',
      underlying: 'other_commodity',
      ter: 0.12,
    });
    expect(validateBackup(migrated)).not.toBeNull();
  });

  it('rejects schema 7 holdings with an unknown kind or a missing field', () => {
    const bad = (patch: Record<string, unknown>) => {
      const b = validBackupObj();
      b.data.holdings = [{ ...b.data.holdings[0], ...patch } as never];
      return validateBackup(b);
    };
    expect(bad({})).not.toBeNull();
    expect(bad({ kind: 'nope' })).toBeNull();
    expect(bad({ assetClass: undefined })).toBeNull();
    expect(bad({ coupon: 1 })).not.toBeNull();
  });
});
