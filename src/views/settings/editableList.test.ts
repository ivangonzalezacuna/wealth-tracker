// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createEditableListController } from './editableList';

const listOver = (stored: () => object[]) =>
  createEditableListController<object>({
    getItems: () => [],
    apply: () => {},
    msgId: 'holdings-msg',
    stored,
  });

describe('assertUnchanged', () => {
  it('ignores the order rows are listed in', () => {
    let rows = [{ isin: 'A' }, { isin: 'B' }];
    const controller = listOver(() => rows);
    controller.begin();

    rows = [{ isin: 'B' }, { isin: 'A' }];
    expect(() => controller.assertUnchanged()).not.toThrow();

    rows = [{ isin: 'B' }];
    expect(() => controller.assertUnchanged()).toThrow();
  });
});
