import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  addHolding,
  ensureCardExpanded,
  gotoApp,
  importCsvFixture,
  openTab,
  preparePage,
  saveHoldings,
} from './helpers';

const HEADER =
  '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","fx_rate","description","transaction_id"';

const row = (date: string, type: string, name: string, isin: string, shares: number, id: number) =>
  `"${date}T09:00:00Z","${date}","DEFAULT","TRADING","${type}","FUND","${name}","${isin}","${shares}","100.00","${-shares * 100}","","","EUR","","${type} ${name}","t-${id}"`;

const CSV = [
  HEADER,
  row('2026-12-02', 'BUY', 'Core MSCI World USD (Acc)', 'IE00B4L5Y983', 5, 1),
  row('2026-12-02', 'BUY', 'Xtrackers MSCI World 1C', 'IE00BJ0KDQ92', 1, 2),
  row('2026-03-02', 'BUY', 'FTSE All-World USD (Acc)', 'IE00BK5BQT80', 10, 3),
  row('2026-04-05', 'BUY', 'Global Clean Energy (Dist)', 'IE00B1XNHC34', 2, 4),
  row('2026-05-05', 'SELL', 'Global Clean Energy (Dist)', 'IE00B1XNHC34', -2, 5),
].join('\n');

test('previews new holdings and leaves existing ones unchanged', async ({ page }, testInfo) => {
  const csv = testInfo.outputPath('holdings.csv');
  writeFileSync(csv, CSV);
  await preparePage(page);
  await gotoApp(page);
  await addHolding(page, { isin: 'IE00B4L5Y983', shortName: 'World', name: 'World' });
  await saveHoldings(page);
  await importCsvFixture(page, csv);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-holdings');

  const button = page.locator('#btn-autofill-holds');
  await expect(button).toHaveText('Add from transactions (2)');
  await button.click();

  // Closing an untouched preview asks nothing.
  await expect(page.locator('.af-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.af-overlay')).toHaveCount(0);
  await button.click();

  const rows = page.locator('.af-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'Sold out' }).locator('.af-check')).not.toBeChecked();

  const ftse = rows.filter({ hasText: 'FTSE' });
  await ftse.locator('.af-status').click();
  await expect(ftse.locator('.af-status')).toContainText('Active');
  await expect(ftse.locator('.af-short')).toBeHidden();

  // A changed status is worth asking about.
  await page.keyboard.press('Escape');
  await page.click('.js-confirm-cancel');

  const xtrackers = rows.filter({ hasText: 'Xtrackers' });
  await xtrackers.locator('.af-summary').click();
  await xtrackers.locator('.af-short').fill('World');
  await expect(page.locator('.js-af-ok')).toBeDisabled();
  await xtrackers.locator('.af-short').fill('World 2');
  await page.locator('.js-af-ok').click();

  const table = page.locator('#settings-holdings-tbl');
  await expect(table.locator('.settings-hold-row')).toHaveCount(3);
  await expect(table).toContainText('World 2');
  await saveHoldings(page);
  await expect(button).toHaveText('Add from transactions');
});

test('offers nothing to add without transactions', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-holdings');
  await expect(page.locator('#btn-add-hold')).toBeVisible();
  await expect(page.locator('#btn-autofill-holds')).toBeHidden();
});
