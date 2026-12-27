import { expect, test, type Page } from '@playwright/test';
import {
  addManualTransaction,
  addSnapshot,
  formatUiDay,
  formatUiMoney,
  formatUiMonth,
  gotoApp,
  importCsvFixture,
  monthOffsetValue,
  openTab,
  preparePage,
  snapshotRow,
  txRow,
  dayOffsetValue,
} from './helpers';

const dialog = (page: Page) => page.getByRole('alertdialog');
const cancel = (page: Page) => dialog(page).getByRole('button', { name: 'Cancel' }).click();

test.beforeEach(async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
});

test('a single transaction is confirmed by type, date and amount', async ({ page }) => {
  const day = dayOffsetValue(-3);
  await addManualTransaction(page, { date: day, amount: '14.37', note: 'Overnight' });

  await txRow(page, formatUiDay(day)).locator('.js-del-tx:visible').click();

  await expect(dialog(page)).toContainText('Delete interest?');
  for (const text of [formatUiDay(day), formatUiMoney(14.37), 'Overnight', 'cannot be undone'])
    await expect(dialog(page)).toContainText(text);
  await cancel(page);
  await expect(txRow(page, formatUiDay(day))).toHaveCount(1);
});

test('selected transactions are listed with their amounts', async ({ page }) => {
  await importCsvFixture(page);
  await openTab(page, 'tab-log');
  await page.click('#btn-start-del-txs');
  await page.click('#btn-tx-select-all');
  const count = await page.locator('.js-tx-select:checked:visible').count();
  await page.click('#btn-del-txs');

  await expect(dialog(page)).toContainText(`Delete ${count} transaction`);
  await expect(dialog(page).locator('.review-row')).toHaveCount(Math.min(count, 5));
  await expect(dialog(page)).toContainText('MSCI World ETF');
  await expect(dialog(page)).toContainText(formatUiMoney(100));
});

test('snapshots are confirmed with their net worth', async ({ page }) => {
  const [older, newer] = [monthOffsetValue(-2), monthOffsetValue(-1)];
  await addSnapshot(page, { month: older });
  await addSnapshot(page, { month: newer, note: 'Got raise' });

  await snapshotRow(page, newer).click();
  await page.locator(`.js-del-snap[data-date="${newer}"]`).click();

  for (const text of ['Net worth', `Change vs ${formatUiMonth(older)}`, 'Got raise'])
    await expect(dialog(page)).toContainText(text);
  await cancel(page);

  await page.click('#btn-start-del-snaps');
  await page.click('#btn-snap-select-all');
  await page.click('#btn-del-snaps');

  await expect(dialog(page).locator('.review-row')).toHaveCount(2);
  await expect(dialog(page)).toContainText(formatUiMonth(newer));
});
