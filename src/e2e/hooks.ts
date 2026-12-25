// Importing main.ts boots the app, so exclude it.
const sourceModules = import.meta.glob([
  '../**/*.ts',
  '!../**/*.test.ts',
  '!../main.ts',
  '!../e2e/**',
  '!../test-support/**',
]);

export function loadSourceModule(path: string): Promise<unknown> {
  const key = path.replace(/^\/src\//, '../');
  const loader = sourceModules[key];
  if (!loader) return Promise.reject(new Error(`No bundled source module for ${path}`));
  return loader();
}

interface E2EHooks {
  load: typeof loadSourceModule;
}

const E2E_GLOBAL = '__wtE2E' as const;

export function installE2EHooks(): void {
  const hooks: E2EHooks = { load: loadSourceModule };
  (window as unknown as Record<string, E2EHooks>)[E2E_GLOBAL] = hooks;
}
