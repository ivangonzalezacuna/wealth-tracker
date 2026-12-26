import { readFile } from 'node:fs/promises';
import type { E2EWindow } from './helpers';
import { expect, test, type Page } from '@playwright/test';
import { seedAppDatabase } from './fixtures/seededDatabase';
import { openTab } from './helpers';

// Data kept after signing out belongs to one account and must never reach another.

const OWNER = 'first@example.com';
const OTHER = 'second@example.com';

async function signedOutDeviceWithData(page: Page, email: string | null): Promise<string[]> {
  const uploads: string[] = [];
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.google = { accounts: { oauth2: {
        initTokenClient: (cfg) => { const c = { callback: cfg.callback,
          requestAccessToken: () => setTimeout(() =>
            c.callback({ access_token: 'e2e-token', expires_in: 3600 })) };
          return c; },
        revoke: (_t, cb) => cb && cb() } } };`,
    }),
  );
  await page.route('https://www.googleapis.com/**', (route) => {
    const url = route.request().url();
    if (url.includes('/about')) {
      return email
        ? route.fulfill({ json: { user: { emailAddress: email } } })
        : route.fulfill({ status: 403, body: 'no' });
    }
    if (url.includes('/upload/')) uploads.push(url);
    if (url.includes('/drive/v3/files?')) return route.fulfill({ json: { files: [] } });
    return route.fulfill({ json: { id: 'file-e2e', modifiedTime: new Date().toISOString() } });
  });
  await seedAppDatabase(page, 'portfolio');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await page.evaluate((owner) => localStorage.setItem('gowner', owner), OWNER);
  return uploads;
}

async function markUnsent(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
    engine.markLocalChange();
    engine.cancelPendingUpload();
    await engine.hasPendingLocalChanges();
  });
}

const storedRows = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).length;
  });

const signIn = (page: Page) =>
  page.locator('#btn-signin-screen:visible, #btn-signin-global:visible').first().click();

test.describe('signing in with another account', () => {
  test('removes the first account data when nothing is waiting to sync', async ({ page }) => {
    const uploads = await signedOutDeviceWithData(page, OTHER);
    await signIn(page);

    await expect(page.locator('.toast')).toContainText(`Removed the data of ${OWNER}`);
    await expect.poll(() => storedRows(page)).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('gowner'))).toBe(OTHER);
    expect(uploads).toEqual([]);
  });

  test('asks first when changes would be lost, and Cancel keeps everything', async ({ page }) => {
    const uploads = await signedOutDeviceWithData(page, OTHER);
    await markUnsent(page);
    await page.evaluate(() => localStorage.removeItem('ggranted'));
    await signIn(page);

    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText(OWNER);
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(dialog).toHaveCount(0);
    expect(await storedRows(page)).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('gowner'))).toBe(OWNER);
    expect(await page.evaluate(() => localStorage.getItem('gtoken'))).toBeNull();
    expect(uploads).toEqual([]);
  });

  test('removes the waiting changes once confirmed, without uploading them', async ({ page }) => {
    const uploads = await signedOutDeviceWithData(page, OTHER);
    await markUnsent(page);
    await signIn(page);
    await page.getByRole('button', { name: 'Remove and continue' }).click();

    await expect(page.locator('.toast')).toContainText(`Removed the data of ${OWNER}`);
    await expect.poll(() => storedRows(page)).toBe(0);
    expect(uploads).toEqual([]);
  });

  test('exports the waiting data even when the start-up cache is gone', async ({ page }) => {
    await signedOutDeviceWithData(page, OTHER);
    await markUnsent(page);
    await page.evaluate(async () => {
      const { load } = (window as unknown as E2EWindow).__wtE2E;
      const cache = await load<typeof import('../../src/cache/db')>('/src/cache/db.ts');
      localStorage.removeItem('ggranted');
      await cache.clearCache();
    });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
    await signIn(page);

    const download = page.waitForEvent('download');
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: /export/i })
      .click();
    const backup = JSON.parse(await readFile((await (await download).path())!, 'utf8'));
    expect(backup.data.transactions).toHaveLength(1);
  });

  test('keeps the data when the same account returns', async ({ page }) => {
    await signedOutDeviceWithData(page, OWNER);
    await signIn(page);

    await openTab(page, 'tab-log');
    await expect(page.locator('#sync-status')).not.toContainText('Not connected');
    expect(await storedRows(page)).toBe(1);
  });

  test('does not connect when the account cannot be checked', async ({ page }) => {
    const uploads = await signedOutDeviceWithData(page, null);
    await signIn(page);

    await expect(page.locator('#auth-status')).toContainText('Could not check');
    expect(await page.evaluate(() => localStorage.getItem('gtoken'))).toBeNull();
    expect(await storedRows(page)).toBe(1);
    expect(uploads).toEqual([]);
  });
});
