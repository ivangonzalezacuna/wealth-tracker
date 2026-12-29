import { expect, test } from '@playwright/test';
import {
  addAccount,
  addSnapshot,
  gotoApp,
  monthOffsetValue,
  openTab,
  openTransactionDialog,
  preparePage,
} from './helpers';

test('Back returns to the previous tab, after closing an open dialog', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-portfolio');
  await openTab(page, 'tab-log');
  await openTransactionDialog(page);
  const dialog = page.locator('.tx-dialog-overlay');
  await expect(dialog).toBeVisible();

  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#log')).toHaveClass(/active/);

  await page.goBack();
  await expect(page.locator('#portfolio')).toHaveClass(/active/);
  await page.goForward();
  await expect(page.locator('#log')).toHaveClass(/active/);
});

test('choosing another month in the offered edit opens that month instead', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await addAccount(page, { label: 'Giro' });
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Giro: '1000' } });
  await openTab(page, 'tab-log');
  await page.click('#btn-add-snap');
  const title = page.locator('#snap-dialog-title');
  const month = page.locator('#snapd-date');
  await expect(title).toContainText('Edit');
  await month.fill(monthOffsetValue(-3));
  await expect(title).toHaveText('Add snapshot');
  await expect(month).toHaveValue(monthOffsetValue(-3));
  await month.fill(monthOffsetValue(-1));
  await expect(title).toContainText('Edit');
  await page.fill('[data-account-key]', '1100');
  await month.fill(monthOffsetValue(-3));
  await expect(month).toHaveValue(monthOffsetValue(-1));
  await expect(page.locator('#snapd-date-err')).toContainText('Save or close');
});

test('add opens last month, and a missing month is filled from the month before it', async ({
  page,
}) => {
  await preparePage(page);
  await gotoApp(page);
  await addAccount(page, { label: 'Giro' });
  await addSnapshot(page, { month: monthOffsetValue(-6), accountValues: { Giro: '100' } });
  await addSnapshot(page, { month: monthOffsetValue(-3), accountValues: { Giro: '300' } });
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Giro: '900' } });
  await openTab(page, 'tab-log');
  await page.click('#btn-add-snap');
  await expect(page.locator('#snapd-date')).toHaveValue(monthOffsetValue(-1));
  await page.locator('#snapd-date').fill(monthOffsetValue(-2));
  await expect(page.locator('[data-account-key]')).toHaveValue('300');
  await expect(page.locator('#snap-dialog-title')).toHaveText('Add snapshot');
  await page.locator('#snapd-date').fill(monthOffsetValue(-7));
  await expect(page.locator('[data-account-key]')).toHaveValue('');
});
