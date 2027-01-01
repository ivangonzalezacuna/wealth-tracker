import { expect, test } from '@playwright/test';
import {
  addAccount,
  ensureCardExpanded,
  gotoApp,
  openTab,
  preparePage,
  waitForSyncIdle,
  reload,
} from './helpers';
import { expectToast, openDialogTab } from './helpers';
import { seedAppDatabase } from './fixtures/seededDatabase';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('account edit and delete flows update settings table', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'Original Account',
    institution: 'Fidelity',
    annualReturnPct: 5,
    primary: true,
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.locator('.js-edit-acct').first().click();
  await page.fill('#acctd-label', 'Renamed Account');
  await page.fill('#acctd-institution', 'Vanguard');
  await openDialogTab(page, 'tracking');
  await page.fill('#acctd-return', '8');
  await page.click('.js-acctd-submit');
  await expect(page.locator('#settings-accounts-tbl')).toContainText('Renamed Account');
  await page.click('#btn-save-accts');
  await expectToast(page, 'accts-msg', 'Accounts saved');

  await waitForSyncIdle(page);
  await page.reload();
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await expect(page.locator('#settings-accounts-tbl')).toContainText('Renamed Account');
  await expect(page.locator('#settings-accounts-tbl')).toContainText('Vanguard');

  await page.locator('.js-del-acct').first().click();
  await expect(page.locator('#settings-accounts-tbl .settings-item-removed')).toContainText(
    'Renamed Account',
  );
  await page.click('#btn-save-accts');
  await expectToast(page, 'accts-msg', 'Accounts saved');
  await expect(page.locator('#settings-accounts-tbl')).not.toContainText('Renamed Account');
});

test('account dialog validation rejects empty label', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.click('#btn-add-acct');
  await page.click('.js-acctd-submit');
  await expect(page.locator('#acctd-label-err')).not.toBeEmpty();
  await page.click('.js-acctd-cancel');
  await expect(page.locator('.acct-dialog-overlay')).toHaveCount(0);
});

test('multiple accounts appear in snapshot dialog with separate value inputs', async ({ page }) => {
  await seedAppDatabase(page, 'household');
  await gotoApp(page);

  await openTab(page, 'tab-log');
  await page.click('#btn-add-snap');
  await expect(page.getByLabel(/^German Account \([A-Z]{3}\)$/)).toBeVisible();
  await expect(page.getByLabel(/^Irish Account \([A-Z]{3}\)$/)).toBeVisible();
  await page.click('.js-snapd-cancel');
});

test('locked account shows locked-until field', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.click('#btn-add-acct');
  await page.fill('#acctd-label', 'Locked Pension');
  await page.selectOption('#acctd-type', 'investment');
  await openDialogTab(page, 'tracking');
  await page.check('#acctd-locked');
  await expect(page.locator('#acctd-locked-until')).toBeVisible();
  await page.fill('#acctd-locked-until', '2040');
  await page.click('.js-acctd-submit');
  await expect(page.locator('#settings-accounts-tbl')).toContainText('Locked Pension');
  await page.click('#btn-save-accts');
  await expectToast(page, 'accts-msg', 'Accounts saved');
});

test('account country field saves and persists after reload', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'German Broker',
    institution: 'DKB',
    annualReturnPct: 5,
    primary: true,
    country: 'Germany',
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.locator('.js-edit-acct').first().click();
  await expect(page.locator('#acctd-country')).toHaveValue('Germany');
  await page.click('.js-acctd-cancel');

  await page.reload();
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.locator('.js-edit-acct').first().click();
  await expect(page.locator('#acctd-country')).toHaveValue('Germany');
  await page.click('.js-acctd-cancel');
});

test('account group field saves and persists after reload', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'Retirement Fund',
    institution: 'Vanguard',
    annualReturnPct: 7,
    primary: true,
    group: 'Retirement',
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.locator('.js-edit-acct').first().click();
  await openDialogTab(page, 'appearance');
  await expect(page.locator('#acctd-group')).toHaveValue('Retirement');
  await page.click('.js-acctd-cancel');

  await page.reload();
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.locator('.js-edit-acct').first().click();
  await openDialogTab(page, 'appearance');
  await expect(page.locator('#acctd-group')).toHaveValue('Retirement');
  await page.click('.js-acctd-cancel');
});

test('a country typed in German is saved in English', async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => localStorage.setItem('wt-lang', 'de'));
  await reload(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.click('#btn-add-acct');
  await page.fill('#acctd-label', 'German Broker');
  await page.fill('#acctd-country', 'Deutschland');
  await page.click('.js-acctd-submit');
  await page.click('#btn-save-accts');
  await expect(page.locator('#btn-save-accts')).toBeDisabled();

  await page.locator('.js-edit-acct').first().click();
  await expect(page.locator('#acctd-country')).toHaveValue('Deutschland');
  await page.click('.js-acctd-cancel');

  await page.evaluate(() => localStorage.setItem('wt-lang', 'en'));
  await reload(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.locator('.js-edit-acct').first().click();
  await expect(page.locator('#acctd-country')).toHaveValue('Germany');
});
