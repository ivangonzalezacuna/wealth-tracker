import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import privacyHtml from '../../privacy.html?raw';
import manifestJson from '../../public/manifest.json?raw';
import tokensCss from './tokens.css?raw';

const sheets = import.meta.glob<string>('./*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const sources = import.meta.glob<string>(['../**/*.ts', '!../**/*.test.ts', './*.css'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Aliases: `--name: var(--other)`. They reuse a token instead of repeating its colours. */
const aliases = [...tokensCss.matchAll(/^ {2}(--[\w-]+):\s*var\((--[\w-]+)\);/gm)].map(
  ([, name, target]) => ({ name, target }),
);

/** Colour tokens: every `--name: light-dark(a, b)` (or one shared hex) declared in the tokens file. */
const colourTokens = [...tokensCss.matchAll(/^ {2}(--[\w-]+):\s*([^;]+);/gm)]
  .map(([, name, value]) => ({ name, value }))
  .filter(({ value }) => /^(light-dark\(|#)/.test(value));

describe('design tokens', () => {
  it('are all read somewhere (numbered scales by their prefix)', () => {
    const text = Object.entries(sources)
      .map(([file, content]) => (file.endsWith('tokens.css') ? '' : content))
      .join('\n');
    const declared = [...tokensCss.matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]);
    const aliased = new Set(aliases.map((a) => a.target));
    const unused = declared.filter(
      (name) => !aliased.has(name) && !text.includes(name.replace(/\d+$/, '')),
    );
    expect(unused).toEqual([]);
  });

  it('define every colour once, as light-dark(light, dark) or one shared value', () => {
    expect(colourTokens.length).toBeGreaterThan(30);
    const names = colourTokens.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('are not redeclared on :root in any other stylesheet', () => {
    const names = new Set(colourTokens.map((t) => t.name));
    const offenders: string[] = [];
    for (const [file, css] of Object.entries(sheets)) {
      if (file.endsWith('tokens.css')) continue;
      for (const [, selector, body] of css.matchAll(/([^{}]*:root[^{}]*)\{([^{}]*)\}/g)) {
        for (const [, name] of body.matchAll(/(--[\w-]+)\s*:/g)) {
          if (names.has(name)) offenders.push(`${file}: ${selector.trim()} sets ${name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('match the static copies that cannot read CSS: theme-color metas and manifest', () => {
    const bg = tokensCss.match(/--bg:\s*light-dark\((#\w+),\s*(#\w+)\)/);
    expect(bg).not.toBeNull();
    const [, light, dark] = bg as RegExpMatchArray;
    for (const html of [indexHtml, privacyHtml]) {
      expect(html).toContain(`media="(prefers-color-scheme: light)" content="${light}"`);
      expect(html).toContain(`media="(prefers-color-scheme: dark)" content="${dark}"`);
    }
    const manifest = JSON.parse(manifestJson);
    expect(manifest.theme_color).toBe(light);
    expect(manifest.background_color).toBe(light);
  });

  it('are the only place that decides light or dark: no other stylesheet switches on the theme', () => {
    const offenders = Object.entries(sheets)
      .filter(([path]) => !path.endsWith('tokens.css'))
      .filter(([, css]) => /prefers-color-scheme|data-theme|light-dark\(/.test(css))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('never give two names the same pair of colours', () => {
    const byValue = new Map<string, string[]>();
    for (const { name, value } of colourTokens) {
      byValue.set(value, [...(byValue.get(value) ?? []), name]);
    }
    const duplicates = [...byValue.values()].filter((names) => names.length > 1);
    expect(duplicates).toEqual([]);
  });

  it('point every alias at a token that exists', () => {
    const declared = new Set([...tokensCss.matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]));
    expect(aliases.length).toBeGreaterThan(0);
    for (const { target } of aliases) expect(declared.has(target)).toBe(true);
  });

  it('keep the series colours readable on the surface in both themes', () => {
    const pair = (name: string) => {
      const v = colourTokens.find((t) => t.name === name)?.value ?? '';
      const m = /light-dark\((#\w+),\s*(#\w+)\)/.exec(v);
      if (!m) throw new Error(`${name} is not a light-dark pair`);
      return { light: m[1], dark: m[2] };
    };
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const surface = pair('--surface');
    const series = [1, 2, 3, 4, 5, 6].map((i) => ({ name: `--chart-${i}`, min: 4.3 }));
    const goals = [1, 2, 3, 4].map((i) => ({ name: `--goal-${i}`, min: 3.5 }));
    for (const { name, min } of [...series, ...goals]) {
      const { light, dark } = pair(name);
      expect(ratio(light, surface.light), `${name} light`).toBeGreaterThanOrEqual(min);
      expect(ratio(dark, surface.dark), `${name} dark`).toBeGreaterThanOrEqual(min);
    }
  });

  it('use one documented set of breakpoints', () => {
    const allowed = new Set([360, 480, 640, 1000, 1200]);
    const used = new Set<number>();
    for (const [file, css] of Object.entries(sheets)) {
      if (file.endsWith('tokens.css')) continue;
      for (const m of css.matchAll(/@media[^{]*/g)) {
        for (const w of m[0].matchAll(/width\s*(?:<=|>=|<|>)\s*(\d+)px/g)) used.add(Number(w[1]));
        expect(m[0], file).not.toMatch(/(?:min|max)-width/);
      }
    }
    expect([...used].filter((w) => !allowed.has(w))).toEqual([]);
  });
});
