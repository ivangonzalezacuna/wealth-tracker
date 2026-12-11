/**
 * Calls from the settings views into main.ts and app/restore.ts. Those modules own the sync
 * lock and the backup flow but import the views, so the views reach them through this
 * registry instead of importing them back.
 */
export interface AppBridge {
  allowSyncWrite(): boolean;
  hasSyncConflict(): boolean;
  openSyncConflictResolver(): Promise<void>;
  forceFullResync(): Promise<void>;
  exportBackup(): Promise<void>;
  restoreFromBackup(file: File): Promise<'cancelled' | 'done'>;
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

/** Writes are allowed unless a registered guard says no. */
export function allowSyncWrite(): boolean {
  return registered.allowSyncWrite?.() ?? true;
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

export function restoreFromBackup(file: File): Promise<'cancelled' | 'done'> {
  return required('restoreFromBackup')(file);
}
