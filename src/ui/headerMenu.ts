import { t } from '../i18n';
import { languageToggle } from './languageToggle';
import { trackOverlay, whenOverlayHistorySettled } from './overlayHistory';
import type { UserThemePref } from '../theme';
import { SIGN_OUT_ICON, THEME_ICON_BODIES, USER_ICON } from '../views/icons';

/** Top-right header menu: theme choice (Light / Dark / System) and Sign out. */

const THEME_ICONS: Record<UserThemePref, string> = THEME_ICON_BODIES;

const THEME_LABELS: Record<UserThemePref, string> = {
  light: t.shell.theme.light,
  dark: t.shell.theme.dark,
  system: t.shell.theme.system,
};

export function headerMenuMarkup(): string {
  const themes = (Object.keys(THEME_LABELS) as UserThemePref[])
    .map(
      (id) =>
        `<button type="button" role="menuitemradio" aria-checked="false" class="header-menu-item" data-theme-choice="${id}" tabindex="-1">${THEME_ICONS[id]}<span>${THEME_LABELS[id]}</span></button>`,
    )
    .join('');
  return `<div class="header-menu">
    <button type="button" id="btn-header-menu" class="header-menu-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="header-menu" aria-label="${t.shell.accountMenu}" title="${t.shell.theme.menuButtonTitle}"><span class="header-menu-avatar">${USER_ICON}</span></button>
    <div id="header-menu" class="header-menu-list" role="menu" aria-label="${t.shell.theme.menuGroup}" hidden>
      <div class="header-menu-sync" id="header-menu-sync" hidden></div>
      <div class="header-menu-label" id="header-menu-theme-label">${t.shell.theme.heading}</div>
      <div role="group" aria-labelledby="header-menu-theme-label">${themes}</div>
      <div class="header-menu-sep" role="separator"></div>
      <div class="header-menu-lang"><span class="header-menu-label">${t.common.language}</span>${languageToggle('', true)}</div>
      <div class="header-menu-account" hidden>
        <div class="header-menu-sep" role="separator"></div>
        <div class="header-menu-note">${t.shell.signedInNote}</div>
        <button type="button" id="btn-signout" role="menuitem" class="header-menu-item" tabindex="-1">${SIGN_OUT_ICON}<span>${t.shell.signOut}</span></button>
      </div>
    </div>
  </div>
  <div class="side-account" role="group" aria-label="${t.shell.theme.menuGroup}">
    <div class="range-toggle segmented side-theme" role="group" aria-label="${t.shell.theme.heading}">${(
      Object.keys(THEME_LABELS) as UserThemePref[]
    )
      .map(
        (id) =>
          `<button type="button" class="btn btn-sm btn-ghost" data-side-theme="${id}" aria-pressed="false">${THEME_LABELS[id]}</button>`,
      )
      .join('')}</div>
    ${languageToggle('side-lang')}
    <div class="side-signed" hidden><span class="side-signed-note">${t.shell.sideNote(null)}</span><button type="button" id="btn-side-signout" class="btn btn-sm btn-outline">${t.shell.signOut}</button></div>
  </div>`;
}

export interface HeaderMenu {
  /** Reflect the current theme preference (checked item). */
  setTheme(pref: UserThemePref): void;
  /** Show or hide the account section (Sign out). */
  setSignedIn(signedIn: boolean): void;
  /** Show which Google account this browser uses (null when unknown). */
  setAccount(email: string | null): void;
  close(): void;
}

