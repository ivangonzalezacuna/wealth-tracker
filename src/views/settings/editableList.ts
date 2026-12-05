import { EDIT_ICON, DELETE_ICON, UNDO_ICON } from '../icons';
import { setListDraftState } from './shared';

export const _newDrafts = new WeakSet<object>();
const _editedDrafts = new WeakSet<object>();
const _removedDrafts = new WeakSet<object>();

export function isRemovedDraft(item: object): boolean {
  return _removedDrafts.has(item);
}

function hasDraftMark(item: object): boolean {
  return _newDrafts.has(item) || _editedDrafts.has(item) || _removedDrafts.has(item);
}

/** Items that a Save should persist (everything not marked for removal). */
export function keptItems<T extends object>(items: T[]): T[] {
  return items.filter((item) => !_removedDrafts.has(item));
}

export function clearDraftMarks(items: object[]): void {
  for (const item of items) {
    _newDrafts.delete(item);
    _editedDrafts.delete(item);
    _removedDrafts.delete(item);
  }
}

export function draftRowClass(item: object): string {
  if (_removedDrafts.has(item)) return ' settings-item-removed';
  if (_newDrafts.has(item)) return ' settings-item-new';
  if (_editedDrafts.has(item)) return ' settings-item-edited';
  return '';
}

export function draftBadge(item: object): string {
  if (_removedDrafts.has(item)) return '<span class="badge b-draft-removed">Removed</span>';
  if (_newDrafts.has(item)) return '<span class="badge b-draft-new">New</span>';
  if (_editedDrafts.has(item)) return '<span class="badge b-draft-edited">Edited</span>';
  return '';
}

/** Edit + Remove buttons, or a single Undo button once the row is marked for removal. */
export function rowActionsHtml(
  item: object,
  i: number,
  kind: string,
  noun: string,
  name: string,
): string {
  if (_removedDrafts.has(item)) {
    return `<div class="settings-row-actions">
      <button class="btn btn-sm btn-outline btn-icon js-del-${kind}" data-idx="${i}" aria-label="Undo remove ${noun} ${name}" title="Undo remove">${UNDO_ICON}</button>
    </div>`;
  }
  return `<div class="settings-row-actions">
      <button class="btn btn-sm btn-outline btn-icon js-edit-${kind}" data-idx="${i}" aria-label="Edit ${noun} ${name}" title="Edit ${noun}">${EDIT_ICON}</button>
      <button class="btn btn-sm btn-danger btn-icon js-del-${kind}" data-idx="${i}" aria-label="Delete ${noun} ${name}" title="Delete ${noun}">${DELETE_ICON}</button>
    </div>`;
}

export interface EditableListController<T> {
  items(): T[];
  previewAdd(next: T): T[];
  previewUpdate(index: number, next: T): T[];
  toggleRemoval(index: number): T[];
}

export function createEditableListController<T extends object>(opts: {
  getItems: () => T[];
  apply: (items: T[]) => void;
  msgId: string;
}): EditableListController<T> {
  const commit = (updated: T[]) => {
    opts.apply(updated);
    setListDraftState(opts.msgId, updated.some(hasDraftMark));
    return updated;
  };
  return {
    items: () => opts.getItems(),
    previewAdd(next) {
      _newDrafts.add(next);
      return commit([...opts.getItems(), next]);
    },
    previewUpdate(index, next) {
      const prev = opts.getItems()[index];
      if (prev && _newDrafts.has(prev)) _newDrafts.add(next);
      else _editedDrafts.add(next);
      return commit(opts.getItems().map((item, itemIndex) => (itemIndex === index ? next : item)));
    },
    toggleRemoval(index) {
      const items = opts.getItems();
      const item = items[index];
      if (!item) return items;
      // An unsaved new item has nothing to restore, so it is simply dropped.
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
