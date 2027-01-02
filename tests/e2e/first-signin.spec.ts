import type { E2EWindow } from './helpers';
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  addSnapshot,
  gotoApp,
  monthOffsetValue,
  openTab,
  preparePage,
  snapshotRow,
  waitForSyncIdle,
  isPointUpload,
} from './helpers';

// A new browser must load Drive data, never conflict with or overwrite it.

const MONTH = monthOffsetValue(-1);

interface CloudFile {
  data: Buffer;
  modifiedTime: string;
}

async function cloudDbWithSnapshot(browser: Browser): Promise<CloudFile> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await preparePage(page);
  let uploaded: CloudFile | null = null;
  await page.route('https://www.googleapis.com/upload/**', async (route) => {
    if (isPointUpload(route.request())) return route.fulfill({ json: { id: 'point' } });
    const body = route.request().postDataBuffer()!;
    const start = body.indexOf('SQLite format 3');
    const end = body.lastIndexOf(Buffer.from('\r\n--'));
    const modifiedTime = new Date().toISOString();
    uploaded = { data: body.subarray(start, end > start ? end : body.length), modifiedTime };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'file-e2e', modifiedTime }),
    });
  });
  await gotoApp(page);
  await addSnapshot(page, { month: MONTH, note: 'From Drive' });
  await expect.poll(() => uploaded, { timeout: 20_000 }).not.toBeNull();
  await ctx.close();
  return uploaded!;
}

async function fakeGoogleSignIn(page: Page): Promise<void> {
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `window.google = { accounts: { oauth2: {
        initTokenClient: (cfg) => { const c = { callback: cfg.callback,
          requestAccessToken: () => setTimeout(() => {
            c.callback({ access_token: 'e2e-token', expires_in: 3600 });
            window.dispatchEvent(new Event('focus'));
          }) };
          return c; },
        revoke: (_t, cb) => cb && cb() } } };`,
    }),
  );
}

async function driveWith(page: Page, cloud: CloudFile): Promise<string[]> {
  const uploads: string[] = [];
  await page.route('https://www.googleapis.com/**', async (route) => {
    if (isPointUpload(route.request())) return route.fulfill({ json: { id: 'point' } });
    const url = route.request().url();
    const isList = url.includes('/drive/v3/files?');
    await new Promise((r) => setTimeout(r, isList ? 1000 : 100));
    if (url.includes('/upload/')) {
      uploads.push(url);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'file-e2e', modifiedTime: new Date().toISOString() }),
      });
    }
    if (url.includes('alt=media')) {
      return route.fulfill({ status: 200, contentType: 'application/x-sqlite3', body: cloud.data });
    }
    if (url.includes('/about')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            emailAddress: 'me@example.com',
            displayName: 'Ada Lovelace',
            photoLink: PHOTO,
          },
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        files: [{ id: 'file-e2e', name: 'wealth-tracker.db', modifiedTime: cloud.modifiedTime }],
      }),
    });
  });
  return uploads;
}

const PHOTO = 'https://lh3.googleusercontent.com/a/e2e-photo';

