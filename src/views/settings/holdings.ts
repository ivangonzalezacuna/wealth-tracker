import { t } from '../../i18n';
import { getHoldings, setHoldings } from '../../store/config';
import { nextColor } from '../../colors';
import { validateHoldings } from '../../model/holdings';
import { holdingPastDueNote, KINDS, valueLabel } from '../../model/holdingKinds';
import { formatMonth } from '../../dateFormat';
import { fmtPctNeg, holdingColor } from '../../utils';
import type { Holding, HoldingKind } from '../../types';
import { bindChipGroup, chipButtonsHtml } from '../../ui/filterBar';
import { bindSearch, matchesQuery, searchHtml, setSearch } from '../../ui/search';
import { holdingDialog } from '../../ui/holdingDialog';
import {
  buildHoldingSecuritySuggestions,
  loadAppSecuritySuggestions,
} from '../../app/securityData';
import { ss } from './state';
import { planAutofill, uniqueShortName } from '../../model/holdingsAutofill';
import { autofillDialog } from '../../ui/autofillDialog';
import {
  settingsCardHeader,
  setListDraftState,
  bindDraftActions,
  toastResult,
  errorText,
  isCardBusy,
  withCardGuard,
} from './shared';
import type { EditableListController } from './editableList';
import {
  keptItems,
  clearDraftMarks,
  blockInvalidRows,
  createEditableListController,
} from './editableList';
import { holdingFilterHidden } from './accounts';
import { closedLast, listHeaderHtml, listRowHtml } from './listRow';
import { parseHoldingName } from './helpers';

/** "No buy since" hints by ISIN. */
let _quiet = new Map<string, string>();

function filterSettingsHoldings(all: Holding[], omit?: 'status' | 'type'): Holding[] {
  return all.filter((h) => {
    if (omit !== 'status' && ss._holdingsSettingsFilter === 'active' && !h.active) return false;
    if (omit !== 'status' && ss._holdingsSettingsFilter === 'closed' && h.active) return false;
    if (omit !== 'type' && ss._holdingsTypeFilter !== 'all' && h.kind !== ss._holdingsTypeFilter)
      return false;
    return matchesQuery([h.shortName, h.name, h.isin], ss._holdingsSettingsSearch);
  });
}

function settingsHoldingChips(all: Holding[]): string {
  const context = filterSettingsHoldings(all, 'status');
  const activeCount = context.filter((h) => h.active).length;
  return chipButtonsHtml({
    attr: 'hfilter',
    value: ss._holdingsSettingsFilter,
    chips: [
      { value: 'all', label: t.settings.chips.all, count: context.length },
      { value: 'active', label: t.settings.chips.active, count: activeCount },
      { value: 'closed', label: t.settings.chips.closed, count: context.length - activeCount },
    ],
  });
}

/** Kinds in use, in the order of the type picker. */
function holdingKindsInUse(all: Holding[]): HoldingKind[] {
  const used = new Set(all.map((h) => h.kind));
  return (Object.keys(KINDS) as HoldingKind[]).filter((kind) => used.has(kind));
}

/** Only worth showing once the list mixes types (or while a type is picked). */
function typeFilterHidden(all: Holding[]): boolean {
  return holdingKindsInUse(all).length < 2 && ss._holdingsTypeFilter === 'all';
}

function settingsHoldingTypeChips(all: Holding[]): string {
  const context = filterSettingsHoldings(all, 'type');
  return chipButtonsHtml({
    attr: 'tfilter',
    value: ss._holdingsTypeFilter,
    chips: [
      { value: 'all', label: t.settings.chips.all, count: context.length },
      ...holdingKindsInUse(all).map((kind) => ({
        value: kind,
        label: KINDS[kind].label,
        count: context.filter((h) => h.kind === kind).length,
      })),
    ],
  });
}

function settingsHoldingRows(all: Holding[]): string {
  const filtered = filterSettingsHoldings(all);
  if (!filtered.length && all.length)
    return `<p class="note settings-hold-empty">${t.settings.holdings.noMatch}</p>`;
  // Keep the original index so delete/edit operations target the right holding.
  if (!filtered.length) return '';
  return (
    listHeaderHtml([
      t.settings.columns.name,
      'ISIN',
      t.settings.columns.type,
      t.settings.columns.details,
      t.settings.columns.target,
    ]) +
    closedLast(filtered, (h) => !h.active)
      .map((h) => renderHoldingRow(h, all.indexOf(h)))
      .join('')
  );
}

