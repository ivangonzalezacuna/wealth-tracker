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

test('an overdrawn account stays listed in the snapshot row and on net worth', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await addAccount(page, { label: 'Giro' });
  await addAccount(page, { label: 'Savings' });
  await addSnapshot(page, {
    month: monthOffsetValue(-1),
    accountValues: { Giro: '-250', Savings: '1000' },
  });
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-detail .nw-acct-row')).toHaveCount(2);
  await expect(page.locator('#nw-detail .b-overdrawn')).toHaveCount(1);
  await expect(page.locator('#nw-detail .nw-acct-row .row-val').first()).toContainText('100%');
  await expect(page.locator('#nw-detail .row-val.neg')).toContainText('-250');
  await openTab(page, 'tab-log');
  await snapshotRow(page, monthOffsetValue(-1)).click();
  await expect(page.locator('.snap-detail-account')).toHaveCount(2);
  await expect(page.locator('.snap-detail-account .b-overdrawn')).toHaveCount(1);
});
