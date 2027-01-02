import type { Applied } from '../../app/bridge';
import { makeDialogHelpers } from '../../ui/modalShell';
import { t } from '../../i18n';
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
      <span class="settings-card-summary" data-unsaved="${t.settings.unsaved}">${esc(summary)}</span></span>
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
    status.textContent = dirty ? t.settings.unsaved : '';
    status.classList.remove('is-error');
  }
  const save = card.querySelector<HTMLButtonElement>('button[data-save-for="' + msgId + '"]');
  if (save) setSaveDirty(save, dirty);
}

export function setListDraftError(msgId: string, text: string): void {
  const card = document.getElementById(msgId)?.closest<HTMLElement>('.card');
  const status = card?.querySelector<HTMLElement>('.settings-draft-status');
  if (!status) return;
  status.textContent = text;
  status.classList.add('is-error');
  card!.querySelector('.settings-item-error')?.scrollIntoView({ block: 'nearest' });
}

const NO_CHANGES_TITLE = t.settings.noChangesTitle;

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

/** The settings view redraws on this; importing it here would be circular. */
export const DRAFT_DISCARDED = 'wt:draft-discarded';

export function bindDraftActions(save: HTMLButtonElement | null, discardDraft: () => void): void {
  if (!save || save.parentElement?.querySelector(`[data-discard-for="${save.id}"]`)) return;
  save.setAttribute('aria-label', save.textContent?.trim() || t.common.save);
  save.textContent = t.common.save;
  const discard = document.createElement('button');
  discard.type = 'button';
  discard.id = save.id.replace('btn-save-', 'btn-discard-');
  discard.className = 'btn btn-sm btn-ghost';
  discard.dataset.discardFor = save.id;
  discard.textContent = t.common.discard;
  discard.setAttribute('aria-label', t.settings.drafts[save.id].discard);
  discard.hidden = true;
  discard.addEventListener('click', () => {
    if (isBusy() || isSyncing() || isCardBusy(btnCardKey(save))) return;
    const id = save.closest<HTMLElement>('.card')?.id;
    discardDraft();
    document.querySelector<HTMLElement>(`#${id} .js-card-toggle`)?.focus();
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

interface FormValues {
  baseline: string;
  fields: { value: string; checked: boolean }[];
}

interface FormDirtyTracker {
  refresh(): void;
  read(): FormValues;
  /** Pass what was read before saving, so later typing stays a draft. */
  commit(saved?: FormValues): void;
}

export const _formDirty = new Map<string, FormDirtyTracker>();

export function trackFormDirty(
  root: HTMLElement,
  button: string,
  selector: string | HTMLElement | null,
  forceDirty: () => boolean = () => false,
  /** For a card with two drafts, which is not redrawn while the other one is open. */
  showStored?: () => void,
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
  const read = (): FormValues => ({ baseline: snapshot(), fields: capture() });
  const refresh = () => {
    const btn = root.querySelector<HTMLButtonElement>(`#btn-save-${button}`);
    const changed = snapshot() !== baseline;
    if (!btn) return;
    setSaveDirty(btn, forceDirty() || changed, changed);
    const status = btn.closest('.form-actions')?.querySelector('.settings-draft-status');
    if (status) status.textContent = changed ? t.settings.unsaved : '';
  };
  const { setErr } = makeDialogHelpers(root);
  const clearError = (field: EventTarget | null) => {
    const id = (field as HTMLElement | null)?.id;
    if (id) setErr(id, '');
  };
  scope?.addEventListener('input', (e) => clearError(e.target));
  scope?.addEventListener('input', refresh);
  scope?.addEventListener('change', refresh);
  const discardDraft = () => {
    const currentFields = fields();
    if (currentFields.length !== savedFields.length) {
      notify(t.settings.fieldsChanged, {
        variant: 'error',
      });
      return;
    }
    currentFields.forEach((field, index) => {
      const saved = savedFields[index];
      field.value = saved.value;
      if (field instanceof HTMLInputElement) field.checked = saved.checked;
    });
    if (showStored) {
      showStored();
      baseline = snapshot();
      savedFields = capture();
    }
    currentFields.forEach((field) => {
      clearError(field);
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
    refresh();
    // A sync may have saved newer values since the card was drawn.
    document.dispatchEvent(new Event(DRAFT_DISCARDED));
  };
  const bindActions = () =>
    bindDraftActions(root.querySelector<HTMLButtonElement>(`#btn-save-${button}`), discardDraft);
  bindActions();
  refresh();
  return {
    refresh,
    read,
    commit(saved = read()) {
      ({ baseline, fields: savedFields } = saved);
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
  return (err as Error)?.message || t.settings.unknownError;
}

const _cardBusy = new Set<CardKey>();

export function isCardBusy(key: CardKey): boolean {
  return _cardBusy.has(key);
}

/** Every card write goes through this, never withButtonGuard directly. */
export async function withCardGuard<T>(
  cardKey: CardKey,
  btn: HTMLButtonElement | HTMLInputElement,
  action: () => Promise<T>,
  opts: { busyText?: string; keepDisabledOnSuccess?: boolean; allowDuringConflict?: boolean } = {},
): Promise<T | undefined> {
  if (!opts.allowDuringConflict && !allowSyncWrite()) {
    throw new Error(t.settings.resolveFirst);
  }
  // Also hold the background write lock so saves and auto-resync never overlap.
  if (isCardBusy(cardKey) || isBusy() || isSyncing()) return undefined;
  _cardBusy.add(cardKey);
  setBusy(true);
  applySyncBusyState();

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
    applySyncBusyState();
    for (const b of siblingBtns) b.disabled = false;
    cardEl?.querySelectorAll<HTMLButtonElement>('button[data-dirty]').forEach(applySaveDirtyState);
  }
}

export const SYNC_LOCK_EXEMPT_IDS = new Set([
  'btn-add-acct',
  'btn-add-hold',
  'btn-add-goal',
  'btn-add-property',
  'btn-retry-report',
  'btn-view-history',
  'btn-copy-diagnostics',
  'btn-view-points',
]);
export const SYNC_BUSY_TITLE = t.settings.syncBusyTitle;
const SETTINGS_DEFAULT_COLLAPSE_MARKER = 'settings-defaults-v1';
const SETTINGS_DEFAULT_COLLAPSED_CARDS: ReadonlySet<CardKey> = new Set([
  'portfolio-behavior',
  'integrations',
  'cache',
  'backup',
  'reports',
  'config-history',
  'reset',
]);

export const SETTINGS_TABS: ReadonlyArray<{
  view: SettingsView;
  label: string;
  desc: string;
  panel: string;
}> = [
  {
    view: 'portfolio',
    ...t.settings.tabs.portfolio,
    panel: 'settings-group-portfolio',
  },
  {
    view: 'planning',
    ...t.settings.tabs.planning,
    panel: 'settings-group-tracking',
  },
  {
    view: 'advanced',
    ...t.settings.tabs.advanced,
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
  | 'config-history'
  | 'reset';

export function restoreResultToast(result: 'busy' | 'cancelled' | Applied): void {
  const text = t.settings.backup;
  if (result === 'busy') toastResult('backup-msg', text.busy, 'error');
  else if (result === 'cancelled') toastResult('backup-msg', text.cancelled, 'info');
  else if (result === 'not-replaced') {
    toastResult('backup-msg', t.settings.newerDrive.notReplaced, 'error');
  } else if (result === 'not-uploaded') toastResult('backup-msg', text.notUploaded, 'info');
  else toastResult('backup-msg', text.complete, 'success');
}
