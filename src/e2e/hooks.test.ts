import { describe, it, expect } from 'vitest';
import { loadSourceModule } from './hooks';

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
  // The production bundle has no /src URLs.
  it.each(Object.entries(specs))('%s has no direct source imports', (_file, source) => {
    expect(source).not.toMatch(/await import\(/);
    expect(source).not.toMatch(/import\(\s*['"`]\/src\//);
  });
});
