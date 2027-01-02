import { expect, test } from '@playwright/test';
import {
  addAccount,
  addGoal,
  addSnapshot,
  ensureCardExpanded,
  gotoApp,
  monthOffsetValue,
  openTab,
  preparePage,
  expectToast,
  openDialogTab,
  saveSettings,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('goal with milestones renders progress and milestone markers on net worth', async ({
  page,
}) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'Main Broker',
    institution: 'IBKR',
    annualReturnPct: 7,
    primary: true,
  });
  await addSnapshot(page, {
    month: monthOffsetValue(-1),
    note: 'Baseline',
    accountValues: { 'Main Broker': 5000 },
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'Retirement');
  await page.fill('#goald-target', '100000');

  await openDialogTab(page, 'milestones');
  await page.click('.js-ms-add');
  await page.locator('.ms-amount').first().fill('25000');
  await page.locator('.ms-label').first().fill('Quarter way');

  await page.click('.js-ms-add');
  await page.locator('.ms-amount').nth(1).fill('50000');
  await page.locator('.ms-label').nth(1).fill('Half way');

  await page.click('.js-goald-submit');
  await expect(page.locator('#settings-goals-tbl')).toContainText('Retirement');
  await page.click('#btn-save-goal');
  await expectToast(page, 'goal-msg', 'Goals saved');

  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-goal')).toContainText('Retirement');
  await expect(page.locator('#nw-goal')).toContainText('5%');
});

test('goal edit and delete flows work correctly', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'Broker A',
    institution: 'TR',
    annualReturnPct: 6,
    primary: true,
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'House Fund');
  await page.fill('#goald-target', '50000');
  await page.click('.js-goald-submit');
  await page.click('#btn-save-goal');
  await expectToast(page, 'goal-msg', 'Goals saved');
  await expect(page.locator('#settings-goals-tbl .settings-list-head')).toHaveCount(1);

  await ensureCardExpanded(page, 'settings-card-goal');
  await page.locator('.js-edit-goal').first().click();
  await page.fill('#goald-label', 'House Fund Updated');
  await page.fill('#goald-target', '60000');
  await page.click('.js-goald-submit');
  await expect(page.locator('#settings-goals-tbl')).toContainText('House Fund Updated');
  await page.click('#btn-save-goal');
  await expectToast(page, 'goal-msg', 'Goals saved');

  await ensureCardExpanded(page, 'settings-card-goal');
  await page.locator('.js-del-goal').first().click();
  await expect(page.locator('#settings-goals-tbl .settings-item-removed')).toContainText(
    'House Fund Updated',
  );
  await page.click('#btn-save-goal');
  await expectToast(page, 'goal-msg', 'Goals saved');
  await expect(page.locator('#settings-goals-tbl')).not.toContainText('House Fund Updated');
});

test('milestone removal within goal dialog works', async ({ page }) => {
  await gotoApp(page);

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'Test Goal');
  await page.fill('#goald-target', '10000');

  await openDialogTab(page, 'milestones');
  await page.click('.js-ms-add');
  await page.locator('.ms-amount').first().fill('3000');
  await page.click('.js-ms-add');
  await page.locator('.ms-amount').nth(1).fill('6000');
  await expect(page.locator('.goal-milestone-row')).toHaveCount(2);

  await page
    .locator('.goal-milestone-row')
    .first()
    .locator('[aria-label*="Remove milestone"]')
    .click();
  await expect(page.locator('.goal-milestone-row')).toHaveCount(1);

  await page.click('.js-goald-cancel');
  await page.click('.js-confirm-ok');
  await expect(page.locator('.goal-dialog-overlay')).toHaveCount(0);
});

