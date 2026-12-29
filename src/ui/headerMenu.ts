import { BUILD_COMMIT, BUILD_DATE } from '../buildInfo';
import { rememberPhotoCopy, type Account } from '../auth/google';
import { t } from '../i18n';
import { languageToggle } from './languageToggle';
import { trackOverlay, whenOverlayHistorySettled } from './overlayHistory';
import type { UserThemePref } from '../theme';
import { SIGN_OUT_ICON, THEME_ICON_BODIES, USER_ICON } from '../views/icons';

const THEME_ICONS: Record<UserThemePref, string> = THEME_ICON_BODIES;

const THEME_LABELS: Record<UserThemePref, string> = {
  light: t.shell.theme.light,
  dark: t.shell.theme.dark,
  system: t.shell.theme.system,
};

function accountInitials({ name, email }: Account): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length ? words.slice(0, 2).map((w) => [...w][0]) : [email.trim()[0] ?? ''];
  return letters.join('').toUpperCase();
}

function photoImage(src: string): HTMLImageElement {
  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'sync';
  img.src = src;
  return img;
}

function copyOf(img: HTMLImageElement): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    canvas.getContext('2d')!.drawImage(img, 0, 0, 96, 96);
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

function renderAvatar(avatar: HTMLElement, account: Account | null): void {
  const key = account ? JSON.stringify([account.email, account.name, account.photo]) : '';
  if (avatar.dataset.key === key) return;
  avatar.dataset.key = key;
  if (!account) {
    avatar.innerHTML = USER_ICON;
    return;
  }
  const { photo, copy } = account;
  if (copy) return avatar.replaceChildren(photoImage(copy));
  const initials = accountInitials(account);
  if (!photo) return void (avatar.textContent = initials);

  // Blank while loading, so initials never flash.
  avatar.replaceChildren();
  const show = (img: HTMLImageElement) => {
    if (avatar.dataset.key === key) avatar.replaceChildren(img);
  };
  const fail = () => {
    if (avatar.dataset.key === key) avatar.textContent = initials;
  };
  // Only the copy needs CORS; the photo shows without it.
  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.crossOrigin = 'anonymous';
  img.addEventListener('load', () => {
    show(img);
    const made = copyOf(img);
    if (made) rememberPhotoCopy(photo, made);
  });
  img.addEventListener('error', () => {
    const plain = photoImage(photo);
    plain.addEventListener('load', () => show(plain));
    plain.addEventListener('error', fail);
  });
  img.src = photo;
}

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
      <div class="header-menu-note">${t.shell.build(BUILD_DATE, BUILD_COMMIT)}</div>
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
    <button type="button" id="btn-side-changes" class="btn btn-sm btn-outline" hidden>${t.compare.seeChanges}</button>
    <div class="side-signed" hidden><span class="side-signed-note">${t.shell.sideNote(null)}</span><button type="button" id="btn-side-signout" class="btn btn-sm btn-outline">${t.shell.signOut}</button></div>
    <div class="side-build">${t.shell.build(BUILD_DATE, BUILD_COMMIT)}</div>
  </div>`;
}

export interface HeaderMenu {
  setTheme(pref: UserThemePref): void;
  setSignedIn(signedIn: boolean): void;
  setAccount(account: Account | null): void;
  setConnected(connected: boolean): void;
  close(): void;
}

export function initHeaderMenu(opts: {
  getTheme: () => UserThemePref;
  onTheme: (pref: UserThemePref) => void;
  onSignOut: () => void;
  account: Account | null;
  connected: boolean;
  onSeeChanges: () => void;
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
    } else if (target?.id === 'btn-side-changes') {
      opts.onSeeChanges();
    }
  });

  const dataLine = document.getElementById('app-sub');
  if (dataLine && typeof ResizeObserver !== 'undefined')
    new ResizeObserver(() => {
      dataLine.parentElement?.style.setProperty('--sub-h', `${dataLine.offsetHeight}px`);
    }).observe(dataLine);

  let remembered = opts.account;
  let connected = opts.connected;
  const showState = () => {
    btn.dataset.account = connected ? 'on' : remembered ? 'off' : 'none';
  };
  showState();
  renderAvatar(btn.querySelector<HTMLElement>('.header-menu-avatar')!, remembered);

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
      opts.onTheme(theme);
      setTheme(theme);
      return;
    }
    if (item.id === 'btn-sync-card') {
      close(true);
      document.getElementById('sync-status')?.click();
      return;
    }
    if (item.id === 'btn-changes-card') {
      close(true);
      void whenOverlayHistorySettled().then(opts.onSeeChanges);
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
    setConnected(value) {
      connected = value;
      showState();
    },
    setAccount(next) {
      remembered = next;
      showState();
      const email = next?.email ?? null;
      const note = account.querySelector<HTMLElement>('.header-menu-note');
      if (!note) return;
      const avatar = btn!.querySelector<HTMLElement>('.header-menu-avatar');
      if (avatar) renderAvatar(avatar, next);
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
