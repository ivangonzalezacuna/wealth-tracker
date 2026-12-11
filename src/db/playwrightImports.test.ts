import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(
  ['./*.ts', '../model/*.ts', '!./*.test.ts', '!../model/*.test.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

// Playwright runs the e2e fixtures in plain Node, so every module they import at runtime must be
// free of Vite-only imports such as `?url`. The fixtures start from these three modules.
const ROOTS = ['./accountData.ts', './idbLocation.ts', './schema.ts'];

// Glob keys are relative to this folder (`./x.ts`, `../model/x.ts`); a module in ../model is
// "model/x.ts" once the leading ".." is lifted.
function resolve(from: string, spec: string): string | undefined {
  const fromDir = from.startsWith('../') ? from.slice(3, from.lastIndexOf('/')) : 'db';
  const out = fromDir.split('/');
  for (const part of spec.split('/')) {
    if (part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  const path = out.join('/');
  const key = (ext: string) =>
    path.startsWith('db/') ? `./${path.slice(3)}${ext}` : `../${path}${ext}`;
  return [key('.ts'), key('/index.ts')].find((k) => k in sources);
}

function runtimeGraph(): string[] {
  const seen = new Set<string>();
  const stack = [...ROOTS];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = sources[file] ?? '';
    for (const match of source.matchAll(
      /^(?:import|export)\s(?!type\b)[^;]*?from\s+'(\.[^']*)'/gm,
    )) {
      const next = resolve(file, match[1]);
      if (next) stack.push(next);
    }
  }
  return [...seen];
}

describe('modules the Playwright fixtures load in Node', () => {
  it('reach the model modules and use no Vite-only imports', () => {
    const graph = runtimeGraph();
    expect(graph).toContain('../model/properties.ts');
    const offenders = graph.filter((file) =>
      /from\s+'[^']*\?(url|raw|worker)'/.test(sources[file] ?? ''),
    );
    expect(offenders).toEqual([]);
  });
});
