import { formatDate } from '../dateFormat';
import { lang, t } from '../i18n';
import { SYNC_ICONS, type SyncIconName } from '../views/icons';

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

type SyncChipAction = 'sync' | 'resolve' | 'refresh' | 'newer' | null;

type SyncRing = 'spin' | 'dotted' | 'dashed' | 'solid' | 'double';

interface SyncChipView {
  tone: 'ok' | 'info' | 'muted' | 'warn' | 'err';
  ring?: SyncRing;
  icon: 'spinner' | SyncIconName;
  label: string;
  title: string;
  action: SyncChipAction;
  busy: boolean;
  card?: SyncCard;
  changes?: boolean;
}

interface SyncCard {
  heading: string;
  detail: string;
  button: string | null;
}

interface SyncChipInput {
  status: SyncStatus;
  msg?: string;
  busy: boolean;
  lastOkAt: number | null;
  now: number;
  pending?: boolean;
  conflict?: boolean;
  refreshRequired?: boolean;
  driveNewer?: boolean;
  signedIn?: boolean;
  /** The waiting changes can be listed. */
  changes?: boolean;
}

export function relativeTime(at: number, now: number): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return t.sync.time.justNow;
  if (min < 60) return t.sync.time.minutes(min);
  const h = Math.floor(min / 60);
  if (h < 24) return t.sync.time.hours(h);
  if (h < 48) return t.sync.time.yesterday;
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  return lang === 'en'
    ? new Date(at).toLocaleDateString(undefined, options)
    : formatDate(new Date(at), options);
}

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
    text = t.sync.unreachable;
  }
  if (!text) return t.sync.unknownError;
  return text.length > 90 ? `${text.slice(0, 89).trimEnd()}\u2026` : text;
}

function cardFor(v: SyncChipView, input: SyncChipInput): SyncCard {
  const { status, lastOkAt, now } = input;
  const safe = input.pending ? t.sync.changesSafe : '';
  if (v.busy) return { heading: v.label, detail: t.sync.hangOn, button: null };
  if (v.action === 'resolve' && status === 'conflict') return { ...t.sync.cardConflict };
  switch (status) {
    case 'ok':
      return {
        heading: t.sync.synced,
        detail: lastOkAt == null ? t.sync.upToDate : t.sync.lastSynced(relativeTime(lastOkAt, now)),
        button: t.sync.syncNow,
      };
    case 'pending':
      return {
        heading: t.sync.notSynced,
        detail: input.signedIn === false ? t.sync.signInToSend : t.sync.notInDrive,
        button: input.signedIn === false ? t.sync.signInAndSync : t.sync.syncNow,
      };
    case 'error':
      if (input.driveNewer) {
        const s = t.settings.newerDrive;
        return { heading: s.title, detail: s.body, button: s.fix };
      }
      return {
        heading: input.refreshRequired ? t.sync.updateFailed : t.sync.syncFailedHeading,
        detail: t.sync.errorDetail(shortSyncError(input.msg), safe),
        button: t.sync.tryAgain,
      };
    case 'offline':
      return {
        heading: t.sync.offlineHeading,
        detail: input.pending ? t.sync.offlinePending : t.sync.offlineCached,
        button: null,
      };
    case 'cached':
      return { heading: t.sync.signedOut, detail: t.sync.signedOutDetail, button: t.sync.signIn };
    case 'local':
      return {
        heading: t.sync.notConnected,
        detail: t.sync.notConnectedDetail,
        button: t.sync.connect,
      };
    default:
      return { heading: v.label, detail: v.title, button: null };
  }
}

export function syncChipView(input: SyncChipInput): SyncChipView | null {
  const v = baseView(input);
  return v ? { ...v, card: cardFor(v, input), changes: !!input.changes && !v.busy } : null;
}

