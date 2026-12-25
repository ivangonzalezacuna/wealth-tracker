import { infoTip } from '../ui/infoTip';

type SortDir = 'asc' | 'desc' | null;

export interface SortState {
  key: string | null;
  dir: SortDir;
}

export function advanceSort(current: SortState, clickedKey: string): SortState {
  if (current.key !== clickedKey) return { key: clickedKey, dir: 'desc' };
  if (current.dir === 'desc') return { key: clickedKey, dir: 'asc' };
  return { key: null, dir: null };
}

export function applySort<T>(
  items: T[],
  state: SortState,
  getters: Record<string, (item: T) => string | number>,
): T[] {
  if (!state.key || !state.dir || !getters[state.key]) return items.slice();
  const getter = getters[state.key];
  const numDir = state.dir === 'asc' ? 1 : -1;
  const strDir = -numDir;
  return items.slice().sort((a, b) => {
    const av = getter(a);
    const bv = getter(b);
    if (typeof av === 'string' && typeof bv === 'string') return av.localeCompare(bv) * strDir;
    return ((av as number) - (bv as number)) * numDir;
  });
}

export function sortableHeader(
  label: string,
  key: string,
  state: SortState,
  align: 'left' | 'right' = 'left',
  tip?: string,
): string {
  const active = state.key === key;
  const dirGlyph = active ? (state.dir === 'asc' ? '\u25b2' : '\u25bc') : '\u25bc';
  const ariaSort = active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  const styleAttr = align === 'right' ? ' data-align="right"' : '';
  const arrowSpan = `<span class="sort-arrow${active ? '' : ' is-inactive'}">${dirGlyph}</span>`;
  const labelHtml = tip ? `<span class="th-label">${label}${infoTip(tip)}</span>` : label;
  const content = align === 'right' ? `${arrowSpan}${labelHtml}` : `${labelHtml}${arrowSpan}`;
  return `<div role="columnheader" class="sortable-th${active ? ' sort-active' : ''}" data-sort-key="${key}" aria-sort="${ariaSort}"${styleAttr}>${content}</div>`;
}

export function bindSortableHeader(
  headerRowEl: HTMLElement,
  state: SortState,
  onSort: (newState: SortState) => void,
): void {
  headerRowEl.querySelectorAll('[data-sort-key]').forEach((cell) => {
    cell.addEventListener('click', () => {
      const key = (cell as HTMLElement).dataset.sortKey;
      if (!key) return;
      onSort(advanceSort(state, key));
    });
  });
}
