import type { SortState } from './tableSort';

interface TableState {
  page: number;
  sort: SortState;
  filters: Record<string, string>;
}

interface CreateTableStateOptions {
  page?: number;
  sort?: SortState;
  filters?: Record<string, string>;
}

interface SetTableFilterOptions {
  resetSort?: boolean;
  rerender?: () => void;
}

export function createTableState(options: CreateTableStateOptions = {}): TableState {
  return {
    page: Math.max(1, options.page ?? 1),
    sort: options.sort ?? { key: null, dir: null },
    filters: { ...(options.filters || {}) },
  };
}

export function setTablePage(state: TableState, page: number): void {
  state.page = Math.max(1, page);
}

export function setTableSort(state: TableState, sort: SortState): void {
  state.sort = sort;
  state.page = 1;
}

function resetTableSort(state: TableState): void {
  state.sort = { key: null, dir: null };
}

export function getTableFilter(state: TableState, key: string): string {
  return state.filters[key] || '';
}

export function setTableFilter(
  state: TableState,
  key: string,
  value: string,
  options: SetTableFilterOptions = {},
): void {
  state.filters[key] = value;
  state.page = 1;
  if (options.resetSort) resetTableSort(state);
  options.rerender?.();
}
