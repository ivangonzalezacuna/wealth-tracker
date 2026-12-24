/**
 * Shared filter controls: chip groups with counts and an
 * "x of y · Clear filters" status line. Views keep their own filter state and semantics.
 */
import { t } from '../i18n';
import { esc } from '../utils';
import { attachScrollHint } from './scrollHint';

interface FilterChip {
  value: string;
  label: string;
  count?: number;
}

interface ChipGroupOptions {
  id?: string;
  ariaLabel: string;
  /** Data attribute (without `data-`) that carries the chip value, e.g. `filter`. */
  attr: string;
  chips: FilterChip[];
  value: string;
}

const fmtCount = (n: number) => n.toLocaleString('de-DE');

export function chipGroupHtml(o: ChipGroupOptions): string {
  return `<div class="range-toggle segmented filter-chips"${o.id ? ` id="${esc(o.id)}"` : ''} role="group" aria-label="${esc(o.ariaLabel)}">${chipButtonsHtml(o)}</div>`;
}

/** Just the chip buttons, for a static group container in the template. */
export function chipButtonsHtml(o: Pick<ChipGroupOptions, 'attr' | 'chips' | 'value'>): string {
  return o.chips
    .map((c) => {
      const on = c.value === o.value;
      const count =
        c.count != null ? ` <span class="chip-count">${esc(fmtCount(c.count))}</span>` : '';
      return `<button type="button" class="btn btn-sm btn-ghost filter-chip${on ? ' active' : ''}" data-${o.attr}="${esc(c.value)}" aria-pressed="${on}">${esc(c.label)}${count}</button>`;
    })
    .join('');
}

const _boundChips = new WeakSet<HTMLElement>();

/** Binds chip clicks once on a container that survives re-renders; keeps scroll fades and keyboard focus. */
/** Keep the picked chip fully in view, clear of the edge fades. */
export function revealActiveChip(group: HTMLElement): void {
  const active = group.querySelector<HTMLElement>('.active, [aria-pressed="true"]');
  if (!active) return;
  const g = group.getBoundingClientRect();
  const a = active.getBoundingClientRect();
  const pad = Math.max(0, Math.min(32, (g.width - a.width) / 2));
  if (a.left < g.left + pad) group.scrollLeft -= g.left + pad - a.left;
  else if (a.right > g.right - pad) group.scrollLeft += a.right - (g.right - pad);
}

export function bindChipGroup(
  container: HTMLElement | null,
  attr: string,
  onPick: (value: string) => void,
): void {
  if (!container) return;
  const groupsOf = (): HTMLElement[] =>
    container.matches('.filter-chips')
      ? [container]
      : [...container.querySelectorAll<HTMLElement>('.filter-chips')];
  // A re-render builds new chips at scroll 0: put each group back where it was and show the pick.
  const scrollById = new Map<string, number>();
  const settle = (): void => {
    for (const group of groupsOf()) {
      attachScrollHint(group);
      const saved = group.id ? scrollById.get(group.id) : undefined;
      if (saved !== undefined) group.scrollLeft = saved;
      revealActiveChip(group);
    }
  };
  settle();
  if (_boundChips.has(container)) return;
  _boundChips.add(container);
  container.addEventListener(
    'scroll',
    (e) => {
      const group = e.target;
      if (group instanceof HTMLElement && group.id && group.classList.contains('filter-chips'))
        scrollById.set(group.id, group.scrollLeft);
    },
    true,
  );
  if (typeof MutationObserver !== 'undefined')
    new MutationObserver(settle).observe(container, { childList: true, subtree: true });
  // Native focus scrolling stops short of the edge fades; snap the end chips fully.
  container.addEventListener('focusin', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('.filter-chip');
    const group = btn?.closest<HTMLElement>('.filter-chips');
    if (!btn || !group) return;
    if (btn === group.firstElementChild) group.scrollLeft = 0;
    else if (btn === group.lastElementChild) group.scrollLeft = group.scrollWidth;
  });
  container.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>(`[data-${attr}]`);
    if (!btn || !container.contains(btn)) return;
    const value = btn.getAttribute(`data-${attr}`) ?? '';
    const hadFocus = document.activeElement === btn;
    const groupId = btn.closest<HTMLElement>('.filter-chips')?.id;
    onPick(value);
    if (!hadFocus) return;
    const root = (groupId && document.getElementById(groupId)) || container;
    if (!root.isConnected) return;
    [...root.querySelectorAll<HTMLElement>(`[data-${attr}]`)]
      .find((candidate) => candidate.getAttribute(`data-${attr}`) === value)
      ?.focus();
  });
}

interface FilterStatus {
  shown: number;
  total: number;
  /** Plural noun, e.g. "transactions". */
  noun: string;
  active: boolean;
  /** Short note, e.g. "from chart". */
  note?: string;
}

/** Fill a status element with "x of y noun · Clear filters", or hide it when no filter is on. */
export function renderFilterStatus(el: HTMLElement | null, s: FilterStatus): void {
  if (!el) return;
  el.hidden = !s.active;
  if (!s.active) {
    el.innerHTML = '';
    return;
  }
  const note = s.note ? `<span class="filter-status-note">${esc(s.note)}</span>` : '';
  const list = t.common.lists[s.noun] ?? s.noun;
  const status = t.common.filterStatus(fmtCount(s.shown), fmtCount(s.total), list);
  el.innerHTML = `${note}<span>${esc(status)}</span><button type="button" class="btn-link filter-clear-all" data-clear-filters>${t.common.clearFilters}</button>`;
}

const _boundStatus = new WeakSet<HTMLElement>();

export function bindFilterStatus(el: HTMLElement | null, onClear: () => void): void {
  if (!el || _boundStatus.has(el)) return;
  _boundStatus.add(el);
  el.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-clear-filters]')) onClear();
  });
}
