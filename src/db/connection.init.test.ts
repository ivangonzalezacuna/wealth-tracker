/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDB_KEY } from './idbLocation';

const wasmAssetPath = vi.hoisted(() => {
  const cwd = (globalThis as typeof globalThis & { process: { cwd(): string } }).process.cwd();
  return `${cwd.replaceAll('\\', '/')}/node_modules/sql.js/dist/sql-wasm-browser.wasm`;
});

vi.mock('sql.js/dist/sql-wasm-browser.wasm?url', () => ({ default: wasmAssetPath }));

// Lets a test make the next engine load fail, as a failed WASM fetch would.
const engineLoads = vi.hoisted(() => ({ failuresLeft: 0 }));

vi.mock('sql.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('sql.js')>();
  return {
    default: (config: Parameters<typeof real.default>[0]) => {
      if (engineLoads.failuresLeft > 0) {
        engineLoads.failuresLeft -= 1;
        return Promise.reject(new Error('Simulated WASM load failure'));
      }
      return real.default(config);
    },
  };
});

// Minimal in-memory IndexedDB. A test can hold write transactions open or fail the next write.
const idbStore = new Map<string, Uint8Array>();
let idbReads = 0;
let idbWriteGate: Promise<void> | null = null;
let idbFailNextPut = false;

(globalThis as { indexedDB?: unknown }).indexedDB = {
  open() {
    const req: any = {
      error: null,
      result: {
        createObjectStore() {},
        close() {},
        transaction() {
          const tx: any = { error: null };
          tx.objectStore = () => ({
            get: (key: string) => {
              idbReads += 1;
              const getReq: any = { result: idbStore.get(key) ?? null };
              queueMicrotask(() => getReq.onsuccess?.());
              return getReq;
            },
            put: (data: Uint8Array, key: string) => {
              if (idbFailNextPut) {
                idbFailNextPut = false;
                throw new Error('Simulated storage failure');
              }
              idbStore.set(key, data);
              tx.wrote = true;
            },
            delete: (key: string) => {
              idbStore.delete(key);
            },
          });
          queueMicrotask(() => {
            if (tx.wrote && idbWriteGate) void idbWriteGate.then(() => tx.oncomplete?.());
            else tx.oncomplete?.();
          });
          return tx;
        },
      },
    };
    queueMicrotask(() => {
      req.onupgradeneeded?.();
      req.onsuccess?.();
    });
    return req;
  },
};

const settingsAfterReload = async () => {
  vi.resetModules();
  return (await import('../db')).loadSettings();
};

