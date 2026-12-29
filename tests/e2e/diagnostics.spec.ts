import { expect, test } from '@playwright/test';
import { gotoApp, preparePage } from './helpers';

test('diagnostics preview a failed request without Drive text, then copy it', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          (window as unknown as { copied: string }).copied = text;
        },
      },
    });
  });
  await preparePage(page);
  await gotoApp(page);
  await page.goto('/#settings/advanced');
  await page.click('#settings-heading-cache');
  await page.route('https://www.googleapis.com/drive/v3/files?**', (route) =>
    route.fulfill({ status: 400, body: 'secret drive body someone@example.com' }),
  );
  await page.click('#btn-force-resync');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('wt_last_sync_error')))
    .toBeTruthy();

  const rows = page.locator('#diagnostics-sync .settings-item');
  await expect(rows.filter({ hasText: 'Last sync error' })).toContainText('step list, HTTP 400');
  const block = page.locator('#diagnostics-body');
  await expect(block).toBeHidden();
  await page.click('#diagnostics > summary');
  await expect(block).toContainText('Last error: step list, HTTP 400');
  await expect(block).not.toContainText('secret drive body');
  await page.click('#btn-copy-diagnostics');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { copied?: string }).copied))
    .toContain('Sync: error · online');
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(copied).toContain('Last error: step list, HTTP 400');
  expect(copied).not.toContain('secret drive body');
});

test('diagnostics follow going offline and back online without a reload', async ({
  page,
  context,
}) => {
  await preparePage(page);
  await gotoApp(page);
  await page.goto('/#settings/advanced');
  await page.click('#settings-heading-cache');
  const rows = page.locator('#diagnostics-sync .settings-item');
  const online = rows.filter({ hasText: 'Online' });
  await expect(rows.filter({ hasText: 'Last sync' })).toBeVisible();
  await expect(online).toHaveCount(0);
  await context.setOffline(true);
  await expect(online).toContainText('No');
  await context.setOffline(false);
  await expect(online).toHaveCount(0);
});
