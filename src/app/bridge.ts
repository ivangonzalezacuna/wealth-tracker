import type { RestorePoint } from '../sync/restorePoints';
/** Avoids an import cycle. */
/** What to say when a connect does not go through, if not the wording for a save. */
export interface ConnectRefusal {
  failed: string;
  needsOwner(email: string): string;
}

export type Applied = 'done' | 'not-uploaded' | 'not-replaced';
export type RestoreRunner = (apply: () => Promise<Applied>) => Promise<Applied | undefined>;

export interface AppBridge {
  allowSyncWrite(): boolean;
  needsConnect(): boolean;
  connectForEdit(msgId: string, next?: string, refused?: ConnectRefusal): Promise<boolean>;
  hasSyncConflict(): boolean;
  openSyncConflictResolver(): Promise<void>;
  forceFullResync(): Promise<void>;
  exportBackup(): Promise<void>;
  deleteAllData(): Promise<boolean>;
  restoreFromBackup(file: File, run?: RestoreRunner): Promise<'cancelled' | 'busy' | Applied>;
  restoreFromPoint(
    point: RestorePoint,
    run?: RestoreRunner,
    opened?: () => Promise<boolean>,
  ): Promise<'cancelled' | 'busy' | Applied>;
}

const registered: Partial<AppBridge> = {};

export function registerBridge(handlers: Partial<AppBridge>): void {
  Object.assign(registered, handlers);
}

export function resetBridge(): void {
  for (const key of Object.keys(registered) as (keyof AppBridge)[]) delete registered[key];
}

function required<K extends keyof AppBridge>(name: K): NonNullable<AppBridge[K]> {
  const handler = registered[name];
  if (!handler) throw new Error(`App bridge "${name}" is not registered`);
  return handler as NonNullable<AppBridge[K]>;
}

export function allowSyncWrite(): boolean {
  return registered.allowSyncWrite?.() ?? true;
}

export function needsConnect(): boolean {
  return registered.needsConnect?.() ?? false;
}

export async function connectForEdit(
  msgId: string,
  next?: string,
  refused?: ConnectRefusal,
): Promise<boolean> {
  return (await registered.connectForEdit?.(msgId, next, refused)) ?? true;
}

export function hasSyncConflict(): boolean {
  return registered.hasSyncConflict?.() ?? false;
}

export async function openSyncConflictResolver(): Promise<void> {
  await registered.openSyncConflictResolver?.();
}

export function forceFullResync(): Promise<void> {
  return required('forceFullResync')();
}

export function exportBackup(): Promise<void> {
  return required('exportBackup')();
}

export function deleteAllData(): Promise<boolean> {
  return required('deleteAllData')();
}

export const restoreFromBackup: AppBridge['restoreFromBackup'] = (file, run) =>
  required('restoreFromBackup')(file, run);

export const restoreFromPoint: AppBridge['restoreFromPoint'] = (point, run, opened) =>
  required('restoreFromPoint')(point, run, opened);
