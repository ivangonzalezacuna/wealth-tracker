import {
  getAccounts,
  setAccounts,
  saveAccountLifecycle,
  getRetiredAccountIds,
  retireAccountIdsSafely,
  getContributionBudgetAmount,
} from '../../store/config';
import { loadSnapshots, saveSnapshots } from '../../db';
import {
  validatePrimaryInvestment,
  validateAccountRanges,
  validateAccountIds,
  validateAccountLabels,
  isAccountOpenNow,
} from '../../model/accounts';
import { parsePositionKey } from '../../model/snapshotPositions';
import { accountLifecycleDialog } from '../../ui/accountLifecycleDialog';
import { showMsg, esc, fmtPctNeg } from '../../utils';
import type { Account, Holding, Snapshot } from '../../types';
import { accountSuggestions } from '../../model/accountSuggestions';
import { bindChipGroup, bindSearchClear, chipButtonsHtml, searchHtml } from '../../ui/filterBar';
import { notify } from '../../ui/toast';
import { accountDialog } from '../../ui/accountDialog';
import { ACCOUNT_TYPES } from '../../model/accountTypes';
import { ss } from './state';
import {
  settingsCardHeader,
  setListDraftState,
  bindDraftActions,
  toastResult,
  errorText,
  isCardBusy,
  withCardGuard,
} from './shared';
import { generateId } from './helpers';
import type { EditableListController } from './editableList';
import {
  isRemovedDraft,
  keptItems,
  clearDraftMarks,
  draftRowClass,
  draftBadge,
  rowActionsHtml,
  createEditableListController,
} from './editableList';

// ── Accounts ──────────────────────────────────────────────

/** In-memory list of accounts kept in sync by add/edit/delete dialog operations. */

/** Dialog suggestions from the accounts that stay (rows marked for removal don't count). */
function accountDialogSuggestions(accounts: Account[]) {
  return accountSuggestions(keptItems(accounts));
}

// Unsaved list changes are tracked per item object, so they survive filtered
// re-renders and nothing is persisted until the card's Save button is used.
export function accountTypeKey(a: Account): string {
  return a.moneyType || 'other';
}

function accountTypeChipLabel(type: string): string {
  if (type === 'other') return 'Other';
  const label = ACCOUNT_TYPES.find((t) => t.value === type)?.label || type;
  // "AVD (Altersvorsorgedepot)" -> "AVD": chips stay short.
  return label.replace(/\s*\(.*\)$/, '');
}

/** Account types in use, in the canonical ACCOUNT_TYPES order (unknown types last). */
function accountTypesInUse(all: Account[]): string[] {
  const used = new Set(all.map(accountTypeKey));
  const known = ACCOUNT_TYPES.map((t) => t.value).filter((v) => used.has(v));
  return known.concat([...used].filter((v) => !known.includes(v)).sort());
}

function filterSettingsAccounts(all: Account[], omit?: 'type' | 'lifecycle'): Account[] {
  const q = ss._accountsSettingsSearch.trim().toLowerCase();
  return all.filter((a) => {
    if (omit !== 'lifecycle' && ss._accountsLifecycleFilter === 'open' && !isAccountOpenNow(a))
      return false;
    if (omit !== 'lifecycle' && ss._accountsLifecycleFilter === 'closed' && isAccountOpenNow(a))
      return false;
    if (
      omit !== 'type' &&
      ss._accountsSettingsFilter !== 'all' &&
      accountTypeKey(a) !== ss._accountsSettingsFilter
    )
      return false;
    if (!q) return true;
    return [
      a.label,
      a.institution,
      a.group,
      a.country,
      a.currency,
      accountTypeChipLabel(accountTypeKey(a)),
    ].some((v) => (v || '').toLowerCase().includes(q));
  });
}

function settingsAccountChips(all: Account[]): string {
  const context = filterSettingsAccounts(all, 'type');
  return chipButtonsHtml({
    attr: 'afilter',
    value: ss._accountsSettingsFilter,
    chips: [
      { value: 'all', label: 'All', count: context.length },
      ...accountTypesInUse(all)
        .map((type) => ({
          value: type,
          label: accountTypeChipLabel(type),
          count: context.filter((a) => accountTypeKey(a) === type).length,
        }))
        .filter((chip) => chip.count > 0 || chip.value === ss._accountsSettingsFilter),
    ],
  });
}

