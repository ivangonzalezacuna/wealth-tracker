export const LANGS = ['en', 'de', 'es'] as const;
export type Lang = (typeof LANGS)[number];

/** Each name in its own language, so it can be found from any of them. */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch', es: 'Español' };

const LANG_KEY = 'wt-lang';
const isLang = (v: string): v is Lang => (LANGS as readonly string[]).includes(v);

/** The stored choice, else the first supported browser language, else English. */
export function resolveLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored && isLang(stored)) return stored;
  } catch {
    // localStorage unavailable
  }
  const preferred = typeof navigator === 'undefined' ? [] : (navigator.languages ?? []);
  return preferred.map((tag) => tag.slice(0, 2).toLowerCase()).find(isLang) ?? 'en';
}

export function storeLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
}

/** Fixed for the life of the page: changing language reloads, so labels may be read at import. */
export const lang: Lang = resolveLang();
