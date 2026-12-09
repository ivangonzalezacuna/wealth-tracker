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
  const { bg } = readColorTokens({ bg: '--bg' });
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = toHex(bg);
}

/**
 * Resolve colour tokens (see src/styles/00-tokens.css) to concrete colours. Custom properties hold
 * the unresolved light-dark() text, so a probe element computes them under the live theme.
 * Without a stylesheet (unit tests) the raw property value is used instead.
 */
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

/** "rgb(247, 244, 236)" or "#f7f4ec" as #rrggbb, for places that only take hex (meta tags). */
function toHex(color: string): string {
  const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(color.trim());
  if (!m) return color;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}

// ── Live OS/browser theme-change notification ────────────────────
// Colours are only read at render time, so CSS (media-query driven)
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