test('deleting a goal is staged with undo and never saves other drafts', async ({ page }) => {
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  for (const [label, target] of [
    ['Goal A', '10000'],
    ['Goal B', '20000'],
  ]) {
    await page.click('#btn-add-goal');
    await page.fill('#goald-label', label);
    await page.fill('#goald-target', target);
    await page.click('.js-goald-submit');
  }
  await page.click('#btn-save-goal');
  await expectToast(page, 'goal-msg', 'Goals saved');

  await page.locator('.js-edit-goal').nth(1).click();
  await page.fill('#goald-label', 'Goal B EDITED');
  await page.click('.js-goald-submit');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'Goal C NEW');
  await page.fill('#goald-target', '30000');
  await page.click('.js-goald-submit');

  const table = page.locator('#settings-goals-tbl');
  await expect(table.locator('.settings-item-edited')).toContainText('Goal B EDITED');
  await expect(table.locator('.settings-item-new')).toContainText('Goal C NEW');

  await table.locator('.js-del-goal').first().click();
  await expect(page.locator('.js-confirm-ok')).toHaveCount(0);
  await expect(table.locator('.settings-item-removed')).toContainText('Goal A');
  await table.getByRole('button', { name: 'Undo remove goal Goal A' }).click();
  await expect(table.locator('.settings-item-removed')).toHaveCount(0);
  await table.locator('.js-del-goal').first().click();
  await expect(table.locator('.settings-item-removed')).toContainText('Goal A');

  await page.reload();
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await expect(table).toContainText('Goal A');
  await expect(table).toContainText('Goal B');
  await expect(table).not.toContainText('EDITED');
  await expect(table).not.toContainText('Goal C NEW');

  await table.locator('.js-del-goal').first().click();
  await page.click('#btn-save-goal');
  await expectToast(page, 'goal-msg', 'Goals saved');
  await page.reload();
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await expect(table).not.toContainText('Goal A');
  await expect(table).toContainText('Goal B');
});

test('a cash-only goal skips investments and stays reached after the money is spent', async ({
  page,
}) => {
  await gotoApp(page);
  await addAccount(page, { label: 'Broker', institution: 'TR', primary: true });
  await addAccount(page, { label: 'Savings', institution: 'N26' });
  await page.locator('.js-edit-acct').nth(1).click();
  await page.selectOption('#acctd-type', 'cash');
  await page.click('.js-acctd-submit');
  await saveSettings(page, 'accts', 'Accounts saved');
  await addSnapshot(page, {
    month: monthOffsetValue(-3),
    accountValues: { Broker: 8000, Savings: 3000 },
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'Sofa');
  await page.fill('#goald-target', '5000');
  await page.selectOption('#goald-counts', 'cash');
  await page.click('.js-goald-submit');
  await saveSettings(page, 'goal', 'Goals saved');

  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-goal .goal-tag')).toContainText('Cash');
  await expect(page.locator('#nw-goal')).toContainText('60%');

  await addSnapshot(page, { month: monthOffsetValue(-2), accountValues: { Savings: 6000 } });
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Savings: 500 } });
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-goal .section-label')).toHaveText('Reached');

  // Editing keeps the start month.
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.locator('.js-edit-goal').first().click();
  await page.fill('#goald-label', 'New sofa');
  await page.click('.js-goald-submit');
  await saveSettings(page, 'goal', 'Goals saved');
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-goal .section-label')).toHaveText('Reached');
});

test('money you had before adding a goal does not reach it', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, { label: 'Broker', institution: 'TR', primary: true });
  await addSnapshot(page, { month: monthOffsetValue(-2), accountValues: { Broker: 9000 } });
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Broker: 7000 } });

  await addGoal(page, { label: 'Car', targetNetWorth: '8000' });
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-goal .goal-head')).toContainText('87,5%');

  await addGoal(page, { label: 'Bike', targetNetWorth: '5000' });
  await openTab(page, 'tab-networth');
  await expect(page.locator('#nw-goal .section-label')).toHaveText('Reached');
  await expect(page.locator('#nw-goal .goal-fold')).toHaveCount(0);
});

test('three or more open goals fold and remember what is open', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, { label: 'Broker', institution: 'TR', primary: true });
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Broker: 1000 } });
  for (const label of ['Car', 'Boat', 'House']) {
    await addGoal(page, { label, targetNetWorth: '8000' });
  }
  await openTab(page, 'tab-networth');
  const folds = page.locator('#nw-goal .goal-fold');
  await expect(folds).toHaveCount(3);
  await expect(folds.nth(0)).toHaveAttribute('open', '');
  await folds.nth(0).locator('summary').click();
  await folds.nth(1).locator('summary').click();
  await page.waitForTimeout(500);
  await page.reload();
  await openTab(page, 'tab-networth');
  await expect(folds.nth(1)).toHaveAttribute('open', '');
  await expect(folds.nth(0)).not.toHaveAttribute('open');
});
