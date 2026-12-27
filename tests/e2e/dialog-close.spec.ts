import { expect, test } from '@playwright/test';
import {
  CSV_FIXTURE,
  ensureCardExpanded,
  gotoApp,
  importCsvFixture,
  openTab,
  preparePage,
} from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
});

test('the CSV import closes from its buttons on a phone', async ({ page }) => {
  await openTab(page, 'tab-log');
  const dialog = page.locator('.csv-import-overlay');

  await page.click('#btn-toggle-import');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.click('#btn-toggle-import');
  await page.setInputFiles('#csv-file-input', CSV_FIXTURE);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('#btn-confirm-import')).toBeHidden();
});

test('adding holdings from transactions can be cancelled on a phone', async ({ page }) => {
  await importCsvFixture(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-holdings');

  await page.click('#btn-autofill-holds');
  const dialog = page.locator('.af-overlay');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
