import { EDIT_ICON, DELETE_ICON, UNDO_ICON } from '../icons';
import { esc } from '../../utils';
import { t } from '../../i18n';
import { setListDraftError, setListDraftState, toastResult } from './shared';

export type RowNoun = keyof typeof t.settings.rows;

const _newDrafts = new WeakSet<object>();
const _editedDrafts = new WeakSet<object>();
const _removedDrafts = new WeakSet<object>();
const _rowErrors = new WeakMap<object, string>();

export function isRemovedDraft(item: object): boolean {
  return _removedDrafts.has(item);
}

function hasDraftMark(item: object): boolean {
  return _newDrafts.has(item) || _editedDrafts.has(item) || _removedDrafts.has(item);
}

export function keptItems<T extends object>(items: T[]): T[] {
  return items.filter((item) => !_removedDrafts.has(item));
}

export function clearDraftMarks(items: object[]): void {
  for (const item of items) {
    _newDrafts.delete(item);
    _editedDrafts.delete(item);
    _removedDrafts.delete(item);
    _rowErrors.delete(item);
  }
}

export function setRowError(item: object, error: string): void {
  _rowErrors.set(item, error);
}

export function rowErrorHtml(item: object): string {
  const error = _rowErrors.get(item);
  return error
    ? `<span class="settings-item-meta settings-item-error" role="alert">${esc(error)}</span>`
    : '';
}

export function blockInvalidRows<T extends object>(opts: {
  msgId: string;
  noun: RowNoun;
  items: T[];
  check: (items: T[]) => string | null;
  rerender: () => void;
}): boolean {
  const valid: T[] = [];
  for (const item of opts.items) {
    const error = opts.check([...valid, item]);
    if (error) _rowErrors.set(item, error);
    else {
      _rowErrors.delete(item);
      valid.push(item);
    }
  }
  const invalid = opts.items.length - valid.length;
  if (!invalid) return false;
  opts.rerender();
  setListDraftError(opts.msgId, t.settings.rows[opts.noun].fix(invalid));
  return true;
}

export function draftRowClass(item: object): string {
  if (_removedDrafts.has(item)) return ' settings-item-removed';
  if (_newDrafts.has(item)) return ' settings-item-new';
  if (_editedDrafts.has(item)) return ' settings-item-edited';
  return '';
}

export function draftBadge(item: object): string {
  if (_removedDrafts.has(item))
    return `<span class="badge b-draft-removed">${t.settings.badge.removed}</span>`;
  if (_newDrafts.has(item))
    return `<span class="badge b-draft-new">${t.settings.badge.added}</span>`;
  if (_editedDrafts.has(item))
    return `<span class="badge b-draft-edited">${t.settings.badge.edited}</span>`;
  return '';
}

export function rowActionsHtml(
  item: object,
  i: number,
  kind: string,
  noun: RowNoun,
  name: string,
  editOnly = false,
): string {
  const text = t.settings.rows[noun];
  if (_removedDrafts.has(item)) {
    return `<div class="settings-row-actions">
      <button class="btn btn-sm btn-outline btn-icon btn-undo js-del-${kind}" data-idx="${i}" aria-label="${text.undoNamed(name)}" title="${t.settings.undoRemove}">${UNDO_ICON}<span class="btn-undo-text">${t.settings.undoShort}</span></button>
    </div>`;
  }
  return `<div class="settings-row-actions">
      <button class="btn btn-sm btn-outline btn-icon js-edit-${kind}" data-idx="${i}" aria-label="${text.editNamed(name)}" title="${text.edit}">${EDIT_ICON}</button>
      ${editOnly ? '' : `<button class="btn btn-sm btn-danger btn-icon js-del-${kind}" data-idx="${i}" aria-label="${text.removeNamed(name)}" title="${text.remove}">${DELETE_ICON}</button>`}
    </div>`;
}

// Module level, so a draft keeps its baseline across re-renders.
const _opened = new Map<string, unknown[]>();

const stableJson = (value: unknown) =>
  JSON.stringify(value, (key, v: unknown) =>
    // The database drops a zero target, memory keeps it.
    key === 'targetPct' && v === 0
      ? undefined
      : v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
        : v,
  );

/** Rows compare unordered: memory and database can list the same rows differently. */
const fingerprint = (value: unknown) =>
  Array.isArray(value) ? JSON.stringify(value.map(stableJson).sort()) : stableJson(value);

export interface EditableListController<T> {
  items(): T[];
  /** Call before opening anything that edits existing rows. */
  begin(): void;
  /** The stored rows as they were when the draft started, if they have changed since. */
  openedIfChanged(): T[] | undefined;
  /** False, with a message, if the row has moved or changed. */
  stillAt(index: number, item: T): boolean;
  previewAdd(next: T): T[];
  /** `from` is the row the edit started on, which newer data may have moved. */
  previewUpdate(index: number, next: T, from?: T): T[];
  toggleRemoval(index: number): T[];
}

const identity = (item: object): unknown => {
  const { id, isin, label } = item as { id?: string; isin?: string; label?: string };
  return id || isin || label;
};

export function createEditableListController<T extends object>(opts: {
  getItems: () => T[];
  apply: (items: T[]) => void;
  msgId: string;
  stored?: () => T[];
}): EditableListController<T> {
  const begin = () => {
    if (opts.stored && !opts.getItems().some(hasDraftMark))
      _opened.set(opts.msgId, structuredClone(opts.stored()));
  };
  const commit = (updated: T[]) => {
    for (const item of opts.getItems()) _rowErrors.delete(item);
    const dirty = updated.some(hasDraftMark);
    // An emptied draft may still list rows from before a sync it held back.
    const next = dirty || !opts.stored ? updated : opts.stored().slice();
    opts.apply(next);
    setListDraftState(opts.msgId, dirty);
    return next;
  };
  return {
    items: () => opts.getItems(),
    begin,
    stillAt: (index, item) => {
      if (fingerprint(opts.getItems()[index]) === fingerprint(item)) return true;
      toastResult(opts.msgId, t.settings.changedElsewhere, 'error');
      return false;
    },
    openedIfChanged: () => {
      const opened = _opened.get(opts.msgId) as T[] | undefined;
      return opened && fingerprint(opened) !== fingerprint(opts.stored?.()) ? opened : undefined;
    },
    previewAdd(next) {
      begin();
      _newDrafts.add(next);
      return commit([...opts.getItems(), next]);
    },
    previewUpdate(index, next, from) {
      const items = opts.getItems();
      const at =
        !from || items[index] === from
          ? index
          : items.findIndex((item) => identity(item) === identity(from));
      const prev = items[at];
      if (prev && !_newDrafts.has(prev)) _editedDrafts.add(next);
      else _newDrafts.add(next);
      return commit(
        prev ? items.map((item, itemIndex) => (itemIndex === at ? next : item)) : [...items, next],
      );
    },
    toggleRemoval(index) {
      const items = opts.getItems();
      const item = items[index];
      if (!item) return items;
      begin();
      if (_newDrafts.has(item) && !_removedDrafts.has(item)) {
        clearDraftMarks([item]);
        return commit(items.filter((_, itemIndex) => itemIndex !== index));
      }
      if (_removedDrafts.has(item)) _removedDrafts.delete(item);
      else _removedDrafts.add(item);
      return commit(items.slice());
    },
  };
}
