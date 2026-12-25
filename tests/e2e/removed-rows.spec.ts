import { expect, test } from '@playwright/test';
import { addGoal, gotoApp, preparePage } from './helpers';

test('a removed row offers Undo as text on phones and as an icon on wider screens', async ({
  page,
}) => {
  await preparePage(page);
  await gotoApp(page);
  await addGoal(page, { label: 'Goal A', targetNetWorth: '100000' });
  await page.locator('#settings-goals-tbl .js-del-goal').click();

  const row = page.locator('#settings-goals-tbl .settings-item-removed');
  const undo = row.getByRole('button', { name: 'Undo remove goal Goal A' });
  await expect(undo.locator('svg')).toBeVisible();
  await expect(undo.getByText('Undo', { exact: true })).toBeHidden();
  await expect(row.locator('.row-end')).toBeVisible();

  await page.setViewportSize({ width: 320, height: 700 });
  await expect(undo.getByText('Undo', { exact: true })).toBeVisible();
  await expect(undo.locator('svg')).toBeHidden();
  await expect(row.locator('.row-end')).toBeHidden();
  const copy = (await row.locator('.settings-item-copy').boundingBox())!;
  const button = (await undo.boundingBox())!;
  expect(copy.x + copy.width).toBeLessThanOrEqual(button.x);

  await undo.click();
  await expect(page.locator('#settings-goals-tbl .settings-item-removed')).toHaveCount(0);
});
