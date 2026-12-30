/**
 * Restore points: gzipped database copies kept beside the database on Drive.
 * Each is queued on this device first, and uploaded once a sync went through.
 */
import { isSignedIn } from '../auth/google';
import { buildBackup, validateBackup, type BackupFile } from '../backup/exportImport';
import {
  AREAS,
  currentResetId,
  exportDb,
  inspectCopy,
  loadPointQueue,
  openCopy,
  updatePointQueue,
} from '../db/connection';
import { readFinancialData } from '../db/accountData';
import { readHoldings } from '../db/repositories/config';
import { readFxRates } from '../db/repositories/fxRates';
import { readTransactions } from '../db/repositories/transactions';
import { isDevelopment } from '../env';
import { t } from '../i18n';
import { currentMonth, fmtMon } from '../utils';
import { downloadDbFile } from './drive';
import {
  deletePointFile,
  downloadPointFile,
  listPointFiles,
  pointFileName,
  writePointFile,
  type PointFile,
} from './restoreDrive';

export type PointReason =
  | 'month'
  | 'import'
  | 'restore'
  | 'account'
  | 'holding'
  | 'snapshot'
  | 'transactions'
  | 'conflict';

export interface RestorePoint {
  id: string;
  reason: PointReason;
  at: string;
  month: string;
  reset: string;
  schema: number;
  snapshots: number;
  transactions: number;
  accounts: number;
  holdings: number;
  /** A short hash per area: what differs, and whether a conflict is kept already. */
  parts: string;
  fileId?: string;
}

interface QueuedPoint extends RestorePoint {
  data: Uint8Array;
}

export function pointName(point: RestorePoint): string {
  return point.reason === 'month'
    ? t.settings.points.monthly(fmtMon(point.month))
    : (t.settings.points.reasons[point.reason] ?? point.reason);
}

const KEEP_MONTHS = 13;
const KEEP_BEFORE = 10;
const LIST_MAX_AGE_MS = 60_000;

let _chain: Promise<unknown> = Promise.resolve();
let _listed: { at: number; files: PointFile[] } | null = null;
let _version = 0;
let _onChange = () => {};
/** The last list lacked Drive's points, so the next sync redraws it. */
let _incomplete = false;

export function onPointsChanged(fn: () => void): void {
  _onChange = fn;
}

function changed(): void {
  _version++;
  _listed = null;
  _onChange();
}

/** One Drive job at a time, so two cannot both create the same point. */
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = _chain.then(job, job);
  _chain = run.catch(() => {});
  return run;
}

const isMonth = (p: RestorePoint) => p.reason === 'month';
/** A month holds one point, so there the month is what identifies it. */
const slot = (p: RestorePoint) => (isMonth(p) ? p.month : p.id);
const newestFirst = (a: RestorePoint, b: RestorePoint) => b.at.localeCompare(a.at);

async function pipe(data: Uint8Array, through: CompressionStream | DecompressionStream) {
  const stream = new Response(data as BodyInit).body!.pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const sameConflict = (kept: RestorePoint, next: RestorePoint) =>
  next.reason === 'conflict' &&
  kept.reason === 'conflict' &&
  kept.reset === next.reset &&
  kept.parts === next.parts;

async function enqueue(
  reason: PointReason,
  data: Uint8Array,
  at: string,
  month: string,
): Promise<boolean> {
  const info = await inspectCopy(data);
  if (info.empty) return false;
  const entry: QueuedPoint = {
    id: crypto.randomUUID(),
    reason,
    at,
    month,
    reset: info.resetId,
    schema: info.schema,
    snapshots: info.snapshots,
    transactions: info.transactions,
    accounts: info.accounts,
    holdings: info.holdings,
    parts: info.parts,
    data: await pipe(data, new CompressionStream('gzip')),
  };
  let kept = true;
  await updatePointQueue<QueuedPoint>((queue) => {
    if (queue.some((p) => sameConflict(p, entry))) {
      kept = false;
      return queue;
    }
    if (reason !== 'month') {
      const before = [...queue.filter((p) => !isMonth(p)), entry].slice(-KEEP_BEFORE);
      return [...queue.filter(isMonth), ...before];
    }
    // Only the same month is replaced, so an earlier month stays as it ended.
    const same = queue.find((p) => isMonth(p) && p.month === month);
    if (same && same.at > at) return queue;
    const months = [...queue.filter((p) => isMonth(p) && p !== same), entry]
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-KEEP_MONTHS);
    return [...queue.filter((p) => !isMonth(p)), ...months];
  });
  return kept;
}

