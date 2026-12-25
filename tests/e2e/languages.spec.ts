import { expect, test } from '@playwright/test';
import { ensureCardExpanded, gotoApp, openTab, preparePage, waitForSyncIdle } from './helpers';

for (const [locale, lang, tab] of [
  ['de-AT', 'de', 'Vermögen'],
  ['es-MX', 'es', 'Patrimonio'],
  ['fr-FR', 'en', 'Net worth'],
]) {
  test.describe(`browser locale ${locale}`, () => {
    test.use({ locale });

    test(`starts in ${lang}`, async ({ page }) => {
      await preparePage(page);
      await gotoApp(page);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('#tab-networth')).toContainText(tab);
    });
  });
}

test('a language picked in the menu stays after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparePage(page);
  await gotoApp(page);
  await page.click('#btn-header-menu');
  await page.locator('#header-menu [data-lang="de"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#tab-networth')).toContainText('Vermögen');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('#tab-networth')).toContainText('Vermögen');
});

test('switching with an unsaved settings draft asks before discarding it', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await waitForSyncIdle(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  const budget = page.locator('#set-contrib-budget');
  await budget.fill('500');
  const german = page.locator('.side-lang [data-lang="de"]');
  const prompt = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });

  await german.click();
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await expect(budget).toHaveValue('500');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await german.click();
  await prompt.getByRole('button', { name: 'Discard and switch' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('#set-contrib-budget')).toHaveValue('');
});
