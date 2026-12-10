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
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', pref);
    syncThemeColor();
  }
  for (const fn of _themeListeners) fn();
}

/** Match the browser/OS chrome (status bar, task switcher) to the page background. */
function syncThemeColor(): void {
  const bg = resolvedT().bg;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = bg;
}

/** Shared design tokens used from TS - mirror the CSS :root tokens in styles.css. */
export const T = {
  bg: '#f7f4ec',
  surface: '#fdfcf8',
  surface3: '#eae5d6',
  ink: '#1f2937',
  ink2: '#4b5563',
  ink3: '#667085',
  ink4: '#646d7d',
  line: '#e3ddce',
  line2: '#cfc8b5',
  brand: '#0b2d4b',
  brandBorder: '#5e7f99',
  brandWeak: '#e5eaec',
  brandChart: '#0b2d4b',
  series2: '#547a99',
  series3: '#9aabb9',
  pos: '#0f6e56',
  neg: '#a32d2d',
  warn: '#ba7517',
  white: '#fff',
} as const;

/** Runtime dark-mode resolution for inline colours computed at render time. */
export function resolvedT(): Record<keyof typeof T, string> {
  const pref = getUserThemePref();
  const dark =
    pref === 'dark' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (!dark) return T;
  return {
    ...T,
    bg: '#171d23',
    surface: '#202a33',
    surface3: '#2b3945',
    line: '#35434f',
    line2: '#465662',
    ink: '#f2f1ed',
    ink2: '#b6c0c8',
    ink3: '#8f9da8',
    ink4: '#8794a0',
    brand: '#9dbad1',
    brandBorder: '#3c6585',
    brandWeak: '#163851',
    brandChart: '#d9e1e7',
    series2: '#86a7c0',
    series3: '#587c96',
    pos: '#64c6a0',
    neg: '#f0938b',
    warn: '#e0a93b',
    white: '#fff',
  };
}

// ── Live OS/browser theme-change notification ────────────────────
// resolvedT() is only read at render time, so CSS (media-query driven)
// re-themes instantly on an OS dark/light switch while chart canvases
// - which bake colors into the canvas at creation time - would otherwise
// stay stale until the next unrelated re-render. This lets callers (main.ts)
// subscribe once and trigger a re-render whenever the OS scheme flips.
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
  // addEventListener is the modern API; Safari <14 only has the deprecated
  // addListener, so fall back for older engines still in the wild.
  if (typeof _mq.addEventListener === 'function') {
    _mq.addEventListener('change', notify);
  } else if (
    typeof (_mq as unknown as { addListener?: (fn: () => void) => void }).addListener === 'function'
  ) {
    (_mq as unknown as { addListener: (fn: () => void) => void }).addListener(notify);
  }
}

/** Subscribe to OS/browser dark-mode changes. Returns an unsubscribe function. */
export function onThemeChange(fn: ThemeChangeListener): () => void {
  _ensureMediaQueryListener();
  _themeListeners.add(fn);
  return () => _themeListeners.delete(fn);
}

/** Exported only for tests - clears listener state between test cases. */
export function _resetThemeListenersForTests(): void {
  _themeListeners.clear();
  _mq = null;
}
