import { sortableHeader } from './tableSort';
import type { SortState } from './tableSort';

export interface ColumnDef<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number;
  tip?: string;
  mobileHidden?: boolean;
  detail?: boolean;
  detailOnly?: boolean;
  cellClass?: (row: T) => string;
  cellAttrs?: (row: T) => string;
  cell?: (row: T) => string;
  detailValueClass?: (row: T) => string;
  raw?: boolean;
}

export function renderTableHeader<T>(columns: ColumnDef<T>[], state: SortState): string {
  return columns
    .filter((col) => !col.detailOnly)
    .map((col) => {
      const mobileAttr = col.mobileHidden ? ' data-mobile-hidden="1"' : '';
      if (col.sortValue) {
        const html = sortableHeader(col.label, col.key, state, col.align, col.tip);
        return mobileAttr ? html.replace('<div ', `<div${mobileAttr} `) : html;
      }
      const alignStyle = col.align === 'right' ? ' data-align="right"' : '';
      return `<div role="columnheader"${alignStyle}${mobileAttr}>${col.label}</div>`;
    })
    .join('');
}

export function renderTableRow<T>(columns: ColumnDef<T>[], row: T): string {
  return columns
    .filter((col) => !col.detailOnly)
    .map((col) => {
      if (col.raw) return col.cell ? col.cell(row) : '';
      const alignStyle = col.align === 'right' ? ' data-align="right"' : '';
      const mobileAttr = col.mobileHidden ? ' data-mobile-hidden="1"' : '';
      const cls = col.cellClass ? ` class="${col.cellClass(row)}"` : '';
      const attrs = col.cellAttrs ? ` ${col.cellAttrs(row)}` : '';
      const content = col.cell ? col.cell(row) : '';
      return `<div role="cell"${cls}${alignStyle}${mobileAttr}${attrs}>${content}</div>`;
    })
    .join('');
}

export function getSortGetters<T>(
  columns: ColumnDef<T>[],
): Record<string, (row: T) => string | number> {
  const getters: Record<string, (row: T) => string | number> = {};
  for (const col of columns) {
    if (col.sortValue) getters[col.key] = col.sortValue;
  }
  return getters;
}
