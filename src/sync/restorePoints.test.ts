import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PointFile } from './restoreDrive';

const device = vi.hoisted(() => ({
  queue: [] as unknown[],
  reset: '',
  cloudReset: '',
  signedIn: true,
}));
const drive = vi.hoisted(() => ({
  files: new Map<string, { name: string; appProperties: Record<string, string> }>(),
  fail: false,
  created: 0,
  hold: null as Promise<void> | null,
}));

vi.mock('../auth/google', () => ({ isSignedIn: () => device.signedIn, getToken: vi.fn() }));
vi.mock('../db/connection', () => ({
  exportDb: () => new Uint8Array([1]),
  loadPointQueue: async () => [...device.queue],
  updatePointQueue: async (change: (queue: unknown[]) => unknown[]) => {
    device.queue = change(device.queue);
  },
  currentResetId: async () => device.reset,
  AREAS: ['accounts', 'holdings', 'snapshots', 'transactions', 'settings'],
  inspectCopy: async (data: Uint8Array) => ({
    resetId: data[1] === 9 ? device.cloudReset : device.reset,
    schema: 19,
    snapshots: 1,
    transactions: data[0],
    empty: data[0] === 0,
    accounts: 0,
    holdings: 0,
    parts: String(data[0]),
  }),
  openCopy: vi.fn(),
}));
vi.mock('./drive', () => ({
  downloadDbFile: async () => ({ data: new Uint8Array([1, 9]) }),
}));
vi.mock('./restoreDrive', async (original) => ({
  ...(await original<typeof import('./restoreDrive')>()),
  listPointFiles: async () => {
    // What is listed is as of the request, however late the answer is.
    const found = [...drive.files].map(([id, file]) => ({ id, ...structuredClone(file) }));
    const hold = drive.hold;
    drive.hold = null;
    await hold;
    return found;
  },
  writePointFile: async (
    name: string,
    appProperties: Record<string, string>,
    _data: Uint8Array,
    existing: PointFile | null,
  ) => {
    if (drive.fail) throw new Error('offline');
    const id = existing?.id ?? `f${++drive.created}`;
    drive.files.set(id, { name, appProperties });
    return { id, name, appProperties };
  },
  deletePointFile: async (file: PointFile) => void drive.files.delete(file.id),
}));

const data = (transactions: number) => new Uint8Array([transactions]);
const onDrive = () =>
  [...drive.files.values()]
    .map(({ appProperties: p }) => `${p.reason} ${p.month} ${p.transactions}`)
    .sort();

async function points() {
  return import('./restorePoints');
}

