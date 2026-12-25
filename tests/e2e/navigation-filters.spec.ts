import type { E2EWindow } from './helpers';
import { expect, test } from '@playwright/test';
import {
  addManualTransaction,
  dayOffsetValue,
  gotoApp,
  openTab,
  openTransactionDialog,
  preparePage,
} from './helpers';
import { seedAppDatabase } from './fixtures/seededDatabase';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('transaction type filter narrows displayed rows', async ({ page }) => {
  test.setTimeout(60_000);
  const date1 = dayOffsetValue(-10);
  const date2 = dayOffsetValue(-5);

  await gotoApp(page);
  await addManualTransaction(page, { date: date1, type: 'INTEREST', amount: '10', note: 'Int' });

  await openTab(page, 'tab-log');
  await openTransactionDialog(page);
  await page.fill('#txd-date', date2);
  await page.selectOption('#txd-type', 'DIVIDEND');
  await page.fill('#txd-name', 'Test ETF');
  await page.fill('#txd-amount', '5');
  await page.click('.js-txd-submit');
  await expect(page.locator('.toast').filter({ hasText: 'Transaction' }).first()).toBeVisible();

  await openTab(page, 'tab-networth');
  await openTab(page, 'tab-log');
  const chip = (type: string) => page.locator(`#tx-type-filter [data-tx-type="${type}"]`);
  await expect(chip('INTEREST')).toBeVisible();
  await chip('INTEREST').click();
  await expect(chip('INTEREST')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(1);

  await chip('DIVIDEND').click();
  await expect(chip('DIVIDEND')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(1);

  await chip('').click();
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(2);
});

test('transaction search filters by type text', async ({ page }) => {
  await gotoApp(page);
  await addManualTransaction(page, { date: dayOffsetValue(-10), amount: '10', note: 'First' });

  await openTab(page, 'tab-networth');
  await openTab(page, 'tab-log');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(1);

  await page.fill('#tx-search', 'interest');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(1);

  await page.fill('#tx-search', 'nonexistent_xyz');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(0);

  await page.fill('#tx-search', '');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(1);
});

test('portfolio sub-view tabs switch correctly', async ({ page }) => {
  await seedAppDatabase(page, 'portfolio');
  await gotoApp(page);

  await openTab(page, 'tab-portfolio');
  await expect(page.locator('#subview-holdings')).toBeVisible();
  await expect(page.locator('#subview-contributions')).not.toBeVisible();

  await page.click('#tab-contributions');
  await expect(page.locator('#subview-contributions')).toBeVisible();
  await expect(page.locator('#subview-holdings')).not.toBeVisible();

  await page.click('#tab-dividends');
  await expect(page.locator('#subview-dividends')).toBeVisible();
  await expect(page.locator('#subview-contributions')).not.toBeVisible();

  await page.click('#tab-holdings');
  await expect(page.locator('#subview-holdings')).toBeVisible();
});

test('net worth history chart offers zoom without range presets', async ({ page }) => {
  await seedAppDatabase(page, 'household');
  await gotoApp(page);

  await openTab(page, 'tab-networth');
  await expect(page.locator('#c-nw-hist canvas')).toHaveCount(1);
  await expect(page.locator('#c-nw-hist')).toHaveAttribute('aria-label', /Net worth/);

  const presets = await page.evaluate(async () => {
    const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
      typeof import('../../src/views/charts/registry')
    >('/src/views/charts/registry.ts');
    const opt = getChart('c-nw-hist')?.getOption() as
      | { graphic?: Array<{ elements?: Array<{ id?: string }> }>; dataZoom?: unknown[] }
      | undefined;
    const ids = (opt?.graphic?.[0]?.elements ?? []).map((e) => e.id ?? '');
    return { ids, zooms: opt?.dataZoom?.length ?? 0 };
  });
  expect(presets.ids.filter((id) => id.startsWith('preset-'))).toEqual([]);
  expect(presets.zooms).toBe(1);
});
