import { inputKey } from '../../ui/numberInput';
import { allowSyncWrite } from '../../app/bridge';
import { withButtonGuard, esc } from '../../utils';
import { isCollapsed, setCollapsed } from '../../ui/collapseState';
import { notify, type ToastVariant } from '../../ui/toast';
import { isBusy, setBusy } from '../../sync/lock';
import { isSyncing } from '../../sync/engine';
import { type SettingsView } from '../../nav';
import { applySyncBusyState } from '../settings';
import { renderDraftBar } from './draftBar';

export function settingsCardHeader(key: CardKey, title: string, summary = ''): string {
  const collapsed = key === 'config-history' || isCollapsed('card:' + key);
  return `<h3 class="settings-card-heading">
    <button type="button" class="card-header js-card-toggle" id="settings-heading-${key}"
      aria-expanded="${!collapsed}" aria-controls="settings-body-${key}">
      <span class="settings-card-label"><span class="card-title">${title}</span>
      <span class="settings-card-summary">${esc(summary)}</span></span>
      <span class="card-chevron" aria-hidden="true"></span>
    </button>
  </h3>`;
}

export function setCardSummary(key: CardKey, text: string): void {
  const el = document.querySelector(`#settings-heading-${key} .settings-card-summary`);
  if (el) el.textContent = text;
}

export function setListDraftState(msgId: string, dirty: boolean): void {
  const card = document.getElementById(msgId)?.closest<HTMLElement>('.card');
  if (!card) return;
  card.classList.toggle('settings-dirty', dirty);
  const status = card.querySelector<HTMLElement>('.settings-draft-status');
  if (status) {
    status.textContent = dirty ? 'Unsaved changes' : '';
    status.classList.remove('is-error');
  }
  const save = card.querySelector<HTMLButtonElement>('button[data-save-for="' + msgId + '"]');
  if (save) setSaveDirty(save, dirty);
}

/** Puts a reason the list cannot be saved where "Unsaved changes" stands. */
export function setListDraftError(msgId: string, text: string): void {
  const card = document.getElementById(msgId)?.closest<HTMLElement>('.card');
  const status = card?.querySelector<HTMLElement>('.settings-draft-status');
  if (!status) return;
  status.textContent = text;
  status.classList.add('is-error');
  card!.querySelector('.settings-item-error')?.scrollIntoView({ block: 'nearest' });
}

const NO_CHANGES_TITLE = 'No changes to save';

// Reapply data-dirty after card guards and sync locks release their buttons.
function setSaveDirty(btn: HTMLButtonElement, dirty: boolean, draftDirty = dirty): void {
  btn.dataset.dirty = String(dirty);
  btn.dataset.draftDirty = String(draftDirty);
  applySaveDirtyState(btn);
  const card = btn.closest<HTMLElement>('.card');
  card?.classList.toggle('settings-dirty', !!card.querySelector('button[data-draft-dirty="true"]'));
  renderDraftBar();
}

export function applySaveDirtyState(btn: HTMLButtonElement): void {
  if (btn.dataset.dirty === undefined) return;
  const clean = btn.dataset.dirty !== 'true';
  btn.hidden = clean;
  const discard = btn.parentElement?.querySelector<HTMLButtonElement>(
    `[data-discard-for="${btn.id}"]`,
  );
  if (discard) {
    discard.hidden = btn.dataset.draftDirty !== 'true';
    discard.disabled = isBusy() || isSyncing() || isCardBusy(btnCardKey(btn));
    btn.parentElement!.hidden = btn.hidden && discard.hidden;
  }
  if (btn.title === SYNC_BUSY_TITLE) return;
  if (clean) {
    btn.disabled = true;
    btn.title = NO_CHANGES_TITLE;
  } else {
    if (btn.title === NO_CHANGES_TITLE) btn.title = '';
    if (!isBusy() && !isCardBusy(btnCardKey(btn))) btn.disabled = false;
  }
}

