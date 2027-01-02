import { registerSW } from 'virtual:pwa-register';
import { onNewerData } from '../db/connection';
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

export async function updateBlocker(
  guards: UpdateGuards,
  newerData = false,
): Promise<Blocker | null> {
  // The only await, so nothing can start between the checks and the reload.
  const held = (await navigator.locks?.query())?.held ?? [];
  if (guards.isSyncBusy()) return 'sync';
  // With newer data only the update can settle a conflict, and a reload keeps local changes.
  if (!newerData && guards.hasConflict()) return 'conflict';
  if (hasDrafts()) return 'drafts';
  if (document.querySelector('.dialog-overlay:not([hidden])')) return 'dialog';
  if (document.activeElement?.matches('input:not([type="file"]), textarea, select'))
    return 'typing';
  // Accepting an update in one tab reloads the others as well.
  if (held.filter((lock) => lock.name === TAB_LOCK).length > 1) return 'tabs';
  return null;
}

export function renderUpdateCard(blocker: Blocker | null, onReload: () => void): void {
  let card = document.getElementById('pwa-update-banner');
  if (!card) {
    card = document.createElement('div');
    card.id = 'pwa-update-banner';
    card.className = 'card pwa-update-banner';
    card.setAttribute('role', 'status');
    card.innerHTML = `
      <div class="toast-body"><b class="toast-title"></b><span class="toast-text"></span></div>
      <button class="btn btn-sm btn-primary" type="button">${t.shell.update.reload}</button>
    `;
    card.querySelector('button')!.addEventListener('click', onReload);
    (document.getElementById('bottom-stack') ?? document.body).appendChild(card);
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

let worker: ServiceWorkerRegistration | undefined;

export async function checkForUpdate(): Promise<boolean> {
  await worker?.update().catch(() => {});
  return !!(worker?.installing || worker?.waiting);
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
  let newerData = false;
  const lookForUpdate = (): void => void worker?.update().catch(() => {});

  onNewerData(() => {
    newerData = true;
    lookForUpdate();
  });

  const apply = (): void => {
    applied = true;
    sessionStorage.setItem(UPDATED_KEY, '1');
    void updateSW(true);
  };

  const check = async (tapped = false): Promise<void> => {
    const blocker = await updateBlocker(guards, newerData);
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
      worker = registration;
      if (newerData) lookForUpdate();
      setInterval(lookForUpdate, CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') lookForUpdate();
      });
    },
  });
}