/** Call before a change that removes or replaces data. Never stops the change. */
export async function keepPoint(
  reason: Exclude<PointReason, 'month'>,
  data: Uint8Array | null = exportDb(),
): Promise<void> {
  if (!data) return;
  try {
    if (await enqueue(reason, data, new Date().toISOString(), currentMonth())) changed();
  } catch (err) {
    console.warn('[restore-points] point not kept:', err);
  }
}

/** Kept at the change, not at the upload, which may only happen in a later month. */
export async function keepMonth(data: Uint8Array | null = exportDb()): Promise<void> {
  if (!data) return;
  // Read now, so a slow queue cannot move the copy into the next month.
  const at = new Date().toISOString();
  const month = currentMonth();
  try {
    await enqueue('month', data, at, month);
  } catch (err) {
    console.warn('[restore-points] monthly point not kept:', err);
  }
}

export async function noteUpload(data: Uint8Array): Promise<void> {
  await keepMonth(data);
  await flushPoints();
}

/** For when this device's changes are given up, so no month is saved with them. */
export function dropQueuedMonths(): Promise<void> {
  return updatePointQueue<QueuedPoint>((queue) => queue.filter((p) => !isMonth(p))).catch(
    (err: unknown) => console.warn('[restore-points] monthly point not dropped:', err),
  );
}

const canReachDrive = () => isSignedIn() && navigator.onLine !== false;

export function flushPoints(): Promise<void> {
  return serial(() =>
    upload().catch((err) => console.warn('[restore-points] upload failed:', err)),
  );
}

const toPoint = ({ id, appProperties: p }: PointFile): RestorePoint => ({
  ...(p as unknown as RestorePoint),
  // Drive drops empty values.
  reset: p.reset ?? '',
  parts: p.parts ?? '',
  schema: Number(p.schema),
  snapshots: Number(p.snapshots),
  transactions: Number(p.transactions),
  accounts: Number(p.accounts),
  holdings: Number(p.holdings),
  fileId: id,
});

const toProperties = ({ data: _data, ...point }: QueuedPoint): Record<string, string> =>
  Object.fromEntries(Object.entries(point).map(([key, value]) => [key, String(value)]));

/**
 * Removes points from before the latest reset. Drive's own database decides,
 * read after the listing: this device may not have seen that reset yet.
 */
async function purgeReset(files: PointFile[], reset: string): Promise<PointFile[]> {
  if (files.every((f) => toPoint(f).reset === reset)) return files;
  const cloud = await downloadDbFile();
  const current = cloud && (await inspectCopy(cloud.data)).resetId;
  if (!current) return files;
  const kept: PointFile[] = [];
  for (const file of files) {
    if (toPoint(file).reset === current) kept.push(file);
    else await deletePointFile(file);
  }
  return kept;
}

async function upload(): Promise<void> {
  const queue = await loadPointQueue<QueuedPoint>();
  if (!canReachDrive()) return;
  if (!queue.length) {
    if (_incomplete) changed();
    return;
  }
  const reset = await currentResetId();
  let files = await purgeReset(await listPointFiles(), reset);
  for (const entry of queue) {
    const stillQueued = (await loadPointQueue<QueuedPoint>()).some((p) => p.id === entry.id);
    if (!stillQueued) continue;
    const there = files
      .map(toPoint)
      .sort(newestFirst)
      .find((p) => slot(p) === slot(entry) || sameConflict(p, entry));
    // A before point that is there already only lost its answer.
    if (entry.reset === reset && (!there || (isMonth(entry) && there.at <= entry.at))) {
      const written = await writePointFile(
        pointFileName(isMonth(entry) ? 'month' : 'before', slot(entry)),
        toProperties(entry),
        entry.data,
        files.find((f) => f.id === there?.fileId) ?? null,
      );
      files = [...files.filter((f) => f.id !== written.id), written];
    }
    await updatePointQueue<QueuedPoint>((q) => q.filter((p) => p.id !== entry.id));
  }
  const keep = new Set(retained(files.map(toPoint)).map((p) => p.fileId));
  for (const file of files) {
    if (!keep.has(file.id)) await deletePointFile(file);
  }
  changed();
}

function retained(points: RestorePoint[]): RestorePoint[] {
  const seen = new Set<string>();
  const unique = [...points].sort(newestFirst).filter((p) => {
    if (seen.has(slot(p))) return false;
    seen.add(slot(p));
    return true;
  });
  const months = unique
    .filter(isMonth)
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, KEEP_MONTHS);
  const before = unique.filter((p) => !isMonth(p)).slice(0, KEEP_BEFORE);
  return [...months, ...before].sort(newestFirst);
}

