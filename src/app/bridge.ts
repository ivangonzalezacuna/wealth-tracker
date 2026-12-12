/**
 * Lets the settings views call main.ts and app/restore.ts, which import the views, without an
 * import cycle. Those modules register handlers at load.
 */
export interface AppBridge {
  allowSyncWrite(): boolean;
  hasSyncConflict(): boolean;
  openSyncConflictResolver(): Promise<void>;
  forceFullResync(): Promise<void>;
  exportBackup(): Promise<void>;
  restoreFromBackup(
    file: File,
    run?: (apply: () => Promise<true>) => Promise<true | undefined>,
  ): Promise<'cancelled' | 'busy' | 'done'>;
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

export const restoreFromBackup: AppBridge['restoreFromBackup'] = (file, run) =>
  required('restoreFromBackup')(file, run);
