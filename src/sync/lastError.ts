/** Kept on this device only. Step and HTTP status, never a message or a response body. */
const KEY = 'wt_last_sync_error';
const STEPS = [
  'list',
  'download',
  'upload',
  'create',
  'pull',
  'push',
  'review',
  'delete',
  'mark',
] as const;

export type SyncStep = (typeof STEPS)[number];

export interface LastSyncError {
  step: SyncStep;
  status?: number;
}

/** `operation` names the step when the failure did not come from a Drive request. */
export function recordSyncError(err: unknown, operation: SyncStep): void {
  const { step = operation, status } = (err ?? {}) as Partial<LastSyncError>;
  try {
    localStorage.setItem(KEY, JSON.stringify({ step, status }));
  } catch {}
}

export function readSyncError(): LastSyncError | null {
  try {
    const { step, status } = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {};
    if (!STEPS.includes(step)) return null;
    return Number.isInteger(status) ? { step, status } : { step };
  } catch {
    return null;
  }
}
