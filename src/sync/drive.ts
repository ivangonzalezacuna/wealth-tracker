import { t } from '../i18n';

import { getToken, type Account } from '../auth/google';
import { ownsDatabase } from '../db/tabOwner';
import type { SyncStep } from './lastError';

export const DRIVE_API = 'https://www.googleapis.com/drive/v3';
export const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DB_FILENAME = 'wealth-tracker.db';

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
}

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 3;
const RETRY_BASE_MS = 500;
// Drive also reports rate limits as 403.
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

export async function withRetry<T>(step: SyncStep, fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const cap = RETRY_BASE_MS * Math.pow(2, attempt);
      const delay = Math.random() * cap;
      await new Promise((r) => setTimeout(r, delay));
    }
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const isRetryable =
        err instanceof RetryableError || (err instanceof TypeError && attempt < MAX_RETRIES);
      if (!isRetryable) throw withStep(err, step);
    }
  }
  throw withStep(lastErr, step);
}

function withStep(err: unknown, step: SyncStep): unknown {
  return err instanceof Error ? Object.assign(err, { step }) : err;
}

class DriveError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

class RetryableError extends DriveError {}

async function isRateLimit(res: Response): Promise<boolean> {
  // Clone so callers can still read other 403 bodies.
  const body = await res
    .clone()
    .json()
    .catch(() => null);
  const errors: unknown = body?.error?.errors;
  return Array.isArray(errors) && errors.some((e) => RATE_LIMIT_REASONS.has(e?.reason));
}

export async function checkedFetch(input: RequestInfo, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (
    !res.ok &&
    (RETRY_STATUSES.has(res.status) || (res.status === 403 && (await isRateLimit(res))))
  ) {
    const body = await res.text().catch(() => '');
    throw new RetryableError(res.status, `Drive API ${res.status}: ${body.slice(0, 200)}`);
  }
  return res;
}

function pickCanonicalDbFile(files: DriveFile[]): DriveFile | null {
  if (files.length === 0) return null;
  const sorted = [...files].sort((a, b) => {
    const modifiedDiff = new Date(b.modifiedTime).getTime() - new Date(a.modifiedTime).getTime();
    if (modifiedDiff !== 0) return modifiedDiff;
    const nameDiff = a.name.localeCompare(b.name);
    if (nameDiff !== 0) return nameDiff;
    return a.id.localeCompare(b.id);
  });
  return sorted[0] ?? null;
}

export function findDbFile(): Promise<DriveFile | null> {
  return withRetry('list', async () => {
    const token = await getToken();
    const query = encodeURIComponent(`name='${DB_FILENAME}' and trashed=false`);
    const url = `${DRIVE_API}/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)`;
    const res = await checkedFetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok)
      throw new DriveError(res.status, t.misc.driveList(`${res.status} ${await res.text()}`));
    const data = await res.json();
    if (!Array.isArray(data.files)) {
      throw new Error(t.misc.driveListShape(JSON.stringify(data).slice(0, 200)));
    }
    const files: DriveFile[] = data.files;
    return pickCanonicalDbFile(files);
  });
}

export async function downloadDbFile(): Promise<{ data: Uint8Array; modifiedTime: string } | null> {
  const file = await findDbFile();
  if (!file) return null;
  return withRetry('download', async () => {
    const token = await getToken();
    const url = `${DRIVE_API}/files/${file.id}?alt=media`;
    const res = await checkedFetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      if (res.status === 404) return null;
      throw new DriveError(res.status, t.misc.driveDownload(`${res.status} ${await res.text()}`));
    }
    const buf = await res.arrayBuffer();
    return { data: new Uint8Array(buf), modifiedTime: file.modifiedTime };
  });
}

export function multipart(metadata: object, type: string, data: Uint8Array) {
  const boundary = '----WealthTrackerBoundary' + crypto.randomUUID();
  const prefix = new TextEncoder().encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`,
  );
  const suffix = new TextEncoder().encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(prefix.length + data.length + suffix.length);
  body.set(prefix, 0);
  body.set(data, prefix.length);
  body.set(suffix, prefix.length + data.length);
  return { contentType: `multipart/related; boundary=${boundary}`, body };
}

export async function uploadDbFile(data: Uint8Array, existing: DriveFile | null): Promise<string> {
  // Another tab has newer data than this one.
  if (!(await ownsDatabase())) throw new Error(t.misc.openElsewhere);
  if (existing) {
    return withRetry('upload', async () => {
      const token = await getToken();
      const url = `${UPLOAD_API}/files/${existing.id}?uploadType=media&fields=id%2CmodifiedTime`;
      const res = await checkedFetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/x-sqlite3',
        },
        body: data as BodyInit,
      });
      if (!res.ok)
        throw new DriveError(res.status, t.misc.driveUpload(`${res.status} ${await res.text()}`));
      const result = await res.json();
      return result.modifiedTime || new Date().toISOString();
    });
  } else {
    return withRetry('create', async () => {
      const token = await getToken();
      const { contentType, body } = multipart(
        { name: DB_FILENAME, parents: ['appDataFolder'] },
        'application/x-sqlite3',
        data,
      );

      const url = `${UPLOAD_API}/files?uploadType=multipart&fields=id%2CmodifiedTime`;
      const res = await checkedFetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': contentType,
        },
        body: body as BodyInit,
      });
      if (!res.ok)
        throw new DriveError(res.status, t.misc.driveCreate(`${res.status} ${await res.text()}`));
      const result = await res.json();
      return result.modifiedTime || new Date().toISOString();
    });
  }
}

export async function getCloudModifiedTime(): Promise<string | null> {
  const file = await findDbFile();
  return file?.modifiedTime ?? null;
}

/** Takes the token: it is not usable by the app until this lookup has passed. */
export async function fetchAccount(token: string): Promise<Account | null> {
  try {
    const res = await fetch(`${DRIVE_API}/about?fields=user(emailAddress,displayName,photoLink)`, {
      headers: { Authorization: 'Bearer ' + token },
    });
    if (!res.ok) return null;
    const user = (await res.json())?.user;
    const email = user?.emailAddress;
    if (typeof email !== 'string' || !email) return null;
    return {
      email,
      name: typeof user.displayName === 'string' ? user.displayName : '',
      // Drive links a 64px image by default, too soft for a phone screen.
      photo: typeof user.photoLink === 'string' ? user.photoLink.replace(/=s64$/, '=s192') : '',
    };
  } catch {
    return null;
  }
}
