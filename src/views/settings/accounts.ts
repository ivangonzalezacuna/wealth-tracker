import { combineList } from '../../app/combineDraft';
import { countryLabel } from '../../model/countryCurrency';
import { accountRows, rowsToAccounts } from '../../sync/entryRows';
import { t } from '../../i18n';
import {
  getAccounts,
  setAccounts,
  saveAccountLifecycle,
  getRetiredAccountIds,
  retireAccountIdsSafely,
  getContributionBudgetAmount,
} from '../../store/config';
import { DEFAULT_ITEM_COLOR, nextColor } from '../../colors';
import { saveCard } from './draftBar';
import { loadSnapshots } from '../../db';
import {
  validatePrimaryInvestment,
  validateAccountRanges,
  validateAccountIds,
  validateAccountLabels,
  isAccountOpenNow,
} from '../../model/accounts';
import { parsePositionKey } from '../../model/snapshotPositions';
import { accountLifecycleDialog } from '../../ui/accountLifecycleDialog';
import { showMsg, fmtPctNeg } from '../../utils';
import type { Account, Holding } from '../../types';
import { accountSuggestions } from '../../model/accountSuggestions';
import { bindChipGroup, chipButtonsHtml } from '../../ui/filterBar';
import { bindSearch, matchesQuery, searchHtml, setSearch } from '../../ui/search';
import { accountDialog } from '../../ui/accountDialog';
import { ACCOUNT_TYPES, shortAccountType } from '../../model/accountTypes';
import { formatMonth } from '../../dateFormat';
import { closedLast, listHeaderHtml, listRowHtml } from './listRow';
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
  setRowError,
  keptItems,
  clearDraftMarks,
  blockInvalidRows,
  createEditableListController,
} from './editableList';

function accountDialogSuggestions(accounts: Account[]) {
  return accountSuggestions(keptItems(accounts));
}

function accountTypeKey(a: Account): string {
  return a.moneyType || 'other';
}

function accountTypeChipLabel(type: string): string {
  return type === 'other' ? t.settings.chips.other : shortAccountType(type);
}

function accountTypesInUse(all: Account[]): string[] {
  const used = new Set(all.map(accountTypeKey));
  const known = ACCOUNT_TYPES.map((t) => t.value).filter((v) => used.has(v));
  return known.concat([...used].filter((v) => !known.includes(v)).sort());
}

function filterSettingsAccounts(all: Account[], omit?: 'type' | 'lifecycle'): Account[] {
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
    return matchesQuery(
      [
        a.label,
        a.institution,
        a.group,
        a.country,
        countryLabel(a.country || ''),
        a.currency,
        accountTypeChipLabel(accountTypeKey(a)),
      ],
      ss._accountsSettingsSearch,
    );
  });
}

