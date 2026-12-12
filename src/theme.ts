export type UserThemePref = 'light' | 'dark' | 'system';
const USER_THEME_KEY = 'wt-theme';

/** Read the persisted user theme preference. Returns 'system' if none is stored. */
export function getUserThemePref(): UserThemePref {
  try {
    const v = localStorage.getItem(USER_THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    // localStorage unavailable (e.g. in tests without jsdom)
  }
  return 'system';
}

/**
 * Persist a user theme preference, apply a `data-theme` attribute to `<html>`,
 * and notify all theme-change listeners so chart canvases re-render.
 */
export function setUserTheme(pref: UserThemePref): void {
  try {
    localStorage.setItem(USER_THEME_KEY, pref);
  } catch {
    // ignore
  }
  applyTheme(pref);
  for (const fn of _themeListeners) fn();
}

/** Shows the preference on this page, including the browser chrome, without saving it. */
export function applyTheme(pref: UserThemePref): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', pref);
  syncThemeColor();
}

/** Match the browser/OS chrome (status bar, task switcher) to the page background. */
function syncThemeColor(): void {
  const { bg } = readColorTokens({ bg: '--bg' });
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = toHex(bg);
}

/** Resolves colour tokens to concrete colours with a probe element; raw values when there is no stylesheet. */
export function readColorTokens<K extends string>(names: Record<K, string>): Record<K, string> {
  const out = {} as Record<K, string>;
  if (typeof document === 'undefined') {
    for (const key of Object.keys(names) as K[]) out[key] = '';
    return out;
  }
  const root = document.documentElement;
  const rootStyle = getComputedStyle(root);
  const probe = document.createElement('span');
  probe.hidden = true;
  root.append(probe);
  for (const key of Object.keys(names) as K[]) {
    probe.style.color = `var(${names[key]})`;
    out[key] = getComputedStyle(probe).color || rootStyle.getPropertyValue(names[key]).trim();
  }
  probe.remove();
  return out;
}

/** The categorical series colours (--chart-1..6) for the active theme. */
export function readSeriesPalette(): string[] {
  return readIndexed('--chart-', 6);
}

/** The goal deadline colours (--goal-1..4) for the active theme. */
export function readGoalPalette(): string[] {
  return readIndexed('--goal-', 4);
}

function readIndexed(prefix: string, count: number): string[] {
  const names = Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
  const resolved = readColorTokens(Object.fromEntries(names.map((n) => [n, n])));
  return names.map((n) => resolved[n] || `var(${n})`);
}

/** "rgb(247, 244, 236)" or "#f7f4ec" as #rrggbb, for places that only take hex (meta tags). */
function toHex(color: string): string {
  const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(color.trim());
  if (!m) return color;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}

// Colours resolve at render time, so CSS follows an OS theme switch by itself. Chart canvases bake
// colours in at creation, so callers subscribe here to redraw them.
type ThemeChangeListener = () => void;
const _themeListeners = new Set<ThemeChangeListener>();
let _mq: MediaQueryList | null = null;

function _ensureMediaQueryListener(): void {
  if (_mq || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  _mq = window.matchMedia('(prefers-color-scheme: dark)');
  const notify = () => {
    syncThemeColor();
    for (const fn of _themeListeners) fn();
  };
  _mq.addEventListener('change', notify);
}

/** Subscribe to OS/browser dark-mode changes. Returns an unsubscribe function. */
export function onThemeChange(fn: ThemeChangeListener): () => void {
  _ensureMediaQueryListener();
  _themeListeners.add(fn);
  return () => _themeListeners.delete(fn);
}

/** Exported only for tests - clears listener state between test cases. */
export function resetThemeListenersForTests(): void {
  _themeListeners.clear();
  _mq = null;
}