function settingsAccountRows(all: Account[]): string {
  const filtered = filterSettingsAccounts(all);
  if (!filtered.length && all.length)
    return `<p class="note settings-acct-empty">No accounts match the current filter.</p>`;
  // Keep the original index so edit/remove operations target the right account.
  return filtered.map((a) => renderAccountRow(a, all.indexOf(a))).join('');
}

function settingsLifecycleChips(all: Account[]): string {
  const context = filterSettingsAccounts(all, 'lifecycle');
  return chipButtonsHtml({
    attr: 'lfilter',
    value: ss._accountsLifecycleFilter,
    chips: [
      { value: 'all', label: 'All', count: context.length },
      { value: 'open', label: 'Open', count: context.filter(isAccountOpenNow).length },
      {
        value: 'closed',
        label: 'Closed',
        count: context.filter((a) => !isAccountOpenNow(a)).length,
      },
    ],
  });
}

/** Search and chips show on longer lists, or while filtering or with closed items. */
const FILTER_MIN_ITEMS = 6;

function accountFilterHidden(all: Account[]): boolean {
  return (
    all.length < FILTER_MIN_ITEMS &&
    !ss._accountsSettingsSearch &&
    ss._accountsSettingsFilter === 'all' &&
    ss._accountsLifecycleFilter === 'all' &&
    !all.some((account) => !isAccountOpenNow(account))
  );
}

export function holdingFilterHidden(all: Holding[]): boolean {
  return (
    all.length < FILTER_MIN_ITEMS &&
    !ss._holdingsSettingsSearch &&
    ss._holdingsSettingsFilter === 'all' &&
    all.every((h) => h.active)
  );
}

/** Type chips only show with 2+ types. */
function syncAccountFilterBar(root: ParentNode, all: Account[]): void {
  const lifecycle = root.querySelector<HTMLElement>('#acct-lifecycle-toggle');
  if (lifecycle)
    lifecycle.hidden =
      ss._accountsLifecycleFilter === 'all' && !all.some((account) => !isAccountOpenNow(account));
  if (lifecycle) lifecycle.innerHTML = settingsLifecycleChips(all);
  const bar = root.querySelector<HTMLElement>('.settings-acct-filter-bar');
  if (bar) bar.hidden = accountFilterHidden(all);
  const chips = root.querySelector<HTMLElement>('#acct-filter-toggle');
  if (chips) {
    chips.innerHTML = settingsAccountChips(all);
    chips.hidden = accountTypesInUse(all).length < 2 && ss._accountsSettingsFilter === 'all';
  }
}

function applyAccountsFilter(root: HTMLElement): void {
  const all = ss._accounts ?? [];
  const tbl = root.querySelector('#settings-accounts-tbl');
  if (tbl) tbl.innerHTML = settingsAccountRows(all);
  syncAccountFilterBar(root, all);
}

