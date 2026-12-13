import { SYNC_ICONS, type SyncIconName } from '../views/icons';

/** Header sync chip: one compact control that shows the sync state and,
 *  when it makes sense, acts on it (sync now, retry, resolve a conflict). */

export type SyncStatus =
  | ''
  | 'loading'
  | 'syncing'
  | 'local'
  | 'pending'
  | 'checking'
  | 'uploading'
  | 'downloading'
  | 'refreshing'
  | 'cached'
  | 'ok'
  | 'offline'
  | 'conflict'
  | 'error';

type SyncChipAction = 'sync' | 'resolve' | 'refresh' | null;

interface SyncChipView {
  tone: 'ok' | 'info' | 'warn' | 'err';
  icon: 'spinner' | SyncIconName;
  label: string;
  /** Word under the page title on phones, when it differs from the chip's label. */
  short?: string;
  title: string;
  action: SyncChipAction;
  busy: boolean;
  /** Longer explanation shown in the account menu on phones. */
  card?: SyncCard;
}

interface SyncCard {
  heading: string;
  detail: string;
  /** Label of the one action button, null when there is nothing to press. */
  button: string | null;
}

interface SyncChipInput {
  status: SyncStatus;
  msg?: string;
  /** True while any sync or save holds the shared lock. */
  busy: boolean;
  lastOkAt: number | null;
  now: number;
  /** True when this device has changes that are not in Google Drive yet. */
  pending?: boolean;
  conflict?: boolean;
  refreshRequired?: boolean;
  /** False when no Google token is held right now, so syncing opens the Google sign-in first. */
  signedIn?: boolean;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", or a short date. */
export function relativeTime(at: number, now: number): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  if (h < 48) return 'yesterday';
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Turn a raw sync error (which may embed a Drive JSON response) into one short line. */
export function shortSyncError(msg: string | undefined): string {
  let text = (msg ?? '').split(/\r?\n/)[0];
  const brace = text.indexOf('{');
  if (brace >= 0) {
    const tail = (msg ?? '').slice((msg ?? '').indexOf('{'));
    const apiMessage = /"message"\s*:\s*"([^"]+)"/.exec(tail)?.[1];
    text = text.slice(0, brace).trim();
    if (apiMessage) text = `${text} (${apiMessage})`;
  }
  text = text.trim();
  if (/failed to fetch|networkerror|network request failed/i.test(text)) {
    text = 'Google Drive could not be reached';
  }
  if (!text) return 'Unknown error';
  return text.length > 90 ? `${text.slice(0, 89).trimEnd()}\u2026` : text;
}

function cardFor(v: SyncChipView, input: SyncChipInput): SyncCard {
  const { status, lastOkAt, now } = input;
  const safe = input.pending ? ' Your changes are safe on this device.' : '';
  if (v.busy) return { heading: v.label, detail: 'Hang on, this takes a moment.', button: null };
  if (v.action === 'resolve' && status === 'conflict')
    return {
      heading: 'Data changed on another device',
      detail: 'Syncing is paused until you choose which version to keep.',
      button: 'Review and resolve',
    };
  switch (status) {
    case 'ok':
      return {
        heading: 'Synced with Google Drive',
        detail:
          lastOkAt == null
            ? 'Everything is up to date.'
            : `Last synced ${relativeTime(lastOkAt, now)}.`,
        button: 'Sync now',
      };
    case 'pending':
      return {
        heading: 'Not synced',
        detail:
          input.signedIn === false
            ? 'Saved on this device. Sign in with Google to send them to Drive.'
            : 'Saved on this device. Not in Google Drive yet.',
        button: input.signedIn === false ? 'Sign in and sync' : 'Sync now',
      };
    case 'error':
      return {
        heading: input.refreshRequired
          ? 'Couldn\u2019t update this device'
          : 'Couldn\u2019t sync with Google Drive',
        detail: `${shortSyncError(input.msg)}.${safe}`,
        button: 'Try again',
      };
    case 'offline':
      return {
        heading: 'You\u2019re offline',
        detail: input.pending
          ? 'Changes are saved on this device and sync when you\u2019re back online.'
          : 'Showing data saved on this device. Changes sync when you\u2019re back online.',
        button: null,
      };
    case 'cached':
      return {
        heading: 'Signed out',
        detail: 'Showing saved data, read-only. Sign in to sync and edit.',
        button: 'Sign in',
      };
    case 'local':
      return {
        heading: 'Not connected',
        detail: 'Editing on this device. Connect to Google Drive to sync.',
        button: 'Connect',
      };
    default:
      return { heading: v.label, detail: v.title, button: null };
  }
}

export function syncChipView(input: SyncChipInput): SyncChipView | null {
  const v = baseView(input);
  return v ? { ...v, card: cardFor(v, input) } : null;
}

