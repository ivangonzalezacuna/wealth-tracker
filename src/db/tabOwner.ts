import { IDB_DB_NAME, IDB_STORE } from './idbLocation';

/**
 * Every tab holds a whole copy of the database and saves all of it, so only the
 * newest one may write. It puts its id here, and each write checks it.
 */
export const OWNER_KEY = 'owner';

let _tabId = '';
let _claim: Promise<void> = Promise.resolve();
let _takenOver = false;
let _onTakenOver = () => {};

export function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function accessOwner(write?: string): Promise<unknown> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, write ? 'readwrite' : 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = write ? store.put(write, OWNER_KEY) : store.get(OWNER_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export function markTakenOver(): void {
  if (_takenOver) return;
  _takenOver = true;
  _onTakenOver();
}

export function isTakenOver(): boolean {
  return _takenOver;
}

/** The id this tab writes under, once the claim is stored. Empty if it never claimed. */
export async function tabId(): Promise<string> {
  await _claim;
  return _tabId;
}

export async function ownsDatabase(): Promise<boolean> {
  const id = await tabId();
  if (!id) return true;
  const owner = await accessOwner();
  if (owner === id) return true;
  markTakenOver();
  return false;
}

export function claimDatabase(onTakenOver: () => void): void {
  _onTakenOver = onTakenOver;
  _tabId = crypto.randomUUID();
  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('wt-tab-owner');
  if (channel) channel.onmessage = () => void ownsDatabase();
  _claim = accessOwner(_tabId).then(
    () => channel?.postMessage(_tabId),
    (error: unknown) => console.warn('[db] could not claim the database:', error),
  );
}
