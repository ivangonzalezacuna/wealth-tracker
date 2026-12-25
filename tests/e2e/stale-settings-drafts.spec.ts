import { expect, test, type Page } from '@playwright/test';
import {
  addGoal,
  ensureCardExpanded,
  expectToast,
  gotoApp,
  openTab,
  preparePage,
  type E2EWindow,
} from './helpers';

/** Stands for a sync bringing in another device's change. */
const changeGoalsElsewhere = (page: Page, goals: object[]) =>
  page.evaluate(async (next) => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSettings({ goals: JSON.stringify(next) });
  }, goals);

async function draftSecondGoal(page: Page) {
  await preparePage(page);
  await gotoApp(page);
  await addGoal(page, { label: 'Deleted', targetNetWorth: '100000', targetDate: '2035-06' });
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'Draft');
  await page.fill('#goald-target', '5000');
  await page.click('.js-goald-submit');
}

test('a draft cannot bring back a goal deleted in the meantime', async ({ page }) => {
  await draftSecondGoal(page);

  await changeGoalsElsewhere(page, []);
  await page.click('#btn-save-goal');

  await expectToast(page, 'goal-msg', 'Changed elsewhere');
  await page.click('[data-discard-for="btn-save-goal"]');
  await expect(page.locator('#settings-goals-tbl')).not.toContainText('Deleted');
});

test('removing the draft row shows what changed in the meantime', async ({ page }) => {
  await draftSecondGoal(page);

  await changeGoalsElsewhere(page, []);
  await page.locator('#settings-goals-tbl .js-del-goal').last().click();

  await expect(page.locator('#settings-goals-tbl')).not.toContainText('Deleted');
});

test('an unrelated change does not block the draft', async ({ page }) => {
  await draftSecondGoal(page);

  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSetting('riskFreeRate', '3');
    await config.loadConfig();
  });
  await page.click('#btn-save-goal');

  await expectToast(page, 'goal-msg', 'Goals saved');
});

test('a change that lands while the add dialog is open does not block the save', async ({
  page,
}) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', 'Draft');
  await page.fill('#goald-target', '5000');

  await changeGoalsElsewhere(page, [{ label: 'Remote', targetNetWorth: '1' }]);
  await page.click('.js-goald-submit');
  await page.click('#btn-save-goal');

  await expectToast(page, 'goal-msg', 'Goals saved');
  await expect(page.locator('#settings-goals-tbl')).toContainText('Remote');
});

test('removing from a dialog left open leaves the newer rows alone', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await addGoal(page, { label: 'Mine', targetNetWorth: '100000', targetDate: '2035-06' });
  await page.click('.js-edit-goal');

  await changeGoalsElsewhere(page, [{ label: 'Remote', targetNetWorth: '1' }]);
  await page.click('.dialog-remove');

  await expectToast(page, 'goal-msg', 'Changed elsewhere');
  await expect(page.locator('#settings-goals-tbl .settings-item-removed')).toHaveCount(0);
});