export function renderAccountsCard(accounts: Account[]): string {
  ss._accounts = accounts.slice();
  ss._accountSettingsPatch = {};
  ss._lifecycleDirty = false;
  if (
    ss._accountsSettingsFilter !== 'all' &&
    !accountTypesInUse(accounts).includes(ss._accountsSettingsFilter)
  )
    ss._accountsSettingsFilter = 'all';
  const rows = settingsAccountRows(accounts);
  const types = accountTypesInUse(accounts);

  return `
    <div class="card card-collapsible" id="settings-card-accounts" data-card-key="accounts">
      ${settingsCardHeader('accounts', 'Accounts', `${accounts.length} account${accounts.length === 1 ? '' : 's'}`)}
      <div class="card-body">
        <p class="note mb-2">One row per bank account or portfolio, tracked in each monthly snapshot.</p>
        <div class="filter-bar filter-bar-stacked settings-acct-filter-bar"${accountFilterHidden(accounts) ? ' hidden' : ''}>
          ${searchHtml({
            id: 'settings-acct-search',
            value: ss._accountsSettingsSearch,
            placeholder: 'Search name, institution or group',
            ariaLabel: 'Search accounts by name, institution, group or country',
          })}
          <div class="range-toggle segmented filter-chips" id="acct-lifecycle-toggle" role="group" aria-label="Show account lifecycle"${ss._accountsLifecycleFilter === 'all' && !accounts.some((a) => !isAccountOpenNow(a)) ? ' hidden' : ''}>${settingsLifecycleChips(accounts)}</div>
          <div class="range-toggle segmented filter-chips" id="acct-filter-toggle" role="group" aria-label="Show account types"${types.length < 2 ? ' hidden' : ''}>${settingsAccountChips(accounts)}</div>
        </div>
        <div id="settings-accounts-tbl" class="settings-items settings-list">
          ${rows}
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-add-acct">+ Add account</button>
          <button class="btn btn-primary btn-sm" id="btn-save-accts" data-save-for="accts-msg" data-dirty="false" title="No changes to save" disabled>Save accounts</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="accts-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

function renderAccountRow(a: Account, i: number): string {
  const typeLabel = esc(
    ACCOUNT_TYPES.find((t) => t.value === a.moneyType)?.label || a.moneyType || '',
  );
  const color = a.color || 'var(--ink-4)';
  const sub = [
    a.institution ? esc(a.institution) : '',
    typeLabel,
    a.group ? esc(a.group) : '',
    a.country ? esc(a.country) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const facts = [
    a.annualReturnPct ? `${fmtPctNeg(a.annualReturnPct, 2)}/yr` : '',
    a.currency && a.currency.toUpperCase() !== 'EUR' ? esc(a.currency.toUpperCase()) : '',
    a.locked ? `Locked${a.lockedUntil ? ' to ' + esc(a.lockedUntil) : ''}` : '',
  ].filter(Boolean);
  const badge =
    (isAccountOpenNow(a) ? '' : '<span class="badge">Closed</span>') +
    (a.isPrimaryInvestment ? '<span class="badge b-active">Primary</span>' : '') +
    draftBadge(a);
  const name = esc(a.label) || 'New account';

  return `
    <div class="settings-item settings-acct-row${draftRowClass(a)}" data-idx="${i}">
      <div class="settings-item-header">
        <span class="leg-sq" style="background:${esc(color)};flex-shrink:0"></span>
        <span class="settings-item-copy">
          <span class="settings-item-title" title="${name}">${name}</span>
          ${sub ? `<span class="settings-item-meta" title="${sub}">${sub}</span>` : ''}
        </span>
        ${settingsItemFacts(facts, badge)}
        ${rowActionsHtml(a, i, 'acct', 'account', name)}
      </div>
    </div>`;
}

export function settingsItemFacts(facts: string[], badge = ''): string {
  if (!facts.length && !badge) return '';
  return `<span class="settings-item-facts">${facts
    .map((f) => `<span class="settings-item-fact">${f}</span>`)
    .join('')}${badge}</span>`;
}

/** Mark an account for removal (or undo the mark). Nothing is persisted
 *  here; Save accounts commits the removal and retires its id. Accounts
 *  with stored snapshot balances cannot be marked at all. */
async function toggleAccountRemoval(
  controller: EditableListController<Account>,
  idx: number,
): Promise<void> {
  if (isCardBusy('accounts')) return;
  const a = controller.items()[idx];
  if (!a) return;
  if (isRemovedDraft(a)) {
    controller.toggleRemoval(idx);
    return;
  }
  if (a.closedPeriods?.length) {
    notify('Cannot remove an account with lifecycle history. Reopen this logical record instead.', {
      variant: 'error',
      source: 'accts-msg',
    });
    return;
  }
  const accountKeys = [a?.id, a?.key].filter((k): k is string => !!k && k.trim().length > 0);
  if (accountKeys.length > 0) {
    const snaps = await loadSnapshots();
    const hasHistory = snaps.some(
      (s) =>
        accountKeys.some((key) => typeof s[key] === 'number' && Number(s[key]) !== 0) ||
        Object.keys(s).some((key) => accountKeys.includes(parsePositionKey(key)?.accountId || '')),
    );
    if (hasHistory) {
      notify(
        'Cannot remove this account because it has historical snapshot values or account-linked ETF history. Keep its identity and use Close instead.',
        { variant: 'error', source: 'accts-msg' },
      );
      return;
    }
  }
  controller.toggleRemoval(idx);
}

async function migrateLegacySnapshotKeys(accounts: Account[]): Promise<void> {
  const keyMap = new Map<string, string>();
  for (const account of accounts) {
    const from = String(account.key || '')
      .trim()
      .toLowerCase();
    const to = String(account.id || '')
      .trim()
      .toLowerCase();
    if (!from || !to || from === to) continue;
    keyMap.set(from, to);
  }
  if (keyMap.size === 0) return;

  const snapshots = await loadSnapshots();
  let changed = false;
  const migrated = snapshots.map((snap) => {
    const next: Record<string, unknown> = { ...snap };
    for (const [legacyKey, currentKey] of keyMap.entries()) {
      const match = Object.keys(next).find((k) => k.toLowerCase() === legacyKey);
      if (!match || match === currentKey) continue;
      const legacyValue = next[match];
      const currentValue = next[currentKey];
      if (typeof legacyValue === 'number' && typeof currentValue !== 'number') {
        next[currentKey] = legacyValue;
        changed = true;
      }
      delete next[match];
      changed = true;
    }
    return next as Snapshot;
  });
  if (changed) await saveSnapshots(migrated);
}

export function attachAccountListeners(root: HTMLElement): void {
  const controller = createEditableListController<Account>({
    getItems: () => ss._accounts ?? [],
    apply: (updated) => rerenderAccountsTable(root, updated),
    msgId: 'accts-msg',
  });
  bindChipGroup(root.querySelector('#acct-lifecycle-toggle'), 'lfilter', (value) => {
    ss._accountsLifecycleFilter = value || 'all';
    applyAccountsFilter(root);
  });
  bindDraftActions(root.querySelector('#btn-save-accts'), () => {
    clearDraftMarks(controller.items());
    ss._accountSettingsPatch = {};
    ss._lifecycleDirty = false;
    rerenderAccountsTable(root, getAccounts().slice());
    setListDraftState('accts-msg', false);
  });
  const stageLifecycle = async (
    index: number,
    mode: Parameters<typeof accountLifecycleDialog>[0]['mode'],
  ) => {
    if (isCardBusy('accounts')) return;
    const accounts = controller.items();
    try {
      const result = await accountLifecycleDialog({
        accounts,
        accountIndex: index,
        snapshots: await loadSnapshots(),
        mode,
        contributionBudget: Number(
          ss._accountSettingsPatch.monthly_contrib_budget ?? getContributionBudgetAmount(),
        ),
      });
      if (!result || controller.items() !== accounts || isCardBusy('accounts')) return;
      for (let i = 0; i < result.accounts.length; i++) {
        if (result.accounts[i] !== accounts[i]) controller.previewUpdate(i, result.accounts[i]);
      }
      Object.assign(ss._accountSettingsPatch, result.settingsPatch);
      ss._lifecycleDirty = true;
      setListDraftState('accts-msg', true);
    } catch (error) {
      showMsg('accts-msg', errorText(error), false);
    }
  };
  bindChipGroup(root.querySelector('#acct-filter-toggle'), 'afilter', (value) => {
    ss._accountsSettingsFilter = value || 'all';
    applyAccountsFilter(root);
  });
  root.querySelector<HTMLInputElement>('#settings-acct-search')?.addEventListener('input', (e) => {
    ss._accountsSettingsSearch = (e.currentTarget as HTMLInputElement).value;
    applyAccountsFilter(root);
  });
  bindSearchClear(root.querySelector<HTMLElement>('.settings-acct-filter-bar'));
  root.querySelector('#btn-add-acct')?.addEventListener('click', async () => {
    const draft = await accountDialog({
      existingLabels: controller.items().map((a) => a.label),
      ...accountDialogSuggestions(controller.items()),
    });
    if (!draft) return;
    draft.order = controller.items().length + 1;
    controller.previewAdd(draft);
  });

  root.querySelector('#settings-accounts-tbl')?.addEventListener('click', async (e) => {
    const editBtn = (e.target as Element).closest('.js-edit-acct') as HTMLElement | null;
    if (!editBtn) return;
    const idx = parseInt(editBtn.dataset.idx ?? '');
    if (isNaN(idx)) return;
    const accounts = controller.items();
    const existing = accounts[idx];
    if (!existing) return;
    const draft = await accountDialog({
      existing,
      onLifecycle: (mode) => {
        void stageLifecycle(idx, mode);
      },
      existingLabels: accounts.filter((_, i) => i !== idx).map((a) => a.label),
      ...accountDialogSuggestions(accounts),
      onRemove: () => void toggleAccountRemoval(controller, idx),
    });
    if (!draft) return;
    draft.order = existing.order;
    controller.previewUpdate(idx, draft);
  });

  root.querySelector('#btn-save-accts')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-accts') as HTMLButtonElement;
    const all = ss._accounts ?? [];
    const accounts = keptItems(all);
    const removedIds = all
      .filter(isRemovedDraft)
      .map((a) => a.id)
      .filter((id): id is string => !!id);
    if (accounts.some((a) => !a.label)) {
      showMsg('accts-msg', 'Each account needs a name.', false);
      return;
    }
    const labelErr = validateAccountLabels(accounts);
    if (labelErr) {
      showMsg('accts-msg', labelErr, false);
      return;
    }
    // Auto-generate IDs for accounts that don't have one
    const taken = new Set([
      ...all.map((a) => (a.id || a.key || '').trim()).filter((id) => !!id),
      ...getRetiredAccountIds(),
    ]);
    for (const a of accounts) {
      if (!a.id) {
        const legacyKey = String(a.key || '').trim();
        a.id = legacyKey || generateId(a.label, taken);
        taken.add(a.id);
      }
    }
    const idErr = validateAccountIds(accounts);
    if (idErr) {
      showMsg('accts-msg', idErr, false);
      return;
    }
    const primErr = validatePrimaryInvestment(accounts);
    if (primErr) {
      showMsg('accts-msg', primErr, false);
      return;
    }
    const rangeErr = validateAccountRanges(accounts);
    if (rangeErr) {
      showMsg('accts-msg', rangeErr, false);
      return;
    }
    try {
      let message = 'Accounts saved';
      // setAccounts runs before retireAccountIdsSafely so getAccounts() is
      // correct before retirement's own settings write can trigger a refresh.
      // Retirement never throws: a failed write is queued and retried on load.
      const saved = await withCardGuard(
        'accounts',
        btn,
        async () => {
          if (ss._lifecycleDirty) await saveAccountLifecycle(accounts, ss._accountSettingsPatch);
          else {
            await migrateLegacySnapshotKeys(accounts);
            await setAccounts(accounts);
          }
          if (removedIds.length > 0 && !(await retireAccountIdsSafely(removedIds))) {
            message = 'Accounts saved (will finish reserving removed ids once back online)';
          }
          return true;
        },
        { busyText: 'Saving...' },
      );
      if (!saved) return;
      clearDraftMarks(all);
      ss._accountSettingsPatch = {};
      ss._lifecycleDirty = false;
      rerenderAccountsTable(root, accounts);
      setListDraftState('accts-msg', false);
      toastResult('accts-msg', message, 'success');
    } catch (err) {
      toastResult('accts-msg', 'Could not save accounts: ' + errorText(err), 'error');
    }
  });

  root.querySelector('#settings-accounts-tbl')?.addEventListener('click', (e) => {
    const delBtn = (e.target as Element).closest('.js-del-acct') as HTMLButtonElement | null;
    if (!delBtn) return;
    const idx = parseInt(delBtn.dataset.idx ?? '');
    if (!isNaN(idx)) void toggleAccountRemoval(controller, idx);
  });
}

export function rerenderAccountsTable(root: HTMLElement, accounts: Account[]): void {
  ss._accounts = accounts.slice();
  const summary = root.querySelector('#settings-heading-accounts .settings-card-summary');
  if (summary)
    summary.textContent = `${accounts.length} account${accounts.length === 1 ? '' : 's'}`;
  // Edits reset the filter so a new or changed account is always visible.
  ss._accountsSettingsFilter = 'all';
  ss._accountsSettingsSearch = '';
  const search = root.querySelector<HTMLInputElement>('#settings-acct-search');
  if (search) search.value = '';
  const tbl = root.querySelector('#settings-accounts-tbl') as HTMLElement | null;
  if (!tbl) return;
  tbl.innerHTML = settingsAccountRows(accounts);
  syncAccountFilterBar(root, accounts);
}
