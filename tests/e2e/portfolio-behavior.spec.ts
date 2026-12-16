import { expect, test } from '@playwright/test';
import { ensureCardExpanded, gotoApp, openTab, preparePage } from './helpers';
import { expectToast } from './helpers';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('drift alert threshold saves and persists', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-portfolio-behavior');

  await page.fill('#alert-drift-threshold', '3.5');
  await page.click('#btn-save-alerts');
  await expectToast(page, 'alerts-msg', 'Alerts saved');

  // Reload and verify persistence
  await page.reload();
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-portfolio-behavior');
  await expect(page.locator('#alert-drift-threshold')).toHaveValue('3,5');
});
