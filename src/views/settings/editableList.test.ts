// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createEditableListController } from './editableList';

const listOver = (
  stored: () => object[],
  items: () => object[] = () => [],
  apply: (next: object[]) => void = () => {},
) =>
  createEditableListController<object>({
    getItems: items,
    apply,
    msgId: 'holdings-msg',
    stored,
  });

describe('openedIfChanged', () => {
  it('ignores the order rows are listed in', () => {
    let rows = [{ isin: 'A' }, { isin: 'B' }];
    const controller = listOver(() => rows);
    controller.begin();

    rows = [{ isin: 'B' }, { isin: 'A' }];
    expect(controller.openedIfChanged()).toBeUndefined();

    rows = [{ isin: 'B' }];
    expect(controller.openedIfChanged()).toEqual([{ isin: 'A' }, { isin: 'B' }]);
  });
});

describe('emptying a draft', () => {
  it('shows the stored rows again', () => {
    let rows: object[] = [{ label: 'A' }, { label: 'B' }];
    let shown = rows.slice();
    const controller = listOver(
      () => rows,
      () => shown,
      (next) => (shown = next),
    );
    controller.toggleRemoval(0);
    rows = [rows[0]];

    controller.toggleRemoval(0);

    expect(shown).toEqual([{ label: 'A' }]);
  });
});