function baseView(input: SyncChipInput): SyncChipView | null {
  const { status, busy, lastOkAt, now } = input;
  const syncing = (label: string, title: string): SyncChipView => ({
    tone: 'warn',
    icon: 'spinner',
    label,
    title,
    action: null,
    busy: true,
  });
  if (status === 'loading')
    return syncing('Loading\u2026', 'Loading app data and checking sync status');
  if (status === 'checking') return syncing('Checking\u2026', 'Checking Google Drive for changes');
  if (status === 'uploading')
    return syncing('Uploading\u2026', 'Uploading local data to Google Drive');
  if (status === 'downloading')
    return syncing('Downloading\u2026', 'Downloading the Google Drive copy');
  if (status === 'refreshing')
    return syncing('Updating\u2026', 'Updating local views and saved cache');
  if (status === 'syncing' || (busy && status !== 'offline' && status !== 'cached'))
    return syncing('Syncing\u2026', 'Syncing local data with Google Drive');
  switch (status) {
    case 'ok': {
      const ago = lastOkAt == null ? '' : relativeTime(lastOkAt, now);
      return {
        tone: 'ok',
        icon: 'check',
        label: ago ? `Synced \u00b7 ${ago}` : 'Synced',
        title: `Synced with Google Drive${ago ? ` ${ago}` : ''}. Select to sync now.`,
        action: 'sync',
        busy: false,
      };
    }
    case 'error': {
      const reason = shortSyncError(input.msg);
      return {
        tone: 'err',
        icon: 'failed',
        label: 'Sync failed',
        title: input.refreshRequired
          ? `Drive operation completed, but updating local data failed: ${reason}. Select to retry updating local data.`
          : `Sync failed: ${reason}.${input.pending ? ' Your changes are saved on this device but not in Google Drive yet.' : ''} Select to ${input.conflict ? 'resolve the pending conflict' : 'retry'}.`,
        action: input.refreshRequired ? 'refresh' : input.conflict ? 'resolve' : 'sync',
        busy: false,
      };
    }
    case 'offline':
      return {
        tone: 'warn',
        icon: 'offline',
        label: input.pending ? 'Not synced' : 'Offline',
        title: input.pending
          ? 'Offline: changes saved on this device are not in Google Drive yet. They sync once you are back online.'
          : 'Offline: showing data saved on this device. Changes sync when you are back online.',
        action: null,
        busy: false,
      };
    case 'cached':
      return {
        tone: 'info',
        icon: 'cloud-off',
        label: 'Read-only',
        short: 'Sign in',
        title: 'Showing data saved on this device. Select to sign in, sync and edit.',
        action: 'sync',
        busy: false,
      };
    case 'local':
      return {
        tone: 'info',
        icon: 'cloud-off',
        label: 'Not connected',
        title: 'Editing on this device. Select to connect to Google Drive and sync.',
        action: 'sync',
        busy: false,
      };
    case 'pending':
      return {
        tone: 'warn',
        icon: 'upload',
        label: 'Not synced',
        title:
          'Changes are saved on this device and waiting to upload to Google Drive. Select to sync now.',
        action: 'sync',
        busy: false,
      };
    case 'conflict':
      return {
        tone: 'warn',
        icon: 'conflict',
        label: 'Sync paused',
        title: 'Sync paused: this device and Google Drive both changed. Select to resolve.',
        action: 'resolve',
        busy: false,
      };
    default:
      return null;
  }
}

export function renderSyncChip(el: HTMLElement, view: SyncChipView | null): void {
  renderPhoneStatus(view);
  if (!view) {
    el.hidden = true;
    el.removeAttribute('data-action');
    return;
  }
  el.hidden = false;
  el.className = `status-pill sync-chip status-${view.tone}`;
  const icon =
    view.icon === 'spinner'
      ? '<span class="spinner" aria-hidden="true"></span>'
      : SYNC_ICONS[view.icon];
  el.innerHTML = `${icon}<span class="sync-chip-label"></span>`;
  el.querySelector('.sync-chip-label')!.textContent = view.label;
  el.title = view.title;
  el.setAttribute('aria-label', view.title);
  el.setAttribute('aria-busy', String(view.busy));
  if (view.action) {
    el.dataset.action = view.action;
    el.removeAttribute('aria-disabled');
  } else {
    el.removeAttribute('data-action');
    el.setAttribute('aria-disabled', 'true');
  }
}

/** Phone header: the chip is replaced by a badge on the account button, a status word after the
 *  page subtitle and an action card in the account menu. All three mirror the chip's view, and
 *  their buttons press the (hidden) chip so there is one place that decides what an action does. */
function renderPhoneStatus(view: SyncChipView | null): void {
  const tone = view?.tone ?? '';
  const quiet = !view || view.tone === 'ok';
  const btn = document.getElementById('btn-header-menu');
  if (btn) {
    btn.dataset.sync = quiet ? '' : tone;
    btn.querySelector('.header-menu-badge')?.remove();
    if (!quiet && view) {
      const badge = document.createElement('span');
      badge.className = 'header-menu-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML =
        view.icon === 'spinner' ? '<span class="spinner"></span>' : SYNC_ICONS[view.icon];
      btn.append(badge);
    }
    btn.setAttribute(
      'aria-label',
      view ? `Account menu. ${view.label}` : 'Account menu: theme and sign out',
    );
  }
  const word = document.getElementById('sync-sub') as HTMLButtonElement | null;
  if (word) {
    word.hidden = quiet;
    word.textContent = view?.short ?? view?.label ?? '';
    word.dataset.tone = tone;
    word.title = view?.title ?? '';
    word.disabled = !view?.action;
  }
  const card = document.getElementById('header-menu-sync');
  if (card) {
    card.hidden = !view?.card;
    card.dataset.tone = tone;
    card.replaceChildren();
    if (view?.card) {
      const head = document.createElement('div');
      head.className = 'sync-card-head';
      head.innerHTML =
        view.icon === 'spinner' ? '<span class="spinner"></span>' : SYNC_ICONS[view.icon];
      const text = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'sync-card-title';
      title.textContent = view.card.heading;
      const detail = document.createElement('div');
      detail.className = 'sync-card-detail';
      detail.textContent = view.card.detail;
      text.append(title, detail);
      head.append(text);
      card.append(head);
      if (view.card.button && view.action) {
        const action = document.createElement('button');
        action.type = 'button';
        action.id = 'btn-sync-card';
        action.className = `btn btn-sm sync-card-btn ${view.tone === 'ok' ? 'btn-ghost' : 'btn-primary'}`;
        action.setAttribute('role', 'menuitem');
        action.tabIndex = -1;
        action.textContent = view.card.button;
        card.append(action);
      }
    }
  }
}
