import { expect, test } from '@playwright/test';
import {
  addAccount,
  addSnapshot,
  gotoApp,
  monthOffsetValue,
  openTab,
  preparePage,
  snapshotRow,
} from './helpers';

test('missing months are named on Net worth and flagged on the row after them', async ({
  page,
}) => {
  await preparePage(page);
  await gotoApp(page);
  await addAccount(page, { label: 'Giro' });
  await addSnapshot(page, { month: monthOffsetValue(-5), accountValues: { Giro: '100' } });
  await addSnapshot(page, { month: monthOffsetValue(-4), accountValues: { Giro: '200' } });
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-gap-warn')).toBeHidden();
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Giro: '400' } });
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-gap-warn')).toContainText('2 months have no snapshot');
  await expect(page.locator('#nw-gap-warn')).toContainText('Add them in Log data');
  await openTab(page, 'tab-log');
  await page.locator('#log-tab-snapshots').click();
  await expect(snapshotRow(page, monthOffsetValue(-1)).locator('.snap-gap').first()).toHaveText(
    '2 months missing before',
  );
  await expect(snapshotRow(page, monthOffsetValue(-4)).locator('.snap-gap')).toHaveCount(0);
});
