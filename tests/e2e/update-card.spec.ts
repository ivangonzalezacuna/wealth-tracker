import { expect, test, type Page } from '@playwright/test';
import { ensureCardExpanded, gotoApp, openTab, preparePage, type E2EWindow } from './helpers';

async function showCardAndToast(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const update = await load<typeof import('../../src/app/pwaUpdate')>('/src/app/pwaUpdate.ts');
    const toasts = await load<typeof import('../../src/ui/toast')>('/src/ui/toast.ts');
    update.renderUpdateCard(null, () => {});
    toasts.notify('Could not delete the account.', { variant: 'error' });
  });
}

for (const [name, viewport] of [
  ['phone', { width: 390, height: 780 }],
  ['desktop', { width: 1280, height: 800 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test('the update card and toasts stack without overlapping', async ({ page }) => {
      await preparePage(page);
      await gotoApp(page);
      await openTab(page, 'tab-settings');
      await showCardAndToast(page);
      const card = page.locator('#pwa-update-banner');
      const toast = page.locator('.toast').last();
      // The card comes first, so toasts coming and going do not move it.
      await expect
        .poll(async () => {
          const c = (await card.boundingBox())!;
          return (await toast.boundingBox())!.y - (c.y + c.height);
        })
        .toBeGreaterThan(0);
    });
  });
}

test('the update card leaves the header menu reachable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await preparePage(page);
  await gotoApp(page);
  await showCardAndToast(page);
  await expect(page.locator('#pwa-update-banner')).toBeVisible();
  await page.locator('#btn-header-menu').click({ trial: true, timeout: 3000 });
});

test('the update card is hidden while a dialog is open', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await showCardAndToast(page);
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.click('#btn-add-acct');
  await expect(page.locator('#pwa-update-banner')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#pwa-update-banner')).toBeVisible();
});