export function bindDraftActions(save: HTMLButtonElement | null, discardDraft: () => void): void {
  if (!save || save.parentElement?.querySelector(`[data-discard-for="${save.id}"]`)) return;
  const label = save.textContent?.trim() || 'Save';
  save.setAttribute('aria-label', label);
  save.textContent = 'Save';
  const discard = document.createElement('button');
  discard.type = 'button';
  discard.id = save.id.replace('btn-save-', 'btn-discard-');
  discard.className = 'btn btn-sm btn-ghost';
  discard.dataset.discardFor = save.id;
  discard.textContent = 'Discard';
  discard.setAttribute('aria-label', `Discard unsaved ${label.replace(/^Save\s+/i, '')} changes`);
  discard.hidden = true;
  discard.addEventListener('click', () => {
    if (isBusy() || isSyncing() || isCardBusy(btnCardKey(save))) return;
    discardDraft();
    save.closest<HTMLElement>('.card')?.querySelector<HTMLElement>('.js-card-toggle')?.focus();
  });
  const actions = document.createElement('span');
  actions.className = 'settings-draft-actions';
  save.before(actions);
  actions.append(save, discard);
  applySaveDirtyState(save);
}

function btnCardKey(btn: HTMLElement): CardKey {
  return (btn.closest<HTMLElement>('[data-card-key]')?.dataset.cardKey ?? '') as CardKey;
}

interface FormDirtyTracker {
  refresh(): void;
  commit(): void;
}

/** Trackers whose section can be re-rendered from the store outside its own listeners. */
export const _formDirty = new Map<string, FormDirtyTracker>();

export function trackFormDirty(
  root: HTMLElement,
  button: string,
  selector: string | HTMLElement | null,
  forceDirty: () => boolean = () => false,
): FormDirtyTracker {
  const scope = typeof selector === 'string' ? root.querySelector<HTMLElement>(selector) : selector;
  const snapshot = () => fieldValues(scope);
  let baseline = snapshot();
  const fields = () =>
    Array.from(
      scope?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input, select, textarea',
      ) ?? [],
    );
  const capture = () =>
    fields().map((field) => ({
      value: field.value,
      checked: field instanceof HTMLInputElement ? field.checked : false,
    }));
  let savedFields = capture();
  const refresh = () => {
    const btn = root.querySelector<HTMLButtonElement>(`#btn-save-${button}`);
    const changed = snapshot() !== baseline;
    if (!btn) return;
    setSaveDirty(btn, forceDirty() || changed, changed);
    const status = btn.closest('.form-actions')?.querySelector('.settings-draft-status');
    if (status) status.textContent = changed ? 'Unsaved changes' : '';
  };
  scope?.addEventListener('input', refresh);
  scope?.addEventListener('change', refresh);
  const discardDraft = () => {
    const currentFields = fields();
    if (currentFields.length !== savedFields.length) {
      notify('Settings fields changed. Reload before discarding this draft.', {
        variant: 'error',
      });
      return;
    }
    currentFields.forEach((field, index) => {
      const saved = savedFields[index];
      field.value = saved.value;
      if (field instanceof HTMLInputElement) field.checked = saved.checked;
    });
    currentFields.forEach((field) => {
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
    refresh();
  };
  const bindActions = () =>
    bindDraftActions(root.querySelector<HTMLButtonElement>(`#btn-save-${button}`), discardDraft);
  bindActions();
  refresh();
  return {
    refresh,
    commit() {
      baseline = snapshot();
      savedFields = capture();
      bindActions();
      refresh();
    },
  };
}

function fieldValues(scope: ParentNode | null): string {
  if (!scope) return '';
  return JSON.stringify(
    Array.from(
      scope.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input, select, textarea',
      ),
    ).map((el) =>
      el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')
        ? el.checked
        : inputKey(el),
    ),
  );
}

export function clearInlineMsg(id: string): void {
  const inline = document.getElementById(id);
  if (!inline) return;
  inline.textContent = '';
  inline.classList.remove('msg-ok', 'msg-err');
}

export function toastResult(source: string, text: string, variant: ToastVariant): void {
  clearInlineMsg(source);
  notify(text, { variant, source });
}

export function errorText(err: unknown): string {
  return (err as Error)?.message || 'unknown error';
}

/**
 * One busy flag per card. Every action in a card goes through withCardGuard so two of them never
 * race, while an unrelated card stays usable.
 */
const _cardBusy = new Set<CardKey>();

export function isCardBusy(key: CardKey): boolean {
  return _cardBusy.has(key);
}