describe('restore points', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 10));
    Object.assign(device, { queue: [], reset: '', cloudReset: '', signedIn: true });
    drive.files.clear();
    drive.fail = false;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps one point per month, which freezes when the month ends', async () => {
    const { noteUpload } = await points();
    await noteUpload(data(1));
    await noteUpload(data(2));
    expect(onDrive()).toEqual(['month 2026-10 2']);

    vi.setSystemTime(new Date(2026, 10, 1));
    await noteUpload(data(3));
    expect(onDrive()).toEqual(['month 2026-10 2', 'month 2026-11 3']);
  });

  it('uploads each month that waited for Drive', async () => {
    const { noteUpload, flushPoints } = await points();
    drive.fail = true;
    await noteUpload(data(1));
    vi.setSystemTime(new Date(2026, 10, 1));
    await noteUpload(data(2));
    expect(onDrive()).toEqual([]);

    drive.fail = false;
    await flushPoints();
    expect(onDrive()).toEqual(['month 2026-10 1', 'month 2026-11 2']);
    expect(device.queue).toEqual([]);
  });

  it('does not replace a later state from another device with an older one', async () => {
    const { noteUpload, flushPoints } = await points();
    drive.fail = true;
    await noteUpload(data(1));
    const waiting = device.queue;
    device.queue = [];
    drive.fail = false;
    vi.setSystemTime(new Date(2026, 9, 20));
    await noteUpload(data(2));

    device.queue = waiting;
    await flushPoints();
    expect(onDrive()).toEqual(['month 2026-10 2']);
  });

  it('keeps the newest thirteen months and ten before-change points', async () => {
    const { noteUpload, keepPoint, flushPoints } = await points();
    for (let month = 0; month < 15; month++) {
      vi.setSystemTime(new Date(2026, month, 5));
      await noteUpload(data(1));
    }
    for (let n = 1; n <= 12; n++) {
      vi.setSystemTime(new Date(2027, 2, n));
      await keepPoint('import', data(n));
      await flushPoints();
    }
    const kept = onDrive();
    expect(kept.filter((p) => p.startsWith('month'))).toHaveLength(13);
    expect(kept).not.toContain('month 2026-02 1');
    expect(kept.filter((p) => p.startsWith('import'))).toHaveLength(10);
    expect(kept).not.toContain('import 2027-03 2');
  });

  it('lists a month only once it has ended', async () => {
    const { noteUpload, listPoints } = await points();
    await noteUpload(data(1));
    expect((await listPoints()).points).toEqual([]);

    vi.setSystemTime(new Date(2026, 10, 1));
    expect((await listPoints()).points.map((p) => p.month)).toEqual(['2026-10']);

    // Saved by a device whose clock is already a month further.
    vi.setSystemTime(new Date(2026, 8, 30));
    expect((await listPoints()).points).toEqual([]);
  });

  it('lists a point uploaded while an earlier listing was on its way', async () => {
    const { keepPoint, flushPoints, listPoints } = await points();
    let answer = () => {};
    drive.hold = new Promise((resolve) => (answer = resolve));
    const early = listPoints();
    await vi.waitFor(() => expect(drive.hold).toBeNull());
    await keepPoint('import', data(1));
    await flushPoints();
    answer();

    expect((await early).points).toHaveLength(1);
    expect((await listPoints()).points).toHaveLength(1);
  });

  it('keeps a month at the change, though its upload comes in the next one', async () => {
    const { keepMonth, noteUpload } = await points();
    await keepMonth(data(2));
    expect(onDrive()).toEqual([]);

    vi.setSystemTime(new Date(2026, 10, 1));
    await noteUpload(data(3));
    expect(onDrive()).toEqual(['month 2026-10 2', 'month 2026-11 3']);
  });

  it('saves no month with changes that were given up', async () => {
    const { keepMonth, keepPoint, dropQueuedMonths, flushPoints } = await points();
    await keepMonth(data(2));
    await keepPoint('conflict', data(2));
    await dropQueuedMonths();
    await flushPoints();
    expect(onDrive()).toEqual(['conflict 2026-10 2']);
  });

  it('keeps a retried conflict once, queued or already on Drive', async () => {
    const { keepPoint, flushPoints } = await points();
    await keepPoint('import', data(1));
    await keepPoint('conflict', data(2));
    await keepPoint('conflict', data(3));
    await keepPoint('conflict', data(2));
    expect(device.queue).toHaveLength(3);

    await flushPoints();
    await keepPoint('conflict', data(3));
    await flushPoints();
    expect(onDrive()).toEqual(['conflict 2026-10 2', 'conflict 2026-10 3', 'import 2026-10 1']);
    expect(device.queue).toEqual([]);
  });

  it('keeps nothing of an empty database', async () => {
    const { keepPoint } = await points();
    await keepPoint('restore', data(0));
    expect(device.queue).toEqual([]);
  });

  it('drops points from before a reset, queued or on Drive', async () => {
    const { noteUpload, keepPoint, flushPoints } = await points();
    await noteUpload(data(1));
    device.signedIn = false;
    await keepPoint('import', data(2));

    device.signedIn = true;
    device.reset = device.cloudReset = 'after';
    await flushPoints();
    expect(onDrive()).toEqual([]);
    expect(device.queue).toEqual([]);
  });

  it('leaves newer points alone when this device has not seen the reset', async () => {
    const { noteUpload, keepPoint, flushPoints } = await points();
    device.reset = device.cloudReset = 'after';
    await noteUpload(data(1));

    device.reset = '';
    await keepPoint('import', data(2));
    await flushPoints();
    expect(onDrive()).toContain('month 2026-10 1');
  });
});
