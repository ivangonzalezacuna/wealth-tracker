import { expect, test } from '@playwright/test';
import { formatUiMoney, gotoApp, openTab, preparePage } from './helpers';
import { seedAppDatabase } from './fixtures/seededDatabase';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('portfolio and analytics surfaces core data points from holdings, transactions and snapshots', async ({
  page,
}) => {
  // Seeded: broker, holding, BUY transaction and two snapshots are in place.
  await seedAppDatabase(page, 'portfolio');
  await gotoApp(page);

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