/** Wraps withButtonGuard with the card-level lock. This is the single
 *  required entry point for every write handler added or touched in 57b
 *  and 57c; no handler should call withButtonGuard directly. */
export async function withCardGuard<T>(
  cardKey: CardKey,
  btn: HTMLButtonElement | HTMLInputElement,
  action: () => Promise<T>,
  opts: { busyText?: string; keepDisabledOnSuccess?: boolean; allowDuringConflict?: boolean } = {},
): Promise<T | undefined> {
  if (!opts.allowDuringConflict && !allowSyncWrite()) {
    throw new Error('Resolve sync recovery first, then retry saving. Nothing was saved.');
  }
  // isBusy() is the lock main.ts holds during background writes. Checking it stops a save racing an
  // auto-resync, and holding it for this card's write stops the reverse.
  if (isCardBusy(cardKey) || isBusy() || isSyncing()) return undefined;
  _cardBusy.add(cardKey);
  setBusy(true);
  applySyncBusyState(); // grey out every OTHER card's buttons too, not just this one's

  // Disable all buttons in this card so none are clickable while busy
  const cardEl = document.getElementById(`settings-card-${cardKey}`);
  const siblingBtns: HTMLButtonElement[] = [];
  if (cardEl) {
    for (const b of Array.from(cardEl.querySelectorAll('button'))) {
      if (b !== btn && !b.disabled && !b.classList.contains('js-card-toggle')) {
        b.disabled = true;
        siblingBtns.push(b);
      }
    }
  }

  try {
    return await withButtonGuard(btn, action, opts);
  } finally {
    _cardBusy.delete(cardKey);
    setBusy(false);
    applySyncBusyState(); // re-enable the other cards' buttons
    // Re-enable sibling buttons that we disabled
    for (const b of siblingBtns) b.disabled = false;
    cardEl?.querySelectorAll<HTMLButtonElement>('button[data-dirty]').forEach(applySaveDirtyState);
  }
}

/** Draft-only actions remain available while another card is saving or syncing. */
export const SYNC_LOCK_EXEMPT_IDS = new Set([
  'btn-add-acct',
  'btn-add-hold',
  'btn-add-goal',
  'btn-add-property',
  'btn-retry-report',
  'btn-view-history',
]);
export const SYNC_BUSY_TITLE = 'Sync in progress, try again in a moment';
const SETTINGS_DEFAULT_COLLAPSE_MARKER = 'settings-defaults-v1';
const SETTINGS_DEFAULT_COLLAPSED_CARDS: ReadonlySet<CardKey> = new Set([
  'portfolio-behavior',
  'integrations',
  'cache',
  'backup',
  'reports',
  'config-history',
]);

export const SETTINGS_TABS: ReadonlyArray<{
  view: SettingsView;
  label: string;
  /** Shown under the label where the tabs form a side rail. */
  desc: string;
  panel: string;
}> = [
  {
    view: 'portfolio',
    label: 'Portfolio',
    desc: 'Accounts, holdings, properties',
    panel: 'settings-group-portfolio',
  },
  {
    view: 'planning',
    label: 'Planning',
    desc: 'Plans, assumptions and goals',
    panel: 'settings-group-tracking',
  },
  {
    view: 'advanced',
    label: 'Advanced',
    desc: 'Behaviour, sync, backup, reports',
    panel: 'settings-group-advanced',
  },
];

export function applySettingsDefaultCollapseState(): void {
  if (isCollapsed(SETTINGS_DEFAULT_COLLAPSE_MARKER)) return;
  for (const key of SETTINGS_DEFAULT_COLLAPSED_CARDS) {
    setCollapsed('card:' + key, true);
  }
  setCollapsed(SETTINGS_DEFAULT_COLLAPSE_MARKER, true);
}

/**
 * Disable every write-triggering Settings button while a sync/write is in
 * flight anywhere in the app. Idempotent; no-ops if Settings isn't mounted.
 */

/** Card key: identifies which settings card an action belongs to. */
export type CardKey =
  | 'accounts'
  | 'properties'
  | 'holdings'
  | 'contributions'
  | 'calc-assumptions'
  | 'goal'
  | 'portfolio-behavior'
  | 'integrations'
  | 'cache'
  | 'backup'
  | 'reports'
  | 'config-history';
