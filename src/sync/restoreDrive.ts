/** Restore point files in appDataFolder. Nothing here can touch the database file. */
import { getToken } from '../auth/google';
import { ownsDatabase } from '../db/tabOwner';
import { t } from '../i18n';
import { checkedFetch, DRIVE_API, multipart, UPLOAD_API, withRetry } from './drive';

export interface PointFile {
  id: string;
  name: string;
  appProperties: Record<string, string>;
}

const PREFIX = 'restore-point-';
const NAME = /^restore-point-(month|before)-[\w-]+\.db\.gz$/;
const MARK = 'restorepoint';

export const isPointFile = (file: Partial<PointFile>): file is PointFile =>
  NAME.test(file.name ?? '') && file.appProperties?.app === MARK;

export const pointFileName = (kind: 'month' | 'before', key: string): string =>
  `${PREFIX}${kind}-${key}.db.gz`;

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getToken();
  return checkedFetch(url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
}

async function failure(res: Response): Promise<string> {
  return `${res.status} ${await res.text()}`;
}

export function listPointFiles(): Promise<PointFile[]> {
  return withRetry('list', async () => {
    const q = encodeURIComponent(`name contains '${PREFIX}' and trashed=false`);
    const res = await request(
      `${DRIVE_API}/files?spaces=appDataFolder&q=${q}&pageSize=1000&fields=files(id,name,appProperties)`,
    );
    if (!res.ok) throw new Error(t.misc.driveList(await failure(res)));
    const { files } = await res.json();
    if (!Array.isArray(files)) throw new Error(t.misc.driveListShape(''));
    return (files as Partial<PointFile>[]).filter(isPointFile);
  });
}

/** Content and properties go in one request, so they cannot disagree. */
export async function writePointFile(
  name: string,
  properties: Record<string, string>,
  data: Uint8Array,
  existing: PointFile | null,
): Promise<PointFile> {
  if (!(await ownsDatabase())) throw new Error(t.misc.openElsewhere);
  if (!NAME.test(name) || (existing && !isPointFile(existing))) throw new Error(name);
  const metadata = {
    name,
    appProperties: { ...properties, app: MARK },
    ...(existing ? {} : { parents: ['appDataFolder'] }),
  };
  const { contentType, body } = multipart(metadata, 'application/gzip', data);
  const url = `${UPLOAD_API}/files${existing ? `/${existing.id}` : ''}?uploadType=multipart&fields=id`;
  return withRetry('upload', async () => {
    const res = await request(url, {
      method: existing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': contentType },
      body: body as BodyInit,
    });
    if (!res.ok) throw new Error(t.misc.driveUpload(await failure(res)));
    const { id } = await res.json();
    return { id, name, appProperties: metadata.appProperties };
  });
}

export function downloadPointFile(id: string): Promise<Uint8Array | null> {
  return withRetry('download', async () => {
    const res = await request(`${DRIVE_API}/files/${id}?alt=media`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(t.misc.driveDownload(await failure(res)));
    return new Uint8Array(await res.arrayBuffer());
  });
}

export async function deletePointFile(file: PointFile): Promise<void> {
  if (!isPointFile(file)) return;
  if (!(await ownsDatabase())) throw new Error(t.misc.openElsewhere);
  await withRetry('delete', async () => {
    const res = await request(`${DRIVE_API}/files/${file.id}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(t.misc.driveUpload(await failure(res)));
  });
}