function baseView(input: SyncChipInput): SyncChipView | null {
  const { status, busy, lastOkAt, now } = input;
  const syncing = (label: string, title: string): SyncChipView => ({
    tone: 'muted',
    ring: 'spin',
    icon: 'spinner',
    label,
    title,
    action: null,
    busy: true,
  });
  if (status === 'loading') return syncing(t.sync.loading, t.sync.loadingTitle);
  if (status === 'checking') return syncing(t.sync.checking, t.sync.checkingTitle);
  if (status === 'uploading') return syncing(t.sync.uploading, t.sync.uploadingTitle);
  if (status === 'downloading') return syncing(t.sync.downloading, t.sync.downloadingTitle);
  if (status === 'refreshing') return syncing(t.sync.updating, t.sync.updatingTitle);
  if (status === 'syncing' || (busy && status !== 'offline' && status !== 'cached'))
    return syncing(t.sync.syncing, t.sync.syncingTitle);
  switch (status) {
    case 'ok': {
      const ago = lastOkAt == null ? '' : relativeTime(lastOkAt, now);
      return {
        tone: 'ok',
        icon: 'check',
        label: t.sync.okLabel(ago),
        title: t.sync.okTitle(ago),
        action: 'sync',
        busy: false,
      };
    }
    case 'error': {
      const reason = shortSyncError(input.msg);
      return {
        tone: 'err',
        ring: 'solid',
        icon: 'failed',
        label: t.sync.failed,
        title: input.refreshRequired
          ? t.sync.refreshFailedTitle(reason)
          : t.sync.failedTitle(reason, !!input.pending, !!input.conflict),
        action: input.driveNewer
          ? 'newer'
          : input.refreshRequired
            ? 'refresh'
            : input.conflict
              ? 'resolve'
              : 'sync',
        busy: false,
      };
    }
    case 'offline':
      return {
        tone: input.pending ? 'warn' : 'muted',
        ring: 'dashed',
        icon: input.pending ? 'upload' : 'offline',
        label: input.pending ? t.sync.offlineUnsynced : t.sync.offline,
        title: input.pending ? t.sync.offlinePendingTitle : t.sync.offlineTitle,
        action: null,
        busy: false,
      };
    case 'cached':
      return {
        tone: 'muted',
        ring: 'dotted',
        icon: 'lock',
        label: t.sync.readOnly,
        title: t.sync.cachedTitle,
        action: 'sync',
        busy: false,
      };
    case 'local':
      return {
        tone: 'info',
        ring: 'dotted',
        icon: 'device',
        label: t.sync.notConnected,
        title: t.sync.localTitle,
        action: 'sync',
        busy: false,
      };
    case 'pending':
      return {
        tone: 'warn',
        ring: 'solid',
        icon: 'upload',
        label: t.sync.notSynced,
        title: t.sync.pendingTitle,
        action: 'sync',
        busy: false,
      };
    case 'conflict':
      return {
        tone: 'warn',
        ring: 'double',
        icon: 'conflict',
        label: t.sync.paused,
        title: t.sync.pausedTitle,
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
  el.dataset.ring = view.ring ?? '';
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

function renderPhoneStatus(view: SyncChipView | null): void {
  const tone = view?.tone ?? '';
  const quiet = !view || view.tone === 'ok';
  const btn = document.getElementById('btn-header-menu');
  if (btn) {
    btn.dataset.sync = quiet ? '' : tone;
    btn.dataset.ring = view?.ring ?? '';
    btn.querySelector('.header-menu-badge')?.remove();
    // Syncing is the ring alone.
    if (!quiet && view && view.icon !== 'spinner') {
      const badge = document.createElement('span');
      badge.className = 'header-menu-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = SYNC_ICONS[view.icon];
      btn.append(badge);
    }
    btn.setAttribute(
      'aria-label',
      view ? t.shell.accountMenuWith(view.label) : t.shell.accountMenu,
    );
  }
  const word = document.getElementById('sync-sub') as HTMLButtonElement | null;
  if (word) {
    word.hidden = quiet;
    word.textContent = view?.label ?? '';
    word.dataset.tone = tone;
    word.title = view?.title ?? '';
    word.disabled = !view?.action;
  }
  const side = document.getElementById('btn-side-changes');
  if (side) side.hidden = !view?.changes;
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
      if (view.changes) {
        const see = document.createElement('button');
        see.type = 'button';
        see.id = 'btn-changes-card';
        see.className = 'btn btn-sm btn-outline sync-card-btn';
        see.setAttribute('role', 'menuitem');
        see.tabIndex = -1;
        see.textContent = t.compare.seeChanges;
        card.append(see);
      }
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