test.describe('first sign-in on a new browser', () => {
  let cloudDb: CloudFile;
  test.beforeAll(async ({ browser }) => {
    cloudDb = await cloudDbWithSnapshot(browser);
  });

  test('loads the data from Drive without a conflict', async ({ page }) => {
    await fakeGoogleSignIn(page);
    const uploads = await driveWith(page, cloudDb);
    await page.goto('/');
    await page.click('#btn-signin-screen');

    await openTab(page, 'tab-log');
    await expect(snapshotRow(page, MONTH)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#sync-status')).toContainText('Synced');
    await expect(page.locator('#sync-status')).not.toContainText('Choose a version');
    expect(uploads).toEqual([]);
  });

  test('shows the account photo, and keeps it greyed once the session is gone', async ({
    page,
  }) => {
    await fakeGoogleSignIn(page);
    await driveWith(page, cloudDb);
    await page.route(PHOTO, (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#2a8"/></svg>',
      }),
    );
    await page.goto('/');
    const button = page.locator('#btn-header-menu');
    await expect(button).toHaveAttribute('data-account', 'none');
    await page.click('#btn-signin-screen');
    await expect(button).toHaveAttribute('data-account', 'on');
    await expect(button.locator('img')).toHaveAttribute('src', PHOTO);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('gprofile')))
      .toContain('data:image/jpeg');

    await page.evaluate(() => localStorage.removeItem('gtoken'));
    await page.reload();
    await expect(button).toHaveAttribute('data-account', 'off');
    await expect(button.locator('img')).toHaveAttribute('src', /^data:image\/jpeg/);
  });

  test('finishing Google after Cancel does not leave the account connected', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ggranted', '1'));
    await page.route('https://accounts.google.com/**', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `window.google = { accounts: { oauth2: {
          initTokenClient: (cfg) => { const c = { callback: cfg.callback,
            requestAccessToken: () => { window.finishGoogle = () =>
              c.callback({ access_token: 'e2e-token', expires_in: 3600 }); } };
            return c; },
          revoke: (_t, cb) => cb && cb() } } };`,
      }),
    );
    await gotoApp(page);
    await page.click('#sync-status');
    await page.waitForFunction(() => 'finishGoogle' in window);
    await page.click('#signin-overlay .js-signin-cancel');
    await page.evaluate(() => (window as unknown as { finishGoogle(): void }).finishGoogle());

    await expect(page.locator('#sync-status')).toContainText('Not connected');
    expect(await page.evaluate(() => localStorage.getItem('gtoken'))).toBeNull();
  });

  test('with a token already present, boot sync loads Drive without a conflict', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'gtoken',
        JSON.stringify({ access_token: 'e2e-token', expires_at: Date.now() + 3_600_000 }),
      );
      localStorage.setItem('ggranted', '1');
    });
    await fakeGoogleSignIn(page);
    const uploads = await driveWith(page, cloudDb);
    await gotoApp(page);

    await openTab(page, 'tab-log');
    await expect(snapshotRow(page, MONTH)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#sync-status')).not.toContainText('Choose a version');
    expect(uploads).toEqual([]);
  });

  test('a browser set up before but with its local data wiped loads Drive on connect', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('ggranted', '1'));
    await fakeGoogleSignIn(page);
    const uploads = await driveWith(page, cloudDb);
    await gotoApp(page);
    await expect(page.locator('#sync-status')).toContainText('Not connected');

    await page.click('#sync-status');
    await openTab(page, 'tab-log');
    await expect(snapshotRow(page, MONTH)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#sync-status')).toContainText('Synced');
    await expect(page.locator('.conflict-overlay')).toHaveCount(0);
    expect(uploads).toEqual([]);
  });

  test('a snapshot saved on that browser before connecting is kept alongside Drive', async ({
    page,
  }) => {
    const LOCAL_MONTH = monthOffsetValue(-2);
    await page.addInitScript(() => localStorage.setItem('ggranted', '1'));
    await fakeGoogleSignIn(page);
    const uploads = await driveWith(page, cloudDb);
    await gotoApp(page);
    await addSnapshot(page, { month: LOCAL_MONTH, note: 'Saved before connecting' });

    await openTab(page, 'tab-log');
    await expect(snapshotRow(page, MONTH)).toHaveCount(1, { timeout: 15_000 });
    await expect(snapshotRow(page, LOCAL_MONTH)).toHaveCount(1);
    await expect(page.locator('.conflict-overlay')).toHaveCount(0);
    await expect.poll(() => uploads.length, { timeout: 15_000 }).toBeGreaterThan(0);
  });

  test('an empty new browser rejects legacy cloud history without uploading over it', async ({
    browser,
    page,
  }) => {
    const seed = await browser.newContext();
    const seedPage = await seed.newPage();
    await preparePage(seedPage);
    await gotoApp(seedPage);
    await waitForSyncIdle(seedPage);
    const binary = await seedPage.evaluate(async (month) => {
      const modulePath = '/src/db/index.ts';
      const db: typeof import('../../src/db') = await (window as unknown as E2EWindow).__wtE2E.load<
        typeof import('../../src/db')
      >(modulePath);
      await db.restoreAllData({
        accounts: [
          {
            id: 'broker',
            label: 'Legacy broker',
            moneyType: 'investment',
            isPrimaryInvestment: true,
          },
        ],
        holdings: [],
        settings: {},
        transactions: [],
        snapshots: [],
      });
      (await db.getDb()).run('INSERT INTO snapshots (date, values_json) VALUES (?, ?)', [
        month,
        JSON.stringify({ broker: 1000, etf_IE00B4L5Y983: 1000 }),
      ]);
      return Array.from(db.exportDb()!);
    }, MONTH);
    await seed.close();
    await page.addInitScript(() => {
      localStorage.setItem(
        'gtoken',
        JSON.stringify({
          access_token: 'e2e-token',
          expires_at: Date.now() + 3_600_000,
        }),
      );
      localStorage.setItem('ggranted', '1');
    });
    await fakeGoogleSignIn(page);
    const uploads = await driveWith(page, {
      data: Buffer.from(binary),
      modifiedTime: new Date().toISOString(),
    });
    await gotoApp(page);
    await openTab(page, 'tab-log');
    await expect(page.locator('#sync-status')).toContainText('Sync failed', { timeout: 15_000 });
    await expect(page.locator('#sync-status')).toHaveAttribute(
      'title',
      /legacy holding valuations are no longer supported/,
    );
    await expect(snapshotRow(page, MONTH)).toHaveCount(0);
    expect(uploads).toEqual([]);
  });
});
