import { getHoldings, setHoldings } from '../../store/config';
import { nextColor } from '../../colors';
import { validateHoldings } from '../../model/holdings';
import { showMsg, esc, fmtPctNeg, holdingColor, plural } from '../../utils';
import type { Holding } from '../../types';
import { bindChipGroup, bindSearchClear, chipButtonsHtml, searchHtml } from '../../ui/filterBar';
import { holdingDialog } from '../../ui/holdingDialog';
import {
  buildHoldingSecuritySuggestions,
  loadAppSecuritySuggestions,
} from '../../app/securityData';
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
import { _newDrafts } from './editableList';
import type { EditableListController } from './editableList';
import {
  keptItems,
  clearDraftMarks,
  draftRowClass,
  draftBadge,
  rowActionsHtml,
  createEditableListController,
} from './editableList';
import { holdingFilterHidden, settingsItemFacts } from './accounts';
import { parseHoldingName, subtractMonths } from './helpers';

/** In-memory list of holdings kept in sync by add/edit/delete dialog operations. */

function filterSettingsHoldings(all: Holding[], omitStatus = false): Holding[] {
  const q = ss._holdingsSettingsSearch.trim().toLowerCase();
  return all.filter((h) => {
    if (!omitStatus && ss._holdingsSettingsFilter === 'active' && !h.active) return false;
    if (!omitStatus && ss._holdingsSettingsFilter === 'closed' && h.active) return false;
    if (!q) return true;
    return [h.shortName, h.name, h.isin].some((v) => (v || '').toLowerCase().includes(q));
  });
}

function settingsHoldingChips(all: Holding[]): string {
  const context = filterSettingsHoldings(all, true);
  const activeCount = context.filter((h) => h.active).length;
  return chipButtonsHtml({
    attr: 'hfilter',
    value: ss._holdingsSettingsFilter,
    chips: [
      { value: 'all', label: 'All', count: context.length },
      { value: 'active', label: 'Active', count: activeCount },
      { value: 'closed', label: 'Closed', count: context.length - activeCount },
    ],
  });
}

function settingsHoldingRows(all: Holding[]): string {
  const filtered = filterSettingsHoldings(all);
  if (!filtered.length && all.length)
    return `<p class="note settings-hold-empty">No holdings match the current filter.</p>`;
  // Keep the original index so delete/edit operations target the right holding.
  return filtered.map((h) => renderHoldingRow(h, all.indexOf(h))).join('');
}

