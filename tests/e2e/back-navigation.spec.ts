import { expect, test } from '@playwright/test';
import { gotoApp, openTab, openTransactionDialog, preparePage } from './helpers';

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
