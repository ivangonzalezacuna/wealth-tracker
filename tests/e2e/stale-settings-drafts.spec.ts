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

  await expectToast(page, 'goal-msg', 'Goals saved');
  await expect(page.locator('#settings-goals-tbl')).toContainText('Draft');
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

test('saving a budget draft keeps an interval changed in the meantime', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  await page.fill('#set-contrib-budget', '500');

  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSettings({ contribution_interval: 'quarterly' });
  });
  await page.click('#btn-save-contributions');

  await expectToast(page, 'contributions-msg', 'saved');
  await expect(page.locator('#set-contribution-interval')).toHaveValue('quarterly');
  const stored = await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    const { contribution_interval, monthly_contrib_budget } = config.getSettings();
    return [contribution_interval, monthly_contrib_budget];
  });
  expect(stored).toEqual(['quarterly', '500']);
});

test('discarding after a refused save does not bring the old interval back', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  await page.fill('#set-contrib-budget', '-1');
  const settings = () =>
    page.evaluate(async () => {
      const { load } = (window as unknown as E2EWindow).__wtE2E;
      const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
      return config.getSettings();
    });
  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSettings({ contribution_interval: 'quarterly' });
  });

  await page.click('#btn-save-contributions');
  await page.click('[data-discard-for="btn-save-contributions"]');
  await page.selectOption('#set-calibration-interval', 'weekly');
  await page.click('#btn-save-contributions');

  await expectToast(page, 'contributions-msg', 'saved');
  expect(await settings()).toMatchObject({
    contribution_interval: 'quarterly',
    calibration_interval: 'weekly',
  });
});
