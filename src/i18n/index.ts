import { de } from './de';
import { en } from './en';
import { es } from './es';
import { lang, type Lang } from './lang';

export type Messages = typeof en;

const DICTIONARIES: Record<Lang, Messages> = { en, de, es };

export const t: Messages = DICTIONARIES[lang];
export { lang, LANGS, LANG_NAMES, type Lang } from './lang';
export { plural } from './plural';
