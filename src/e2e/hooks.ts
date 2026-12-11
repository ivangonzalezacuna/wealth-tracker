/**
 * Test-only access to source modules for the end-to-end suite.
 *
 * Loaded only by the e2e build (`vite build --mode e2e`). main.ts imports it behind a
 * build-mode check, so production bundles never contain it.
 *
 * Tests need app modules (database, charts, sync lock, ...) inside the page. The production
 * bundle has no `/src/...` URLs, so `load('/src/db/index.ts')` resolves the path against the
 * bundled source modules instead. Module instances are shared with the running app.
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
