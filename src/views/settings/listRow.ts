/**
 * One row layout for every settings list: a fixed-height line on a phone (name and subtitle left,
 * the main figure and a status right) and a table row with a header on wider screens.
 */
import { esc } from '../../utils';
import {
  draftBadge,
  draftRowClass,
  rowActionsHtml,
  rowErrorHtml,
  type RowNoun,
} from './editableList';

export interface ListRow {
  /** Colour square before the name. */
  color?: string;
  /** Plain text; escaped here. */
  name: string;
  /** Muted line under the name on a phone; `cols[0]` carries it on wider screens. */
  sub?: string;
  /** The three middle table columns. */
  cols: [string, string, string];
  /** Right-aligned main figure. */
  primary?: string;
  /** Second line of the right column (a status). Amber when `warn`. */
  note?: string;
  warn?: boolean;
  /** What the phone shows in place of the note (a status the subtitle already carries: pass ''). */
  mobileNote?: string;
  /** Shown on a phone when there is no note. */
  fallback?: string;
  negative?: boolean;
  /** A closed item: dimmed so it reads apart from the open ones. */
  closed?: boolean;
  editOnly?: boolean;
  /** Nothing to change: the row has no buttons. */
  readOnly?: boolean;
}

/** Open items first, closed ones after, each group in its original order. */
export function closedLast<T>(items: T[], isClosed: (item: T) => boolean): T[] {
  return [...items.filter((item) => !isClosed(item)), ...items.filter(isClosed)];
}

export function listRowHtml(
  row: ListRow,
  item: object,
  i: number,
  kind: string,
  noun: RowNoun,
  rowClass: string,
): string {
  const name = esc(row.name);
  const sub = row.sub ? esc(row.sub) : '';
  const noteHtml = (cls: string, text: string): string =>
    text ? `<span class="row-note ${cls}${row.warn ? ' row-warn' : ''}">${esc(text)}</span>` : '';
  const mobileLine = row.mobileNote ?? row.note ?? row.fallback ?? '';
  const [c2, c3, c4] = row.cols;
  return `
    <div class="settings-item ${rowClass}${row.closed ? ' row-closed' : ''}${draftRowClass(item)}" data-idx="${i}">
      <div class="settings-item-header">
        <span class="settings-item-copy">
          ${row.color ? `<span class="leg-sq" style="background:${esc(row.color)}"></span>` : ''}
          <span class="row-text">
            <span class="row-line"><span class="settings-item-title" title="${name}">${name}</span>${draftBadge(item)}</span>
            ${sub ? `<span class="settings-item-meta row-sub" title="${esc(sub)}">${sub}</span>` : ''}
            ${rowErrorHtml(item)}
          </span>
        </span>
        <span class="row-col row-c2" title="${esc(c2)}">${esc(c2)}</span>
        <span class="row-col row-c3" title="${esc(c3)}">${esc(c3)}</span>
        <span class="row-col row-c4"><span>${esc(c4)}</span>${row.note ? noteHtml('row-d', row.note) : ''}</span>
        <span class="settings-item-facts row-end">
          ${row.primary ? `<span class="settings-item-fact${row.negative ? ' neg' : ''}">${esc(row.primary)}</span>` : ''}
          ${noteHtml('row-m', mobileLine)}
        </span>
        ${row.readOnly ? '' : rowActionsHtml(item, i, kind, noun, name, row.editOnly)}
      </div>
    </div>`;
}

/** Column titles shown above the rows on wider screens: name, three middle columns, main figure. */
export function listHeaderHtml(labels: [string, string, string, string, string]): string {
  return `<div class="settings-list-head" aria-hidden="true">${labels
    .map((label) => `<span>${esc(label)}</span>`)
    .join('')}<span></span></div>`;
}
