import { registerSW } from 'virtual:pwa-register';
import { t } from '../i18n';
import { notify } from '../ui/toast';
import { hasDrafts } from '../views/settings/draftBar';

const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const RECHECK_MS = 500;
const FRESH_OPEN_MS = 8000;
const UPDATED_KEY = 'wt-updated';
const TAB_LOCK = 'wt-open';

type Blocker = keyof typeof t.shell.update.blocked;
type UpdateGuards = Record<'isSyncBusy' | 'hasConflict', () => boolean>;

export async function updateBlocker(guards: UpdateGuards): Promise<Blocker | null> {
  // The only await, so nothing can start between the checks and the reload.
  const held = (await navigator.locks?.query())?.held ?? [];
  if (guards.isSyncBusy()) return 'sync';
  if (guards.hasConflict()) return 'conflict';
  if (hasDrafts()) return 'drafts';
  if (document.querySelector('.dialog-overlay:not([hidden])')) return 'dialog';
  if (document.activeElement?.matches('input:not([type="file"]), textarea, select'))
    return 'typing';
  // Accepting an update in one tab reloads the others as well.
  if (held.filter((lock) => lock.name === TAB_LOCK).length > 1) return 'tabs';
  return null;
}

/** Lets the page and the Save all bar make room, at whatever height the text wraps to. */
function reserveSpace(card: HTMLElement): void {
  if (typeof ResizeObserver === 'undefined') return;
  new ResizeObserver(() => {
    // Zero while a dialog hides the card.
    const height = card.offsetHeight;
    const { style } = document.body;
    style.setProperty('--update-card-height', `${height}px`);
    // The Save all bar also keeps one card gap above it.
    style.setProperty(
      '--update-card-space',
      height ? `calc(${height}px + var(--card-gap))` : '0px',
    );
  }).observe(card);
}

export function renderUpdateCard(blocker: Blocker | null, onReload: () => void): void {
  let card = document.getElementById('pwa-update-banner');
  if (!card) {
    card = document.createElement('div');
    card.id = 'pwa-update-banner';
    card.className = 'pwa-update-banner';
    card.setAttribute('role', 'status');
    card.innerHTML = `
      <div class="toast-body"><b class="toast-title"></b><span class="toast-text"></span></div>
      <button class="btn btn-sm btn-primary" type="button">${t.shell.update.reload}</button>
    `;
    card.querySelector('button')!.addEventListener('click', onReload);
    document.body.appendChild(card);
    reserveSpace(card);
  }
  const title = blocker ? t.shell.update.waiting : t.shell.update.ready;
  const text = blocker ? t.shell.update.blocked[blocker] : t.shell.update.readyText;
  const body = card.querySelector('.toast-text')!;
  // Unchanged text is left alone so the status is not announced again.
  if (body.textContent !== text) {
    card.querySelector('.toast-title')!.textContent = title;
    body.textContent = text;
  }
  card.querySelector('button')!.disabled = blocker !== null;
}

function confirmUpdated(): void {
  if (!sessionStorage.getItem(UPDATED_KEY)) return;
  const show = (): void => {
    if (document.hidden || !sessionStorage.getItem(UPDATED_KEY)) return;
    sessionStorage.removeItem(UPDATED_KEY);
    document.removeEventListener('visibilitychange', show);
    notify(t.shell.update.done, { variant: 'success' });
  };
  document.addEventListener('visibilitychange', show);
  show();
}

/** Applies a waiting update when nothing can be lost, and asks otherwise. */
export function initPwaUpdate(guards: UpdateGuards): void {
  // Held by every open tab, to count them.
  void navigator.locks?.request(TAB_LOCK, { mode: 'shared' }, () => new Promise<void>(() => {}));
  confirmUpdated();

  const openedAt = Date.now();
  let touched = false;
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, () => (touched = true), { capture: true, once: true });

  let waiting = false;
  let applied = false;

  const apply = (): void => {
    applied = true;
    sessionStorage.setItem(UPDATED_KEY, '1');
    void updateSW(true);
  };

  const check = async (tapped = false): Promise<void> => {
    const blocker = await updateBlocker(guards);
    if (applied) return;
    const justOpened = !touched && Date.now() - openedAt < FRESH_OPEN_MS;
    if (blocker === null && (tapped || document.hidden || justOpened)) apply();
    else renderUpdateCard(blocker, () => void check(true));
  };

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (waiting) return;
      waiting = true;
      void check();
      setInterval(() => void check(), RECHECK_MS);
      document.addEventListener('visibilitychange', () => void check());
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      setInterval(() => registration.update().catch(() => {}), CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    },
  });
}
