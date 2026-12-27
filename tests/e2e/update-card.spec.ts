import { expect, test, type Page } from '@playwright/test';
import {
  addAccount,
  ensureCardExpanded,
  gotoApp,
  openAccountEditor,
  openTab,
  preparePage,
  type E2EWindow,
} from './helpers';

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

    test('the update card sits at the bottom, clear of toasts', async ({ page }) => {
      await preparePage(page);
      await gotoApp(page);
      await openTab(page, 'tab-settings');
      await showCardAndToast(page);
      const card = page.locator('#pwa-update-banner');
      const toast = page.locator('.toast').last();
      // Toasts are at the top and the card is at the bottom.
      await expect
        .poll(async () => {
          const c = (await card.boundingBox())!;
          const b = (await toast.boundingBox())!;
          return c.y - (b.y + b.height);
        })
        .toBeGreaterThan(0);
    });
  });
}

test('the update card leaves the header menu reachable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await preparePage(page);
  await gotoApp(page);
  // The card alone: a toast covers the header until it goes, card or not.
  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const update = await load<typeof import('../../src/app/pwaUpdate')>('/src/app/pwaUpdate.ts');
    update.renderUpdateCard(null, () => {});
  });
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

test('the update card leaves Save all reachable at any scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await preparePage(page);
  await gotoApp(page);
  await addAccount(page, { label: 'Broker' });
  await openAccountEditor(page, 0);
  await page.fill('#acctd-label', 'Renamed');
  await page.click('.js-acctd-submit');
  await showCardAndToast(page);
  const bar = page.locator('#draft-bar');
  const card = page.locator('#pwa-update-banner');
  for (const top of [0, 99_999]) {
    await page.evaluate((y) => window.scrollTo(0, y), top);
    await expect
      .poll(async () => {
        const b = (await bar.boundingBox())!;
        return (await card.boundingBox())!.y - (b.y + b.height);
      })
      .toBeGreaterThan(0);
  }
  // One card gap between the two, floating or at the end of the page.
  const cardGap = await bar.evaluate((el) => parseFloat(getComputedStyle(el).marginBottom));
  for (const fromEnd of [250, 0]) {
    await page.evaluate(
      (d) => window.scrollTo(0, document.body.scrollHeight - window.innerHeight - d),
      fromEnd,
    );
    await expect
      .poll(async () => {
        const b = (await bar.boundingBox())!;
        return Math.abs((await card.boundingBox())!.y - (b.y + b.height) - cardGap);
      })
      .toBeLessThan(1);
  }
});