export function initHeaderMenu(opts: {
  getTheme: () => UserThemePref;
  onTheme: (pref: UserThemePref) => void;
  onSignOut: () => void;
}): HeaderMenu | null {
  const btn = document.getElementById('btn-header-menu') as HTMLButtonElement | null;
  const menu = document.getElementById('header-menu');
  if (!btn || !menu) return null;
  const account = menu.querySelector<HTMLElement>('.header-menu-account')!;

  const items = () =>
    [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')].filter(
      (el) => !el.closest('[hidden]'),
    );
  const isOpen = () => !menu.hidden;

  function setTheme(pref: UserThemePref): void {
    for (const el of menu!.querySelectorAll<HTMLElement>('[data-theme-choice]')) {
      el.setAttribute('aria-checked', String(el.dataset.themeChoice === pref));
    }
    btn!.dataset.theme = pref;
    for (const el of document.querySelectorAll<HTMLElement>('[data-side-theme]')) {
      const on = el.dataset.sideTheme === pref;
      el.classList.toggle('active', on);
      el.setAttribute('aria-pressed', String(on));
    }
  }
  const side = document.querySelector<HTMLElement>('.side-account');
  const sideSigned = side?.querySelector<HTMLElement>('.side-signed');
  side?.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('button');
    const theme = target?.dataset.sideTheme as UserThemePref | undefined;
    if (theme) {
      opts.onTheme(theme);
      setTheme(theme);
    } else if (target?.id === 'btn-side-signout') {
      opts.onSignOut();
    }
  });

  // The sync line sits above the data line, which can wrap.
  const dataLine = document.getElementById('app-sub');
  if (dataLine && typeof ResizeObserver !== 'undefined')
    new ResizeObserver(() => {
      dataLine.parentElement?.style.setProperty('--sub-h', `${dataLine.offsetHeight}px`);
    }).observe(dataLine);

  let releaseHistory: (() => void) | undefined;

  function close(returnFocus = false): void {
    if (!isOpen()) return;
    menu!.hidden = true;
    releaseHistory?.();
    releaseHistory = undefined;
    btn!.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    if (returnFocus) btn!.focus();
  }

  function open(focus: 'checked' | 'first' | 'last' | null): void {
    if (isOpen()) return;
    releaseHistory = trackOverlay(() => close(true));
    setTheme(opts.getTheme());
    menu!.hidden = false;
    btn!.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onOutside, true);
    const list = items();
    const target =
      focus === 'checked'
        ? (list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0])
        : focus === 'first'
          ? list[0]
          : focus === 'last'
            ? list[list.length - 1]
            : null;
    target?.focus();
  }

  function onOutside(e: Event): void {
    const t = e.target as Node;
    if (!menu!.contains(t) && !btn!.contains(t)) close();
  }

  btn.addEventListener('click', () => {
    if (isOpen()) close();
    else open('checked');
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open(e.key === 'ArrowDown' ? 'first' : 'last');
    }
  });

  menu.addEventListener('click', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[role^="menuitem"]');
    if (!item) return;
    const theme = item.dataset.themeChoice as UserThemePref | undefined;
    if (theme) {
      // Stay open so the effect of each theme can be compared.
      opts.onTheme(theme);
      setTheme(theme);
      return;
    }
    if (item.id === 'btn-sync-card') {
      // The hidden chip owns what each state's action does.
      close(true);
      document.getElementById('sync-status')?.click();
      return;
    }
    if (item.id === 'btn-signout') {
      close(true);
      void whenOverlayHistorySettled().then(opts.onSignOut);
    }
  });

  menu.addEventListener('keydown', (e) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const move = (n: number) => list[(n + list.length) % list.length]?.focus();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        move(i + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        move(i - 1);
        break;
      case 'Home':
        e.preventDefault();
        move(0);
        break;
      case 'End':
        e.preventDefault();
        move(list.length - 1);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case 'Tab':
        close();
        break;
    }
  });

  setTheme(opts.getTheme());
  return {
    setTheme,
    setSignedIn(signedIn) {
      account.hidden = !signedIn;
      if (sideSigned) sideSigned.hidden = !signedIn;
    },
    setAccount(email) {
      const note = account.querySelector<HTMLElement>('.header-menu-note');
      if (!note) return;
      const avatar = btn!.querySelector<HTMLElement>('.header-menu-avatar');
      const initial = email?.trim()[0]?.toUpperCase();
      if (avatar) {
        if (initial) avatar.textContent = initial;
        else avatar.innerHTML = USER_ICON;
      }
      note.textContent = email ? t.shell.signedInAs(email) : t.shell.signedInNote;
      note.title = email ?? '';
      const sideNote = side?.querySelector<HTMLElement>('.side-signed-note');
      if (sideNote) {
        sideNote.textContent = t.shell.sideNote(email);
        sideNote.title = email ? t.shell.sideTitle(email) : '';
      }
    },
    close: () => close(),
  };
}