export interface PointList {
  points: RestorePoint[];
  missing: 'offline' | Error | null;
  now: DataShape | null;
}

type Area = (typeof AREAS)[number];
export type DataShape = Pick<
  RestorePoint,
  'accounts' | 'holdings' | 'snapshots' | 'transactions' | 'parts'
>;
/** `delta` is how many more the point has; 0 means same number, other content. */
export type PointChange = { area: Area; delta: number };

export function pointChanges(point: DataShape, now: DataShape): PointChange[] {
  const before = point.parts.split(',');
  const current = now.parts.split(',');
  return AREAS.flatMap((area, i) => {
    const delta = area === 'settings' ? 0 : point[area] - now[area];
    return delta || before[i] !== current[i] ? [{ area, delta }] : [];
  });
}

export async function listPoints(): Promise<PointList> {
  const queued = (await loadPointQueue<QueuedPoint>()).map(({ data: _data, ...point }) => point);
  let files: PointFile[] = [];
  let missing: PointList['missing'] = null;
  if (!canReachDrive()) missing = 'offline';
  else {
    try {
      if (!_listed || Date.now() - _listed.at > LIST_MAX_AGE_MS) {
        const asked = _version;
        const found = await listPointFiles();
        // The points changed while Drive answered, so this list is out of date.
        if (asked !== _version) return listPoints();
        _listed = { at: Date.now(), files: found };
      }
      files = _listed.files;
    } catch (err) {
      missing = err as Error;
    }
  }
  _incomplete = missing !== null;
  const reset = await currentResetId();
  // This month's point only repeats the data on screen until the month ends.
  const running = currentMonth();
  const points = [...queued, ...files.map(toPoint)].filter(
    (p) => (!reset || p.reset === reset) && !(isMonth(p) && p.month >= running),
  );
  const data = exportDb();
  return { points: retained(points), missing, now: data ? await inspectCopy(data) : null };
}

// Downloads kept for this visit, so a point fetched ahead opens without waiting.
const _downloads = new Map<string, Promise<Uint8Array | null>>();

function download(fileId: string, at: string): Promise<Uint8Array | null> {
  // This month's file is rewritten in place, so its time is part of the key.
  const key = `${fileId}|${at}`;
  let data = _downloads.get(key);
  if (!data) {
    data = downloadPointFile(fileId);
    _downloads.set(key, data);
    data.catch(() => _downloads.delete(key));
  }
  return data;
}

export function prefetchPoints(points: RestorePoint[]): void {
  for (const point of points) {
    if (point.fileId && canReachDrive()) download(point.fileId, point.at).catch(() => {});
  }
}

async function packedData(point: RestorePoint): Promise<Uint8Array | null> {
  const queued = (await loadPointQueue<QueuedPoint>()).find((p) => p.id === point.id);
  if (queued) return queued.data;
  // A point listed while still queued has been uploaded since, so look for its file.
  const fileId =
    point.fileId ?? (await listPointFiles()).find((f) => f.appProperties.id === point.id)?.id;
  return fileId ? download(fileId, point.at) : null;
}

export async function readPoint(point: RestorePoint): Promise<BackupFile> {
  const packed = await packedData(point);
  if (!packed) throw new Error(t.settings.points.gone);
  const db = await openCopy(await pipe(packed, new DecompressionStream('gzip')));
  try {
    const { accounts, snapshots, settings } = readFinancialData(db);
    const meta = db.exec("SELECT key, value FROM meta WHERE key LIKE 'import:%'")[0]?.values ?? [];
    const backup = buildBackup(
      {
        accounts,
        holdings: readHoldings(db),
        settings,
        snapshots,
        transactions: readTransactions(db),
        importMeta: Object.fromEntries(
          meta.map(([key, value]) => [String(key).slice('import:'.length), String(value)]),
        ),
        fxRates: readFxRates(db),
      },
      isDevelopment(),
    );
    backup.exportedAt = point.at;
    const valid = validateBackup(backup);
    if (!valid) throw new Error(t.misc.notBackup);
    return valid;
  } finally {
    db.close();
  }
}

export function clearPointQueue(): Promise<void> {
  return updatePointQueue(() => []).catch((err: unknown) =>
    console.warn('[restore-points] queue not cleared:', err),
  );
}

/** For Delete all data. What fails here is removed by the next upload. */
export function deleteAllPoints(): Promise<void> {
  return serial(async () => {
    await clearPointQueue();
    try {
      for (const file of await listPointFiles()) await deletePointFile(file);
    } catch (err) {
      console.warn('[restore-points] points not deleted:', err);
    }
    changed();
  });
}
