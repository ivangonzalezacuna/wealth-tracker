export type UserThemePref = 'light' | 'dark' | 'system';
const USER_THEME_KEY = 'wt-theme';

export function getUserThemePref(): UserThemePref {
  try {
    const v = localStorage.getItem(USER_THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {}
  return 'system';
}

export function setUserTheme(pref: UserThemePref): void {
  try {
    localStorage.setItem(USER_THEME_KEY, pref);
  } catch {}
  applyTheme(pref);
  for (const fn of _themeListeners) fn();
}

export function applyTheme(pref: UserThemePref): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', pref);
  syncThemeColor();
}

function syncThemeColor(): void {
  const { bg } = readColorTokens({ bg: '--bg' });
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = toHex(bg);
}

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

export function readSeriesPalette(): string[] {
  return readIndexed('--chart-', 6);
}

export function readGoalPalette(): string[] {
  return readIndexed('--goal-', 4);
}

function readIndexed(prefix: string, count: number): string[] {
  const names = Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
  const resolved = readColorTokens(Object.fromEntries(names.map((n) => [n, n])));
  return names.map((n) => resolved[n] || `var(${n})`);
}

function toHex(color: string): string {
  const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(color.trim());
  if (!m) return color;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}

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

export function onThemeChange(fn: ThemeChangeListener): () => void {
  _ensureMediaQueryListener();
  _themeListeners.add(fn);
  return () => _themeListeners.delete(fn);
}

export function resetThemeListenersForTests(): void {
  _themeListeners.clear();
  _mq = null;
}
