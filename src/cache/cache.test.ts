/**
 * Tests for the cache layer: delta merge, aggregate caching,
 * cache invalidation on version bump, and cold-boot from cache.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TxType } from '../types';
import type { Transaction, TxTypeValue } from '../types';

// ── Mock idb-keyval (in-memory store) ────────────────────────────
const mockStore = new Map<string, any>();

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: (key: string) => Promise.resolve(mockStore.get(key)),
  set: (key: string, value: any) => {
    mockStore.set(key, value);
    return Promise.resolve();
  },
  del: (key: string) => {
    mockStore.delete(key);
    return Promise.resolve();
  },
  clear: () => {
    mockStore.clear();
    return Promise.resolve();
  },
}));

// ── Import modules under test ────────────────────────────────────
import {
  CACHE_VERSION,
  isCacheValid,
  clearCache,
  getCachedTransactions,
  setCachedTransactions,
  getCachedAggregates,
  setCachedAggregates,
  getInputsHash,
  setInputsHash,
  setCachedImportMeta,
  computeInputsHash,
  holdingsSignature,
} from './db';

// ── Helpers ──────────────────────────────────────────────────────

function makeTx(id: string, date: string, type: TxTypeValue = TxType.BUY): Transaction {
  return {
    id,
    date,
    source: 'test',
    type,
    name: `Test ${id}`,
    isin: 'IE00TEST1234',
    shares: 10,
    price: 100,
    amount: -1000,
    fee: 1,
    tax: 0,
    currency: 'EUR',
    fxRate: 0,
    note: '',
  };
}

// ── Test suite ───────────────────────────────────────────────────

describe('Cache: aggregate cache with inputsHash', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  const tx = { date: '2024-03-15', type: 'BUY', amount: -100 } as unknown as Transaction;

  it.each([
    ['a row is added', [tx, tx], 'avgco', 'sig1'],
    ['only an amount changes', [{ ...tx, amount: -200 }], 'avgco', 'sig1'],
    ['the cost basis method changes', [tx], 'fifo', 'sig1'],
    ['holdings change', [tx], 'avgco', 'sig2'],
  ])('recomputes when %s', (_, txs, method, signature) => {
    expect(computeInputsHash(txs, method, signature)).not.toBe(
      computeInputsHash([tx], 'avgco', 'sig1'),
    );
  });

  it('does NOT recompute when nothing changed (same hash)', () => {
    expect(computeInputsHash([{ ...tx }], 'avgco', 'sig1')).toBe(
      computeInputsHash([tx], 'avgco', 'sig1'),
    );
  });

  it('holdingsSignature changes when holdings config changes', () => {
    const holdings1 = [
      {
        isin: 'IE001',
        shortName: 'A',
        name: '',
        color: '',
        kind: 'fund' as const,
        acc: true,
        active: true,
        contribAmount: 0,
        contribInterval: 'weekly' as const,
        assetClass: '',
        region: '',
        foldInto: '',
        order: 1,
      },
    ];
    const holdings2 = [
      {
        isin: 'IE001',
        shortName: 'A',
        name: '',
        color: '',
        kind: 'fund' as const,
        acc: true,
        active: false,
        contribAmount: 0,
        contribInterval: 'weekly' as const,
        assetClass: '',
        region: '',
        foldInto: '',
        order: 1,
      },
    ];
    expect(holdingsSignature(holdings1)).not.toBe(holdingsSignature(holdings2));
  });

  it('holdingsSignature includes shortName, color, and name', () => {
    const base = {
      isin: 'IE001',
      shortName: 'VWCE',
      name: 'Vanguard FTSE All-World',
      color: '#ff0000',
      kind: 'fund' as const,
      acc: true,
      active: true,
      contribAmount: 0,
      contribInterval: 'weekly' as const,
      assetClass: '',
      region: '',
      foldInto: '',
      order: 1,
    };
    const diffShortName = [{ ...base, shortName: 'IWDA' }];
    const diffColor = [{ ...base, color: '#00ff00' }];
    const diffName = [{ ...base, name: 'iShares Core MSCI World' }];
    const original = [{ ...base }];

    expect(holdingsSignature(original)).not.toBe(holdingsSignature(diffShortName));
    expect(holdingsSignature(original)).not.toBe(holdingsSignature(diffColor));
    expect(holdingsSignature(original)).not.toBe(holdingsSignature(diffName));
  });

  it('stores and retrieves aggregates from cache', async () => {
    // Set schema version so cache is valid
    mockStore.set('meta:schemaVersion', CACHE_VERSION);

    const fakePd = { etfs: {}, totalInv: 1000, standaloneFees: 0, otherTax: 0 } as any;
    await setCachedAggregates(fakePd);
    const result = await getCachedAggregates();
    expect(result).toEqual(fakePd);
  });

  it('rewrites aggregates when only a nested value changes', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION);
    const pd = { otherTax: 0, monthly: { '2024-01': 5 } } as any;
    await setCachedAggregates(pd);
    await setCachedAggregates({ ...pd, monthly: { '2024-02': 5 } });
    await expect(getCachedAggregates()).resolves.toMatchObject({ monthly: { '2024-02': 5 } });
  });

  it('ignores aggregates cached before standalone fees existed', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION);
    await setCachedAggregates({ etfs: {}, totalInv: 1000 } as any);
    expect(await getCachedAggregates()).toBeNull();
  });

  it('stores and retrieves inputsHash', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION);

    await setInputsHash('test-hash-123');
    const result = await getInputsHash();
    expect(result).toBe('test-hash-123');
  });

  // Callers treat a falsy result as a failed write and show the cache warning.
  it('reports successful writes as true for every setter', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION);
    await expect(setCachedTransactions([makeTx('a', '2026-01-01')])).resolves.toBe(true);
    await expect(setCachedAggregates({ etfs: {}, totalInv: 1 } as any)).resolves.toBe(true);
    await expect(setInputsHash('h')).resolves.toBe(true);
    await expect(setCachedImportMeta({ last_import: '2026-01-01' })).resolves.toBe(true);
  });
});

describe('Cache: version invalidation', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it('treats cache as invalid when schema version mismatches', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION - 1);
    const valid = await isCacheValid();
    expect(valid).toBe(false);
  });

  it('treats cache as valid when schema version matches', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION);
    const valid = await isCacheValid();
    expect(valid).toBe(true);
  });

  it('returns null for cached data when version mismatches (forces full resync)', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION - 1);
    mockStore.set('transactions', [makeTx('tx1', '2024-01-01')]);

    const txs = await getCachedTransactions();
    expect(txs).toBeNull();
  });

  it('clearCache removes all entries', async () => {
    mockStore.set('meta:schemaVersion', CACHE_VERSION);
    mockStore.set('transactions', [makeTx('tx1', '2024-01-01')]);
    mockStore.set('meta:syncCursor', { lastDate: '2024-01-01', rowCount: 1 });

    await clearCache();

    expect(mockStore.size).toBe(0);
  });
});

describe('Cache: cold boot from cache (offline)', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it('serves transactions from cache without network when valid', async () => {
    // Simulate a populated cache
    mockStore.set('meta:schemaVersion', CACHE_VERSION);
    const txs = [makeTx('tx1', '2024-01-15'), makeTx('tx2', '2024-02-15')];
    mockStore.set('transactions', txs);

    // Read from cache - no network calls needed
    const valid = await isCacheValid();
    expect(valid).toBe(true);

    const cached = await getCachedTransactions();
    expect(cached).toHaveLength(2);
    expect(cached![0].id).toBe('tx1');
    expect(cached![1].id).toBe('tx2');
  });
});
