import { expect, test } from '@playwright/test';
import { gotoApp, openTab, preparePage } from './helpers';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('net worth shows empty state when no snapshots exist', async ({ page }) => {
  await gotoApp(page);
  // Net worth tab is default, should show empty state
  await expect(page.locator('#nw-empty')).toBeVisible();
  await expect(page.locator('#nw-empty')).toContainText('Log your first month');
  await expect(page.locator('#nw-content')).not.toBeVisible();
});

test('portfolio shows empty state when no transactions exist', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-portfolio');
  await expect(page.locator('#port-empty')).toBeVisible();
  await expect(page.locator('#port-empty')).toContainText('No transaction data imported');
  await expect(page.locator('#port-content')).not.toBeVisible();
});

test('contributions sub-view shows empty state when no transactions exist', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-portfolio');
  await page.click('#tab-contributions');
  await expect(page.locator('#dca-empty')).toBeVisible();
  await expect(page.locator('#dca-empty')).toContainText('No transaction data imported');
});

test('dividends sub-view shows empty state when no transactions exist', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-portfolio');
  await page.click('#tab-dividends');
  await expect(page.locator('#div-empty')).toBeVisible();
  await expect(page.locator('#div-empty')).toContainText('No transaction data imported');
});

test('log tab shows empty ledger message when no transactions', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-log');
  await expect(page.locator('#tx-ledger-list')).toContainText('No transactions yet');
});

test('Add first snapshot adds an account first, then opens the snapshot', async ({ page }) => {
  await gotoApp(page);
  await page.getByRole('button', { name: 'Add first snapshot' }).first().click();
  const account = page.locator('.acct-dialog-overlay');
  await expect(account).toContainText('Step 1 of 2');
  await page.fill('#acctd-label', 'Giro');
  await page.click('.js-acctd-submit');
  await expect(page.locator('.snap-dialog-overlay')).toContainText('Giro');
});