function settingsAccountChips(all: Account[]): string {
  const context = filterSettingsAccounts(all, 'type');
  return chipButtonsHtml({
    attr: 'afilter',
    value: ss._accountsSettingsFilter,
    chips: [
      { value: 'all', label: t.settings.chips.all, count: context.length },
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
    return `<p class="note settings-acct-empty">${t.settings.accounts.noMatch}</p>`;
  if (!filtered.length) return '';
  return (
    listHeaderHtml([
      t.settings.columns.name,
      t.settings.columns.institution,
      t.settings.columns.type,
      t.settings.columns.details,
      t.settings.columns.role,
    ]) +
    closedLast(filtered, (a) => !isAccountOpenNow(a))
      .map((a) => renderAccountRow(a, all.indexOf(a)))
      .join('')
  );
}

function settingsLifecycleChips(all: Account[]): string {
  const context = filterSettingsAccounts(all, 'lifecycle');
  return chipButtonsHtml({
    attr: 'lfilter',
    value: ss._accountsLifecycleFilter,
    chips: [
      { value: 'all', label: t.settings.chips.all, count: context.length },
      {
        value: 'open',
        label: t.settings.chips.open,
        count: context.filter(isAccountOpenNow).length,
      },
      {
        value: 'closed',
        label: t.settings.chips.closed,
        count: context.filter((a) => !isAccountOpenNow(a)).length,
      },
    ],
  });
}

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
    ss._holdingsTypeFilter === 'all' &&
    all.every((h) => h.active)
  );
}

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
      ${settingsCardHeader('accounts', t.settings.accounts.title, t.settings.accounts.count(accounts.length))}
      <div class="card-body">
        <p class="note u-mb-3 js-list-intro" ${accounts.length ? 'hidden' : ''}>${t.settings.accounts.intro}</p>
        <div class="filter-bar filter-bar-stacked settings-acct-filter-bar"${accountFilterHidden(accounts) ? ' hidden' : ''}>
          ${searchHtml({
            id: 'settings-acct-search',
            value: ss._accountsSettingsSearch,
            placeholder: t.settings.accounts.search,
            ariaLabel: t.settings.accounts.searchLabel,
          })}
          <div class="range-toggle segmented filter-chips" id="acct-lifecycle-toggle" role="group" aria-label="${t.settings.accounts.lifecycleLabel}"${ss._accountsLifecycleFilter === 'all' && !accounts.some((a) => !isAccountOpenNow(a)) ? ' hidden' : ''}>${settingsLifecycleChips(accounts)}</div>
          <div class="range-toggle segmented filter-chips" id="acct-filter-toggle" role="group" aria-label="${t.settings.accounts.typesLabel}"${types.length < 2 ? ' hidden' : ''}>${settingsAccountChips(accounts)}</div>
        </div>
        <div id="settings-accounts-tbl" class="settings-items settings-list settings-grid">
          ${rows}
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-add-acct">${t.settings.accounts.add}</button>
          <button class="btn btn-primary btn-sm" id="btn-save-accts" data-save-for="accts-msg" data-dirty="false" title="${t.settings.noChangesTitle}" disabled>${t.settings.accounts.save}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="accts-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

function renderAccountRow(a: Account, i: number): string {
  const type = shortAccountType(a.moneyType || '');
  const open = isAccountOpenNow(a);
  const lastClosed = a.closedPeriods?.at(-1)?.closedFromMonth;
  const currency = a.currency && a.currency.toUpperCase() !== 'EUR' ? a.currency.toUpperCase() : '';
  const details = [currency, a.group ?? ''].filter(Boolean);
  const status = [
    open
      ? ''
      : lastClosed
        ? t.settings.accounts.closedOn(formatMonth(lastClosed))
        : t.settings.accounts.closed,
    !a.locked
      ? ''
      : a.lockedUntil
        ? t.settings.accounts.lockedTo(a.lockedUntil)
        : t.settings.accounts.locked,
  ].filter(Boolean);
  return listRowHtml(
    {
      color: a.color || DEFAULT_ITEM_COLOR,
      name: a.label || t.settings.accounts.newName,
      sub: [type, a.institution === a.label ? '' : a.institution, ...status]
        .filter(Boolean)
        .join(' · '),
      cols: [a.institution ?? '', type, details.join(' · ')],
      primary: a.annualReturnPct
        ? t.settings.accounts.perYear(fmtPctNeg(a.annualReturnPct, 2))
        : '',
      negative: (a.annualReturnPct ?? 0) < 0,
      note: [a.isPrimaryInvestment ? t.settings.accounts.primary : '', ...status]
        .filter(Boolean)
        .join(' · '),
      mobileNote: a.isPrimaryInvestment ? t.settings.accounts.primary : '',
      closed: !open,
    },
    a,
    i,
    'acct',
    'account',
    'settings-acct-row',
  );
}

async function hasHistory(accountKeys: string[]): Promise<boolean> {
  if (!accountKeys.length) return false;
  const snaps = await loadSnapshots();
  return snaps.some(
    (s) =>
      accountKeys.some((key) => typeof s[key] === 'number' && Number(s[key]) !== 0) ||
      Object.keys(s).some((key) => accountKeys.includes(parsePositionKey(key)?.accountId || '')),
  );
}

async function toggleAccountRemoval(
  controller: EditableListController<Account>,
  idx: number,
  root: HTMLElement,
): Promise<void> {
  if (isCardBusy('accounts')) return;
  const a = controller.items()[idx];
  if (!a) return;
  if (isRemovedDraft(a)) {
    controller.toggleRemoval(idx);
    return;
  }
  const refuse = (reason: string) => {
    setRowError(a, reason);
    // Only the rows, so the search and filter that found this account stay.
    applyAccountsFilter(root);
    root.querySelector<HTMLElement>(`.js-del-acct[data-idx="${idx}"]`)?.focus();
  };
  if (a.closedPeriods?.length) return refuse(t.settings.accounts.hasLifecycle);
  const accountKeys = [a?.id, a?.key].filter((k): k is string => !!k && k.trim().length > 0);
  if (await hasHistory(accountKeys)) return refuse(t.settings.accounts.rowHasHistory);
  controller.toggleRemoval(idx);
}

interface FirstSetup {
  restore: () => void;
  saved: () => void;
}
let _firstSetup: FirstSetup | null = null;

export function addFirstAccount(setup: FirstSetup): void {
  _firstSetup = setup;
  document.getElementById('btn-add-acct')?.click();
}

export function attachAccountListeners(root: HTMLElement): void {
  const controller = createEditableListController<Account>({
    getItems: () => ss._accounts ?? [],
    apply: (updated) => rerenderAccountsTable(root, updated),
    msgId: 'accts-msg',
    stored: getAccounts,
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
    controller.begin();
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
  bindSearch('settings-acct-search', (value) => {
    ss._accountsSettingsSearch = value;
    applyAccountsFilter(root);
  });
  root.querySelector('#btn-add-acct')?.addEventListener('click', async () => {
    const setup = _firstSetup;
    _firstSetup = null;
    const draft = await accountDialog({
      existingLabels: controller.items().map((a) => a.label),
      color: nextColor(controller.items().map((a) => a.color)),
      ...accountDialogSuggestions(controller.items()),
      onRestore: setup?.restore,
    });
    if (!draft) return;
    draft.order = controller.items().length + 1;
    controller.previewAdd(draft);
    const save = document.getElementById('btn-save-accts') as HTMLButtonElement | null;
    if (setup && save && (await saveCard(save))) setup.saved();
  });

  root.querySelector('#settings-accounts-tbl')?.addEventListener('click', async (e) => {
    const editBtn = (e.target as Element).closest('.js-edit-acct') as HTMLElement | null;
    if (!editBtn) return;
    const idx = parseInt(editBtn.dataset.idx ?? '');
    if (isNaN(idx)) return;
    const accounts = controller.items();
    const existing = accounts[idx];
    if (!existing) return;
    controller.begin();
    const draft = await accountDialog({
      existing,
      onLifecycle: (mode) => {
        if (controller.stillAt(idx, existing)) void stageLifecycle(idx, mode);
      },
      existingLabels: accounts.filter((_, i) => i !== idx).map((a) => a.label),
      ...accountDialogSuggestions(accounts),
      onRemove: () => {
        if (controller.stillAt(idx, existing)) void toggleAccountRemoval(controller, idx, root);
      },
    });
    if (!draft) return;
    draft.order = existing.order;
    controller.previewUpdate(idx, draft, existing);
  });

  root.querySelector('#btn-save-accts')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-accts') as HTMLButtonElement;
    const all = ss._accounts ?? [];
    let accounts = keptItems(all);
    let removedIds = all
      .filter(isRemovedDraft)
      .map((a) => a.id)
      .filter((id): id is string => !!id);
    const blocked = (check: (list: Account[]) => string | null) =>
      blockInvalidRows({
        msgId: 'accts-msg',
        noun: 'account',
        items: accounts,
        check,
        rerender: () => {
          // The filter could hide invalid rows.
          ss._accountsLifecycleFilter = 'all';
          rerenderAccountsTable(root, all);
        },
      });
    if (
      blocked((list) =>
        list.some((a) => !a.label) ? t.settings.accounts.needsName : validateAccountLabels(list),
      )
    )
      return;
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
    if (
      blocked(
        (list) =>
          validateAccountIds(list) ??
          validatePrimaryInvestment(list) ??
          validateAccountRanges(list),
      )
    )
      return;
    try {
      let message = t.settings.accounts.saved;
      // setAccounts first, so retirement's settings write sees current accounts.
      const saved = await withCardGuard(
        'accounts',
        btn,
        async () => {
          const list = await combineList(
            controller.openedIfChanged(),
            accounts,
            getAccounts,
            accountRows,
            rowsToAccounts,
          );
          if (!list) return false;
          accounts = list;
          removedIds = removedIds.filter((id) => !list.some((a) => a.id === id));
          const problem =
            validateAccountLabels(list) ??
            validateAccountIds(list) ??
            validatePrimaryInvestment(list) ??
            validateAccountRanges(list);
          if (problem) throw new Error(problem);
          // Newer snapshots can hold values for an account removed here.
          if (await hasHistory(removedIds)) throw new Error(t.settings.accounts.hasHistory);
          if (ss._lifecycleDirty) await saveAccountLifecycle(accounts, ss._accountSettingsPatch);
          else {
            await setAccounts(accounts);
          }
          if (removedIds.length > 0 && !(await retireAccountIdsSafely(removedIds))) {
            message = t.settings.accounts.savedPendingIds;
          }
          return true;
        },
        { busyText: t.settings.saving },
      );
      if (!saved) return;
      clearDraftMarks(all);
      ss._accountSettingsPatch = {};
      ss._lifecycleDirty = false;
      rerenderAccountsTable(root, accounts);
      setListDraftState('accts-msg', false);
      // Unfinished work must survive Save all, which mutes successes.
      const unfinished = message === t.settings.accounts.savedPendingIds;
      toastResult('accts-msg', message, unfinished ? 'info' : 'success');
    } catch (err) {
      toastResult('accts-msg', t.settings.accounts.saveFailed(errorText(err)), 'error');
    }
  });

  root.querySelector('#settings-accounts-tbl')?.addEventListener('click', (e) => {
    const delBtn = (e.target as Element).closest('.js-del-acct') as HTMLButtonElement | null;
    if (!delBtn) return;
    const idx = parseInt(delBtn.dataset.idx ?? '');
    if (!isNaN(idx)) void toggleAccountRemoval(controller, idx, root);
  });
}

export function rerenderAccountsTable(root: HTMLElement, accounts: Account[]): void {
  ss._accounts = accounts.slice();
  const summary = root.querySelector('#settings-heading-accounts .settings-card-summary');
  if (summary) summary.textContent = t.settings.accounts.count(accounts.length);
  ss._accountsSettingsFilter = 'all';
  ss._accountsSettingsSearch = '';
  setSearch('settings-acct-search', '');
  root.querySelector('.js-list-intro')?.toggleAttribute('hidden', accounts.length > 0);
  const tbl = root.querySelector('#settings-accounts-tbl') as HTMLElement | null;
  if (!tbl) return;
  tbl.innerHTML = settingsAccountRows(accounts);
  syncAccountFilterBar(root, accounts);
}
