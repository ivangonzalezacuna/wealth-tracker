import { expect, test } from '@playwright/test';
import { ensureCardExpanded, gotoApp, openTab, preparePage } from './helpers';

test('editing a grouped amount keeps the digits', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  const input = page.locator('#set-contrib-budget');
  await input.fill('13000');
  await input.blur();
  await expect(input).toHaveValue('13.000');

  await input.click();
  await page.keyboard.press('End');
  await page.keyboard.type('0');
  await input.blur();
  await expect(input).toHaveValue('130.000');

  // A click between two digits must leave the caret between them.
  const box = (await input.boundingBox())!;
  await page.mouse.click(box.x + 12, box.y + box.height / 2);
  await page.keyboard.press('Home');
  await page.keyboard.press('Delete');
  await input.blur();
  await expect(input).toHaveValue('30.000');
});

test('retyping a number with a dot is not a change', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-calc-assumptions');
  const rate = page.locator('#analytics-risk-free-rate');
  const save = page.locator('#btn-save-analytics');
  await rate.fill('0,2');
  await save.click();
  await expect(save).toBeHidden();

  await rate.fill('0.2');
  await expect(save).toBeHidden();
  await rate.blur();
  await expect(rate).toHaveValue('0,2');
});

test('closing a dialog after retyping the same number does not ask', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await page.click('[role=tab][aria-controls=settings-group-portfolio]');
  await page.click('#btn-add-acct');
  await page.getByRole('tab', { name: 'Tracking' }).click();
  const annual = page.locator('#acctd-return');
  await expect(annual).toHaveValue('0');
  await annual.fill('0.0');
  await page.keyboard.press('Escape');
  await expect(annual).toBeHidden();
  await expect(page.locator('.js-confirm-ok')).toHaveCount(0);
});
