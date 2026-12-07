import { describe, it, expect } from 'vitest';
import { loadSourceModule } from './hooks';

// The spec sources, inlined at build time (no Node file access needed).
const specs = import.meta.glob<string>('../../tests/e2e/*.spec.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('e2e source module loader', () => {
  it('loads a bundled source module by its /src path', async () => {
    const db = (await loadSourceModule('/src/db/index.ts')) as Record<string, unknown>;
    expect(typeof db.getDb).toBe('function');
  });

  it('rejects a path that is not bundled', async () => {
    await expect(loadSourceModule('/src/does/not/exist.ts')).rejects.toThrow(
      'No bundled source module',
    );
  });
});

describe('e2e specs use the loader', () => {
  // A spec that imports source modules directly breaks against the production bundle, which has
  // no /src URLs. Specs must load them through window.__wtE2E.load instead.
  it.each(Object.entries(specs))('%s has no direct source imports', (_file, source) => {
    expect(source).not.toMatch(/await import\(/);
    expect(source).not.toMatch(/import\(\s*['"`]\/src\//);
  });
});
