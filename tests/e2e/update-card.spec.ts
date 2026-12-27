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
      const gap = async () => {
        const c = (await card.boundingBox())!;
        const t = (await toast.boundingBox())!;
        return c.y - (t.y + t.height);
      };
      await expect.poll(gap).toBeGreaterThan(0);

      await ensureCardExpanded(page, 'settings-card-calc-assumptions');
      await page.fill('#analytics-risk-free-rate', '4');
      // With unsaved changes the stack is at the top, the card first.
      await expect.poll(gap).toBeLessThan(0);
      const c = (await card.boundingBox())!;
      const t = (await toast.boundingBox())!;
      expect(t.y).toBeGreaterThan(c.y + c.height);
    });
  });
}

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
