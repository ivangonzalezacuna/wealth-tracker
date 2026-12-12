/**
 * Lets e2e tests load bundled source modules by `/src/...` path, sharing the running app's
 * instances. Included only by `vite build --mode e2e`, never in production.
 */

// Every source module except tests and the entry point. main.ts boots the app when loaded,
// so tests must never import it. Vite bundles these as lazy chunks in the e2e build.
const sourceModules = import.meta.glob([
  '../**/*.ts',
  '!../**/*.test.ts',
  '!../main.ts',
  '!../e2e/**',
  '!../test-support/**',
]);

/** Loads a source module by its `/src/...` path, as tests write it. */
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