export function renderHoldingsCard(holdings: Holding[]): string {
  // Cache the full list for merge-back when filter is active
  ss._holdings = holdings.slice();
  ss._allHoldings = holdings.slice();
  const activeCount = holdings.filter((h) => h.active).length;
  const rows = settingsHoldingRows(holdings);

  return `
    <div class="card card-collapsible" id="settings-card-holdings" data-card-key="holdings">
      ${settingsCardHeader('holdings', t.settings.holdings.title, t.settings.holdings.summary(holdings.length, activeCount))}
      <div class="card-body">
        <div class="filter-bar filter-bar-stacked settings-hold-filter-bar"${holdingFilterHidden(holdings) ? ' hidden' : ''}>
          ${searchHtml({
            id: 'settings-hold-search',
            value: ss._holdingsSettingsSearch,
            placeholder: t.settings.holdings.search,
            ariaLabel: t.settings.holdings.searchLabel,
          })}
          <div class="range-toggle segmented filter-chips" id="hold-filter-toggle" role="group" aria-label="${t.settings.holdings.statusLabel}">${settingsHoldingChips(holdings)}</div>
          <div class="range-toggle segmented filter-chips" id="hold-type-toggle" role="group" aria-label="${t.settings.holdings.typeLabel}"${typeFilterHidden(holdings) ? ' hidden' : ''}>${settingsHoldingTypeChips(holdings)}</div>
        </div>
        ${holdings.length ? '' : `<p class="note js-no-holdings">${t.settings.holdings.intro}</p>`}
        <div id="settings-holdings-tbl" class="settings-items settings-list settings-grid">
          ${rows}
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-add-hold">${t.settings.holdings.add}</button>
          <button class="btn ${holdings.length ? 'btn-outline' : 'btn-primary'} btn-sm" id="btn-autofill-holds" hidden>${t.settings.holdings.fromTransactions}</button>
          <button class="btn btn-primary btn-sm" id="btn-save-holds" data-save-for="holds-msg" data-dirty="false" title="${t.settings.noChangesTitle}" disabled>${t.settings.holdings.save}</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="holds-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

/** What a row shows in its details column: the fields that tell holdings of one kind apart. */
function holdingDetails(h: Holding): string {
  const ter = 'ter' in h && h.ter != null && isFinite(h.ter) ? `TER ${fmtPctNeg(h.ter, 2)}` : '';
  const parts =
    h.kind === 'fund'
      ? [ter, h.acc ? t.settings.holdings.acc : t.settings.holdings.dist]
      : h.kind === 'etc'
        ? [ter, valueLabel('etc', 'underlying', h.underlying)]
        : h.kind === 'stock'
          ? [h.region ? valueLabel('stock', 'region', h.region) : '']
          : h.kind === 'bond'
            ? [
                valueLabel('bond', 'issuer', h.issuer),
                t.settings.holdings.coupon(fmtPctNeg(h.coupon, 2)),
              ]
            : h.kind === 'derivative'
              ? [valueLabel('derivative', 'product', h.product), h.underlying]
              : [];
  return parts.filter(Boolean).join(' · ');
}

function renderHoldingRow(h: Holding, i: number): string {
  const name = h.shortName || h.isin || t.settings.holdings.newName;
  const longName = h.name && h.name !== h.shortName ? h.name : '';
  const pastDue = holdingPastDueNote(h);
  const quiet = h.active ? _quiet.get(h.isin) : undefined;
  const maturity =
    h.kind === 'bond' && h.active ? t.settings.holdings.matures(formatMonth(h.maturity)) : '';
  // The row keeps the first sentence of the note; the dialog shows the rest.
  const note = !h.active
    ? t.settings.holdings.closed
    : (pastDue?.split('. ')[0] ?? (maturity || quiet));
  return listRowHtml(
    {
      color: holdingColor(h.color, i),
      name,
      sub: [h.isin, longName].filter(Boolean).join(' · '),
      cols: [h.isin, KINDS[h.kind].label, holdingDetails(h)],
      primary:
        h.targetPct != null && isFinite(h.targetPct)
          ? t.settings.holdings.target(fmtPctNeg(h.targetPct, 2))
          : '',
      note,
      warn: Boolean(pastDue || (h.active && !maturity && quiet)),
      fallback: KINDS[h.kind].label,
      closed: !h.active,
    },
    h,
    i,
    'hold',
    'holding',
    'settings-hold-row',
  );
}

/**
 * Scoped repaint: rewrite only the holdings table rows and filter-button
 * active state. Does NOT touch sibling cards, so collapse state is preserved.
 */
function applyHoldingsFilter(root: HTMLElement): void {
  const all = ss._allHoldings ?? getHoldings();
  const tbl = root.querySelector('#settings-holdings-tbl');
  if (tbl) tbl.innerHTML = settingsHoldingRows(all);
  const chips = root.querySelector('#hold-filter-toggle');
  if (chips) chips.innerHTML = settingsHoldingChips(all);
  const types = root.querySelector<HTMLElement>('#hold-type-toggle');
  if (types) {
    types.innerHTML = settingsHoldingTypeChips(all);
    types.hidden = typeFilterHidden(all);
  }
  const bar = root.querySelector<HTMLElement>('.settings-hold-filter-bar');
  if (bar) bar.hidden = holdingFilterHidden(all);
}

/** Mark a holding for removal (or undo the mark); Save holdings commits it. */
function toggleHoldingRemoval(controller: EditableListController<Holding>, idx: number): void {
  if (isCardBusy('holdings')) return;
  controller.toggleRemoval(idx);
}

/** Updates the button and the row hints, which both come from the transactions. */
function applyTransactionPlan(root: HTMLElement, holdings: Holding[]): void {
  const { proposals, quiet } = planAutofill(ss._suggestionTransactions, holdings);
  _quiet = quiet;
  const btn = root.querySelector<HTMLButtonElement>('#btn-autofill-holds');
  if (!btn) return;
  btn.hidden = !proposals.length;
  const count = proposals.filter((p) => p.selected).length;
  btn.textContent = count
    ? t.settings.holdings.fromTransactionsCount(count)
    : t.settings.holdings.fromTransactions;
}

/** Previews the securities that are not holdings yet and adds the picked ones as drafts. */
async function addFromTransactions(
  root: HTMLElement,
  controller: EditableListController<Holding>,
): Promise<void> {
  const current = controller.items();
  const { proposals } = planAutofill(ss._suggestionTransactions, current);
  if (!proposals.length) return applyTransactionPlan(root, current);
  const taken = new Set(current.map((h) => h.shortName.toLowerCase()));
  const rows = proposals.map((p) => {
    const parsed = parseHoldingName(p.name, p.isin);
    const shortName = uniqueShortName(parsed.shortName, p.isin, taken);
    taken.add(shortName.toLowerCase());
    return { ...p, ...parsed, shortName };
  });
  const picked = await autofillDialog(
    rows,
    current.map((h) => h.shortName),
  );
  if (!picked) return;
  for (const p of picked) {
    const holdings = controller.items();
    controller.previewAdd({
      isin: p.isin,
      name: p.name,
      shortName: p.shortName,
      color: nextColor(holdings.map((h) => h.color)),
      active: p.active,
      foldInto: '',
      order: holdings.length + 1,
      ...p.details,
    });
  }
}

export function attachHoldingListeners(root: HTMLElement): void {
  bindDraftActions(root.querySelector('#btn-save-holds'), () => {
    clearDraftMarks(ss._allHoldings ?? []);
    rerenderHoldingsTable(root, getHoldings().slice());
    setListDraftState('holds-msg', false);
  });
  const controller = createEditableListController<Holding>({
    getItems: () => ss._holdings ?? ss._allHoldings ?? [],
    apply: (updated) => rerenderHoldingsTable(root, updated),
    msgId: 'holds-msg',
  });
  void loadAppSecuritySuggestions()
    .then((txs) => {
      ss._suggestionTransactions = txs.transactions;
      applyTransactionPlan(root, controller.items());
      applyHoldingsFilter(root);
    })
    .catch(() => undefined);

  // Filter toggle - scoped repaint, does NOT rebuild sibling cards
  bindChipGroup(root.querySelector('#hold-filter-toggle'), 'hfilter', (value) => {
    ss._holdingsSettingsFilter = value || 'all';
    applyHoldingsFilter(root);
  });
  bindChipGroup(root.querySelector('#hold-type-toggle'), 'tfilter', (value) => {
    ss._holdingsTypeFilter = value || 'all';
    applyHoldingsFilter(root);
  });
  bindSearch('settings-hold-search', (value) => {
    ss._holdingsSettingsSearch = value;
    applyHoldingsFilter(root);
  });
  root.querySelector('#btn-add-hold')?.addEventListener('click', async () => {
    const order = controller.items().length + 1;
    const draft = await holdingDialog({
      suggestions: buildHoldingSecuritySuggestions(
        ss._suggestionTransactions,
        controller.items().map((h) => h.isin),
      ),
      order,
      color: nextColor(controller.items().map((h) => h.color)),
      existingIsins: controller.items().map((h) => h.isin),
    });
    if (!draft) return;
    controller.previewAdd(draft);
  });

  root.querySelector('#settings-holdings-tbl')?.addEventListener('click', async (e) => {
    const editBtn = (e.target as Element).closest('.js-edit-hold') as HTMLElement | null;
    if (!editBtn) return;
    const idx = parseInt(editBtn.dataset.idx ?? '');
    if (isNaN(idx)) return;
    const holds = controller.items();
    const existing = holds[idx];
    if (!existing) return;
    const draft = await holdingDialog({
      existing,
      suggestions: buildHoldingSecuritySuggestions(
        ss._suggestionTransactions,
        holds.filter((h) => h.isin !== existing.isin).map((h) => h.isin),
      ),
      existingIsins: holds.filter((h) => h.isin !== existing.isin).map((h) => h.isin),
      onRemove: () => toggleHoldingRemoval(controller, idx),
    });
    if (!draft) return;
    controller.previewUpdate(idx, { ...draft, order: existing.order });
  });

  root.querySelector('#btn-autofill-holds')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    try {
      const txs = await withCardGuard(
        'holdings',
        btn,
        async () => (await loadAppSecuritySuggestions()).transactions,
        { busyText: t.settings.loading },
      );
      if (!txs) return;
      ss._suggestionTransactions = txs;
      await addFromTransactions(root, controller);
    } catch (err) {
      toastResult('holds-msg', t.settings.holdings.loadFailed(errorText(err)), 'error');
    }
  });

  root.querySelector('#btn-save-holds')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-holds') as HTMLButtonElement;
    const all = ss._holdings ?? [];
    const holds = keptItems(all);
    const blocked = blockInvalidRows({
      msgId: 'holds-msg',
      noun: 'holding',
      items: holds,
      check: (list) => validateHoldings(list)[0]?.message ?? null,
      rerender: () => rerenderHoldingsTable(root, all),
    });
    if (blocked) return;
    try {
      const saved = await withCardGuard(
        'holdings',
        btn,
        () => setHoldings(holds).then(() => true),
        { busyText: t.settings.saving },
      );
      if (!saved) return;
      clearDraftMarks(all);
      rerenderHoldingsTable(root, holds);
      setListDraftState('holds-msg', false);
      toastResult('holds-msg', t.settings.holdings.saved, 'success');
    } catch (err) {
      toastResult('holds-msg', t.settings.holdings.saveFailed(errorText(err)), 'error');
    }
  });

  root.querySelector('#settings-holdings-tbl')?.addEventListener('click', (e) => {
    const delBtn = (e.target as Element).closest('.js-del-hold') as HTMLButtonElement | null;
    if (!delBtn) return;
    const idx = parseInt(delBtn.dataset.idx ?? '');
    if (!isNaN(idx)) toggleHoldingRemoval(controller, idx);
  });
}

export function rerenderHoldingsTable(root: HTMLElement, holdings: Holding[]): void {
  // Update cache and reset filter to show all when modifying
  ss._holdings = holdings.slice();
  ss._allHoldings = holdings.slice();
  ss._holdingsSettingsFilter = 'all';
  ss._holdingsTypeFilter = 'all';
  ss._holdingsSettingsSearch = '';
  setSearch('settings-hold-search', '');
  const summary = root.querySelector('#settings-heading-holdings .settings-card-summary');
  if (summary)
    summary.textContent = t.settings.holdings.summary(
      holdings.length,
      holdings.filter((h) => h.active).length,
    );
  root.querySelector('.js-no-holdings')?.toggleAttribute('hidden', holdings.length > 0);
  const tbl = root.querySelector('#settings-holdings-tbl');
  if (!tbl) return;
  applyTransactionPlan(root, holdings);
  tbl.innerHTML = settingsHoldingRows(holdings);
  const toggle = root.querySelector('#hold-filter-toggle');
  if (toggle) toggle.innerHTML = settingsHoldingChips(holdings);
  const types = root.querySelector<HTMLElement>('#hold-type-toggle');
  if (types) {
    types.innerHTML = settingsHoldingTypeChips(holdings);
    types.hidden = typeFilterHidden(holdings);
  }
}
