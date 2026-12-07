import { expect, test } from '@playwright/test';
import {
  addAccount,
  addHolding,
  addSnapshot,
  formatUiMoney,
  gotoApp,
  importCsvFixture,
  monthOffsetValue,
  openTab,
  preparePage,
  saveHoldings,
} from './helpers';
import { seedAppDatabase } from './fixtures/seededDatabase';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('portfolio and analytics surfaces core data points from imported and snapshot data', async ({
  page,
}) => {
  const firstMonth = monthOffsetValue(-2);
  const secondMonth = monthOffsetValue(-1);

  await gotoApp(page);
  await addAccount(page, {
    label: 'Primary Broker',
    institution: 'Trade Republic',
    annualReturnPct: 6.5,
    primary: true,
  });
  await addHolding(page, {
    isin: 'IE00B4L5Y983',
    shortName: 'IWDA',
    name: 'MSCI World ETF',
    targetPct: 100,
    ter: 0.2,
  });
  await saveHoldings(page);
  await importCsvFixture(page);
  await addSnapshot(page, {
    month: firstMonth,
    note: 'Post-buy snapshot',
    accountValues: { 'Primary Broker': 100 },
  });
  await addSnapshot(page, {
    month: secondMonth,
    note: 'Growth snapshot',
    accountValues: { 'Primary Broker': 120 },
  });

  await openTab(page, 'tab-portfolio');
  await expect(page.locator('#port-content')).toBeVisible();
  await expect(page.locator('#port-table')).toContainText('IWDA');
  await expect(page.locator('#port-table')).toContainText(formatUiMoney(100));
  await expect(page.locator('#port-kpis')).toContainText('Annual fee drag');
  await expect(page.locator('#c-port-donut canvas')).toHaveCount(1);

  await openTab(page, 'tab-analytics');
  await expect(page.locator('#an-content')).toBeVisible();
  await expect(page.locator('#an-kpis-l1')).toContainText('Net worth change');
  await expect(page.locator('#an-kpis-l1')).toContainText(formatUiMoney(20));
});

test('account allocation donut shows correct labels when switching to By country', async ({
  page,
}) => {
  // Seeded: accounts and two snapshots (required for the allocation section) are in place.
  await seedAppDatabase(page);
  await gotoApp(page);

  await openTab(page, 'tab-analytics');
  await expect(page.locator('#an-content')).toBeVisible();

  // Default "By account" shows account names
  await expect(page.locator('#c-an-alloc-acct')).toHaveAttribute('aria-label', /German Account/);

  // Switch to "By country", chart data should show country names instead
  await page.locator('#an-alloc-acct-toggle-wrap [data-acct-group="country"]').click();
  await expect(page.locator('#c-an-alloc-acct')).toHaveAttribute('aria-label', /Germany/);
  await expect(page.locator('#c-an-alloc-acct')).toHaveAttribute('aria-label', /Ireland/);
  await expect(page.locator('#c-an-alloc-acct')).not.toHaveAttribute(
    'aria-label',
    /German Account/,
  );
});

test('account allocation donut shows correct labels when switching to By group', async ({
  page,
}) => {
  // Seeded: accounts and two snapshots (required for the allocation section) are in place.
  await seedAppDatabase(page);
  await gotoApp(page);

  await openTab(page, 'tab-analytics');
  await expect(page.locator('#an-content')).toBeVisible();

  // Switch to "By group", chart data should show group names
  await page.locator('#an-alloc-acct-toggle-wrap [data-acct-group="group"]').click();
  await expect(page.locator('#c-an-alloc-acct')).toHaveAttribute('aria-label', /Retirement/);
  await expect(page.locator('#c-an-alloc-acct')).toHaveAttribute('aria-label', /Active/);
  await expect(page.locator('#c-an-alloc-acct')).not.toHaveAttribute('aria-label', /Pension Fund/);
});
