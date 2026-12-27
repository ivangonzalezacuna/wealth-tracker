import { expect, test } from '@playwright/test';
import {
  gotoApp,
  openTab,
  preparePage,
  txRow,
  formatUiDay,
  dayOffsetValue,
  addManualTransaction,
  ensureCardExpanded,
  openCsvImportPreview,
  waitForSyncIdle,
  CSV_FIXTURE,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('validation, cancellation, duplicate re-import, and sync-related recovery flows behave safely', async ({
  page,
  context,
}) => {
  await gotoApp(page);

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-holdings');
  await page.click('#btn-add-hold');
  await page.click('.js-holdd-submit');
  await expect(page.locator('#holdd-isin-err')).toContainText('ISIN is required');
  await expect(page.locator('#holdd-short-name-err')).toContainText('Short name is required');
  await page.click('.js-holdd-cancel');
  await expect(page.locator('.hold-dialog-overlay')).toHaveCount(0);

  await openTab(page, 'tab-log');
  await openCsvImportPreview(page);
  await page.click('#btn-cancel-import');
  await expect(
    page.locator('.toast').filter({ hasText: 'Import cancelled' }).first(),
  ).toBeVisible();

  await page.setInputFiles('#csv-file-input', []);
  await openCsvImportPreview(page);
  await page.click('#btn-confirm-import');
  await expect(
    page.locator('.toast').filter({ hasText: '1 transaction imported.' }).first(),
  ).toBeVisible();
  const txRowsAfterFirstImport = await page.locator('#tx-ledger-list .tx-row').count();
  expect(txRowsAfterFirstImport).toBeGreaterThan(0);

  await page.setInputFiles('#csv-file-input', []);
  await waitForSyncIdle(page);
  await page.setInputFiles('#csv-file-input', CSV_FIXTURE);
  await expect(
    page.locator('.toast').filter({ hasText: 'already in the ledger' }).first(),
  ).toBeVisible();
  await expect(page.locator('#import-preview')).toBeHidden();
  await expect(page.locator('#tx-ledger-card')).toBeVisible();
  await expect(page.locator('#tx-ledger-list .tx-row')).toHaveCount(txRowsAfterFirstImport);

  const txDate = dayOffsetValue(-3);
  await addManualTransaction(page, { date: txDate, amount: '10', note: 'temporary tx' });
  await txRow(page, formatUiDay(txDate)).locator('.tx-actions-desktop .js-edit-tx').click();
  await page.fill('#txd-note', 'this should be cancelled');
  await page.click('.js-txd-cancel');
  await expect(txRow(page, formatUiDay(txDate))).toContainText('Manual');
  await expect(txRow(page, formatUiDay(txDate))).not.toContainText('this should be cancelled');

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-cache');
  await context.setOffline(true);
  await expect(page.locator('#btn-force-resync')).toBeDisabled();
  await expect(page.locator('#settings-card-cache .js-offline-note')).toBeVisible();
  await ensureCardExpanded(page, 'settings-card-reset');
  await expect(page.locator('#btn-delete-all')).toBeDisabled();
  await context.setOffline(false);
  await expect(page.locator('#btn-force-resync')).toBeEnabled();
  await expect(page.locator('#btn-delete-all')).toBeEnabled();
  await expect(page.locator('#settings-card-cache .js-offline-note')).toBeHidden();
});
