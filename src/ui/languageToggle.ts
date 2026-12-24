import { lang, LANG_NAMES, LANGS, t, type Lang } from '../i18n';
import { storeLang } from '../i18n/lang';
import { discardDrafts, hasDrafts } from '../views/settings/draftBar';
import { confirmDialog } from './confirmDialog';

export function languageToggle(extraClass = '', inMenu = false): string {
  const buttons = LANGS.map(
    (id) =>
      `<button type="button" class="btn btn-sm btn-ghost${id === lang ? ' active' : ''}" ${inMenu ? 'role="menuitemradio" tabindex="-1" aria-checked' : 'aria-pressed'}="${id === lang}" lang="${id}" aria-label="${LANG_NAMES[id]}" data-lang="${id}">${id.toUpperCase()}</button>`,
  ).join('');
  return `<div class="range-toggle segmented ${extraClass}" role="group" aria-label="${t.common.language}">${buttons}</div>`;
}

async function switchLanguage(next: Lang): Promise<void> {
  if (next === lang) return;
  if (hasDrafts()) {
    const { title, body, confirm } = t.common.discardToSwitch;
    if (!(await confirmDialog({ title, body, confirmLabel: confirm }))) return;
    discardDrafts();
  }
  storeLang(next);
  window.location.reload();
}

/** One listener for every picker, including those rendered later. */
export function initLanguageToggles(): void {
  document.documentElement.lang = lang;
  document.addEventListener('click', (e) => {
    const next = (e.target as Element).closest<HTMLElement>('[data-lang]')?.dataset.lang;
    if (next) void switchLanguage(next as Lang);
  });
}