export function renderHoldingsCard(holdings: Holding[]): string {
  // Cache the full list for merge-back when filter is active
  ss._holdings = holdings.slice();
  ss._allHoldings = holdings.slice();
  const activeCount = holdings.filter((h) => h.active).length;
  const rows = settingsHoldingRows(holdings);

  return `
    <div class="card card-collapsible" id="settings-card-holdings" data-card-key="holdings">
      ${settingsCardHeader('holdings', 'Holdings (ETFs)', `${plural(holdings.length, 'holding')} · ${activeCount} active for allocation`)}
      <div class="card-body">
        <p class="note u-mb-3">Set a target % on active holdings for drift and rebalancing. Closed positions can fold into a successor fund.</p>
        <div class="filter-bar filter-bar-stacked settings-hold-filter-bar"${holdingFilterHidden(holdings) ? ' hidden' : ''}>
          ${searchHtml({
            id: 'settings-hold-search',
            value: ss._holdingsSettingsSearch,
            placeholder: 'Search ISIN or name',
            ariaLabel: 'Search holdings by ISIN or name',
          })}
          <div class="range-toggle segmented filter-chips" id="hold-filter-toggle" role="group" aria-label="Show holdings">${settingsHoldingChips(holdings)}</div>
        </div>
        ${holdings.length ? '' : '<p class="note js-no-holdings">No holdings yet. Auto-fill creates them from your transactions.</p>'}
        <div id="settings-holdings-tbl" class="settings-items settings-list">
          ${rows}
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-add-hold">+ Add holding</button>
          <button class="btn ${holdings.length ? 'btn-outline' : 'btn-primary'} btn-sm" id="btn-autofill-holds">Auto-fill from transactions</button>
          <button class="btn btn-primary btn-sm" id="btn-save-holds" data-save-for="holds-msg" data-dirty="false" title="No changes to save" disabled>Save holdings</button>
          <span class="settings-draft-status" role="status"></span>
          <span id="holds-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

function renderHoldingRow(h: Holding, i: number): string {
  const statusBadge = h.active
    ? '<span class="badge b-active">Active</span>'
    : '<span class="badge b-closed">Closed</span>';
  const color = holdingColor(h.color, i);
  const name = esc(h.shortName) || esc(h.isin) || 'New holding';
  const sub = [h.isin ? esc(h.isin) : '', h.name && h.name !== h.shortName ? esc(h.name) : '']
    .filter(Boolean)
    .join(' · ');
  const facts = [
    h.targetPct != null && isFinite(h.targetPct) ? `${fmtPctNeg(h.targetPct, 2)} target` : '',
    h.ter != null && isFinite(h.ter) ? `TER ${fmtPctNeg(h.ter, 2)}` : '',
    h.acc === false ? 'Dist' : 'Acc',
  ].filter(Boolean);

  return `
    <div class="settings-item settings-hold-row${draftRowClass(h)}" data-idx="${i}">
      <div class="settings-item-header">
        <span class="leg-sq" style="background:${esc(color)};flex-shrink:0"></span>
        <span class="settings-item-copy">
          <span class="settings-item-title" title="${name}">${name}</span>
          ${sub ? `<span class="settings-item-meta" title="${sub}">${sub}</span>` : ''}
        </span>
        ${settingsItemFacts(facts, statusBadge + draftBadge(h))}
        ${rowActionsHtml(h, i, 'hold', 'holding', name)}
      </div>
    </div>`;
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
  const bar = root.querySelector<HTMLElement>('.settings-hold-filter-bar');
  if (bar) bar.hidden = holdingFilterHidden(all);
}

/** Mark a holding for removal (or undo the mark); Save holdings commits it. */
function toggleHoldingRemoval(controller: EditableListController<Holding>, idx: number): void {
  if (isCardBusy('holdings')) return;
  controller.toggleRemoval(idx);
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
    })
    .catch(() => undefined);

  // Filter toggle - scoped repaint, does NOT rebuild sibling cards
  bindChipGroup(root.querySelector('#hold-filter-toggle'), 'hfilter', (value) => {
    ss._holdingsSettingsFilter = value || 'all';
    applyHoldingsFilter(root);
  });
  root.querySelector<HTMLInputElement>('#settings-hold-search')?.addEventListener('input', (e) => {
    ss._holdingsSettingsSearch = (e.currentTarget as HTMLInputElement).value;
    applyHoldingsFilter(root);
  });
  bindSearchClear(root.querySelector<HTMLElement>('.settings-hold-filter-bar'));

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

  root.querySelector('#btn-autofill-holds')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-autofill-holds') as HTMLButtonElement;
    try {
      await withCardGuard(
        'holdings',
        btn,
        async () => {
          const txData = await loadAppSecuritySuggestions();
          const txs = txData.transactions;
          ss._suggestionTransactions = txs;
          const buys = txs.filter((t) => t.type === 'BUY' && t.isin);
          if (buys.length === 0) {
            showMsg('holds-msg', 'No BUY transactions found. Import a CSV first.', false);
            return;
          }
          // Determine cutoff: ISINs with buys in the last 3 months are "active"
          const latestDate = buys.reduce((max, t) => (t.date > max ? t.date : max), '');
          const cutoff = subtractMonths(latestDate, 3);
          // Extract unique ISIN->name mapping and track latest tx date per ISIN
          const isinMap: Record<string, string> = {};
          const isinLatest: Record<string, string> = {};
          for (const tx of buys) {
            const sym = tx.isin;
            if (!isinMap[sym]) {
              isinMap[sym] = tx.name || '';
            }
            if (!isinLatest[sym] || tx.date > isinLatest[sym]) {
              isinLatest[sym] = tx.date;
            }
          }
          // Merge with existing holdings (skip already-configured ISINs)
          const holds = controller.items().slice();
          const existing = new Set(holds.map((h) => h.isin));
          let added = 0;
          for (const [isin, name] of Object.entries(isinMap)) {
            if (existing.has(isin)) continue;
            const parsed = parseHoldingName(name, isin);
            const isActive = (isinLatest[isin] || '') >= cutoff;
            const newHolding: Holding = {
              isin,
              shortName: parsed.shortName,
              name,
              color: nextColor(holds.map((h) => h.color)),
              acc: parsed.acc,
              active: isActive,
              assetClass: parsed.assetClass,
              region: parsed.region,
              foldInto: '',
              order: holds.length + 1,
            };
            _newDrafts.add(newHolding);
            holds.push(newHolding);
            added++;
          }
          // Deduplicate shortNames: if two auto-generated names collide,
          // append a distinguishing suffix from the ISIN (last 4 chars)
          const shortNameCounts = new Map<string, number>();
          for (const h of holds) {
            shortNameCounts.set(h.shortName, (shortNameCounts.get(h.shortName) || 0) + 1);
          }
          for (const h of holds) {
            if ((shortNameCounts.get(h.shortName) || 0) > 1) {
              const suffix = h.isin.slice(-4);
              const maxBase = 10 - 1 - suffix.length; // 1 for the separator
              h.shortName = h.shortName.slice(0, maxBase) + '·' + suffix;
            }
          }
          rerenderHoldingsTable(root, holds);
          if (added > 0) setListDraftState('holds-msg', true);
          toastResult(
            'holds-msg',
            added > 0
              ? `Added ${plural(added, 'holding')} from transactions. Review and save.`
              : 'All transaction ISINs already configured.',
            'info',
          );
        },
        { busyText: 'Loading...' },
      );
    } catch (err) {
      toastResult('holds-msg', 'Could not load transactions: ' + errorText(err), 'error');
    }
  });

  root.querySelector('#btn-save-holds')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-save-holds') as HTMLButtonElement;
    const all = ss._holdings ?? [];
    const holds = keptItems(all);
    if (holds.some((h) => !h.isin || !h.shortName)) {
      showMsg('holds-msg', 'Each holding needs an ISIN and short name.', false);
      return;
    }
    const valErrors = validateHoldings(holds);
    if (valErrors.length > 0) {
      showMsg('holds-msg', valErrors[0].message, false);
      return;
    }
    try {
      const saved = await withCardGuard(
        'holdings',
        btn,
        () => setHoldings(holds).then(() => true),
        { busyText: 'Saving...' },
      );
      if (!saved) return;
      clearDraftMarks(all);
      rerenderHoldingsTable(root, holds);
      setListDraftState('holds-msg', false);
      toastResult('holds-msg', 'Holdings saved', 'success');
    } catch (err) {
      toastResult('holds-msg', 'Could not save holdings: ' + errorText(err), 'error');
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
  ss._holdingsSettingsSearch = '';
  const search = root.querySelector<HTMLInputElement>('#settings-hold-search');
  if (search) search.value = '';
  const summary = root.querySelector('#settings-heading-holdings .settings-card-summary');
  if (summary)
    summary.textContent = `${plural(holdings.length, 'holding')} · ${holdings.filter((h) => h.active).length} active for allocation`;
  root.querySelector('.js-no-holdings')?.toggleAttribute('hidden', holdings.length > 0);
  const tbl = root.querySelector('#settings-holdings-tbl');
  if (!tbl) return;
  const rows = holdings.map((h, i) => renderHoldingRow(h, i)).join('');
  tbl.innerHTML = rows;
  const toggle = root.querySelector('#hold-filter-toggle');
  if (toggle) toggle.innerHTML = settingsHoldingChips(holdings);
}
