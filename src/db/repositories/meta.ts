import { getDb, persistDb } from '../connection';

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  const result = db.exec('SELECT value FROM meta WHERE key = ?', [key]);
  if (result.length === 0 || result[0].values.length === 0) return null;
  return String(result[0].values[0][0] ?? '');
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getDb();
  db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]);
  await persistDb();
}

export async function deleteMeta(key: string): Promise<void> {
  const db = await getDb();
  db.run('DELETE FROM meta WHERE key = ?', [key]);
  await persistDb();
}

const IMPORT_META_PREFIX = 'import:';

export async function saveImportMeta(date: string): Promise<void> {
  await setMeta(`${IMPORT_META_PREFIX}last_import`, date);
}

export async function loadImportMeta(): Promise<Record<string, string>> {
  const db = await getDb();
  const result = db.exec("SELECT key, value FROM meta WHERE key LIKE 'import:%'");
  const meta: Record<string, string> = {};
  if (result.length === 0) return meta;
  for (const row of result[0].values) {
    const key = String(row[0] ?? '').replace(IMPORT_META_PREFIX, '');
    meta[key] = String(row[1] ?? '');
  }
  return meta;
}

export function getLastSyncTimestamp(): Promise<string | null> {
  return getMeta('sync:last_upload_at');
}

export async function setLastSyncTimestamp(iso: string): Promise<void> {
  await setMeta('sync:last_upload_at', iso);
}

export function getDriveVersion(): Promise<string | null> {
  return getMeta('sync:drive_version');
}

export async function setDriveVersion(version: string): Promise<void> {
  await setMeta('sync:drive_version', version);
}

export function getLastLocalChangeTimestamp(): Promise<string | null> {
  return getMeta('sync:last_local_change_at');
}

export async function setLastLocalChangeTimestamp(iso: string): Promise<void> {
  await setMeta('sync:last_local_change_at', iso);
}

export async function hasUnsyncedFlag(): Promise<boolean> {
  return (await getMeta('sync:unsynced')) === '1';
}

export async function setUnsyncedFlag(unsynced: boolean): Promise<void> {
  await (unsynced ? setMeta('sync:unsynced', '1') : deleteMeta('sync:unsynced'));
}

/** Settings written while signed out, which Drive never received. */
export async function getDeviceOnlyKeys(): Promise<string[]> {
  return JSON.parse((await getMeta('sync:device_only')) ?? '[]') as string[];
}

export async function addDeviceOnlyKeys(keys: string[]): Promise<void> {
  const all = new Set([...(await getDeviceOnlyKeys()), ...keys]);
  await setMeta('sync:device_only', JSON.stringify([...all]));
}

export async function clearDeviceOnlyKeys(): Promise<void> {
  await deleteMeta('sync:device_only');
}

export async function clearSyncMetadata(): Promise<void> {
  await clearDeviceOnlyKeys();
  await deleteMeta('sync:unsynced');
  await deleteMeta('sync:last_upload_at');
  await deleteMeta('sync:drive_version');
  await deleteMeta('sync:last_local_change_at');
}