describe('database engine initialisation', () => {
  beforeEach(() => {
    vi.resetModules();
    idbStore.clear();
    idbWriteGate = null;
    idbFailNextPut = false;
    engineLoads.failuresLeft = 0;
  });

  it('concurrent getDb calls read and load the database once, sharing one handle', async () => {
    const { getDb, destroyDb } = await import('../db');
    await destroyDb();
    idbReads = 0;

    const handles = await Promise.all([getDb(), getDb(), getDb()]);

    expect(idbReads).toBe(1);
    expect(handles[1]).toBe(handles[0]);
    expect(handles[2]).toBe(handles[0]);
  });

  it('destroyDb waits for an open in progress, so no stale handle survives', async () => {
    const { getDb, destroyDb } = await import('../db');

    const opening = getDb();
    await destroyDb();
    const stale = await opening;
    const fresh = await getDb();

    expect(fresh).not.toBe(stale);
  });

  it('a getDb call right after destroyDb gets a usable handle, not one about to be closed', async () => {
    const { getDb, destroyDb } = await import('../db');
    await getDb();

    const destroying = destroyDb();
    const fresh = await getDb();
    await destroying;

    expect(fresh.exec('SELECT 1')[0].values[0][0]).toBe(1);
  });

  it('a failed engine load is retried on the next call instead of cached', async () => {
    const { getDb } = await import('../db');
    engineLoads.failuresLeft = 1;

    await expect(getDb()).rejects.toThrow('Simulated WASM load failure');

    const db = await getDb();
    expect(db.exec('SELECT 1')[0].values[0][0]).toBe(1);
  });

  it('a caller arriving while the open is still persisting waits for it', async () => {
    const { getDb } = await import('../db');
    let release!: () => void;
    idbWriteGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = getDb();
    await vi.waitFor(() => expect(idbStore.size).toBe(1));
    let secondSettled = false;
    const second = getDb().then((db) => {
      secondSettled = true;
      return db;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(secondSettled).toBe(false);

    release();
    expect(await second).toBe(await first);
  });

  it('a failed open leaves no handle behind, so the next call opens again', async () => {
    const { getDb } = await import('../db');
    idbFailNextPut = true;

    await expect(getDb()).rejects.toThrow('Simulated storage failure');

    const db = await getDb();
    expect(db.exec('SELECT 1')[0].values[0][0]).toBe(1);
    expect(idbStore.size).toBe(1);
  });

  it('unreadable stored bytes fail every call instead of leaving a broken handle', async () => {
    const { getDb } = await import('../db');
    idbStore.set(IDB_KEY, new Uint8Array(2048).fill(7));

    await expect(getDb()).rejects.toThrow('file is not a database');
    await expect(getDb()).rejects.toThrow('file is not a database');
  });

  it('importDb waits for an open in progress, so local rows are still merged back', async () => {
    const { getDb, exportDb, destroyDb, importDb, setSetting, loadSettings } =
      await import('../db');
    await getDb();
    const cloud = exportDb()!;
    await setSetting('marker', 'local');
    const local = exportDb()!;
    await destroyDb();
    idbStore.set(IDB_KEY, local);

    const opening = getDb();
    await importDb(cloud);
    await opening;

    expect((await loadSettings()).marker).toBe('local');
  });

  it('concurrent atomic writes both survive instead of the last one winning', async () => {
    const { getDb, loadSettings } = await import('../db');
    const { atomicFinancialWrite } = await import('./connection');
    await getDb();

    await Promise.all([
      atomicFinancialWrite((db) => db.run("INSERT INTO settings VALUES ('probe_a', '1')")),
      atomicFinancialWrite((db) => db.run("INSERT INTO settings VALUES ('probe_b', '1')")),
    ]);

    const expected = { probe_a: '1', probe_b: '1' };
    expect(await loadSettings()).toMatchObject(expected);
    expect(await settingsAfterReload()).toMatchObject(expected);
  });

  it('a write made while an atomic write is persisting is kept, in memory and on disk', async () => {
    const { getDb, persistDb, loadSettings } = await import('../db');
    const { atomicFinancialWrite } = await import('./connection');
    const live = await getDb();
    const persisted = idbStore.get(IDB_KEY);
    let release!: () => void;
    idbWriteGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const atomic = atomicFinancialWrite((db) =>
      db.run("INSERT INTO settings VALUES ('probe_a', '1')"),
    );
    await vi.waitFor(() => expect(idbStore.get(IDB_KEY)).not.toBe(persisted));
    live.run("INSERT INTO settings VALUES ('probe_c', '1')");
    const concurrent = persistDb();
    release();
    await Promise.all([atomic, concurrent]);

    const expected = { probe_a: '1', probe_c: '1' };
    expect(await loadSettings()).toMatchObject(expected);
    expect(await settingsAfterReload()).toMatchObject(expected);
  });

  it('an uncontended atomic write runs its action once', async () => {
    const { atomicFinancialWrite } = await import('./connection');
    let runs = 0;

    await atomicFinancialWrite((db) => {
      runs += 1;
      db.run("INSERT INTO settings VALUES ('probe_a', '1')");
    });

    expect(runs).toBe(1);
  });

  it('an atomic write gives up with an error if the database never settles', async () => {
    const { getDb } = await import('../db');
    const { atomicFinancialWrite } = await import('./connection');
    const live = await getDb();
    let runs = 0;

    await expect(
      atomicFinancialWrite(() => {
        runs += 1;
        live.run("INSERT OR REPLACE INTO settings VALUES ('churn', ?)", [`${runs}`]);
      }),
    ).rejects.toThrow('kept changing');

    expect(runs).toBeGreaterThan(1);
  });
});
