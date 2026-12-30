import type { E2EWindow } from './helpers';
import { expect, test, type Page } from '@playwright/test';
import { isPointUpload, preparePage, gotoApp, waitForSyncIdle } from './helpers';

const SYNCED = '2026-01-01T00:00:00.000Z';
const NEWER = '2026-01-03T00:00:00.000Z';

type Values = Record<string, number>;

/** This device and Drive each change the synced copy of one November snapshot. */
async function setup(
  page: Page,
  local: Values,
  cloud: Values,
  { newerCloud = false, copyVersion = SYNCED } = {},
) {
  await preparePage(page);
  const drive = { data: [] as number[], version: SYNCED, uploads: 0 };
  await page.route('https://www.googleapis.com/**', async (route) => {
    if (isPointUpload(route.request())) return route.fulfill({ json: { id: 'point' } });
    const url = route.request().url();
    if (url.includes('/upload/drive/')) {
      drive.uploads++;
      drive.version = new Date().toISOString();
      await route.fulfill({ json: { id: 'fixture', modifiedTime: drive.version } });
    } else if (url.includes('/about')) {
      await route.fulfill({ json: { user: { emailAddress: 'first@example.com' } } });
    } else if (url.includes('alt=media')) {
      await route.fulfill({ body: Buffer.from(drive.data) });
    } else {
      const file = { id: 'fixture', name: 'wealth-tracker.db', modifiedTime: drive.version };
      await route.fulfill({ json: { files: [file] } });
    }
  });
  await gotoApp(page);
  await waitForSyncIdle(page);
  drive.data = await page.evaluate(
    async ({ local, cloud, synced, newerCloud, copyVersion }) => {
      const load = (window as unknown as E2EWindow).__wtE2E.load;
      const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
      const connection =
        await load<typeof import('../../src/db/connection')>('/src/db/connection.ts');
      const meta = await load<typeof import('../../src/db/repositories/meta')>(
        '/src/db/repositories/meta.ts',
      );
      engine.cancelPendingUpload();

      const db = await connection.openCopy(await connection.buildEmptyDb(''));
      for (const [id, label] of [
        ['cash', 'Fictional current account'],
        ['save', 'Fictional savings'],
      ]) {
        db.run(
          `INSERT INTO accounts (id, money_type, institution, country, "group", label, color,
             is_primary_investment, "order", annual_return_pct, contrib_amount, contrib_interval,
             locked, locked_until, extra_contrib, currency, closed_periods_json)
           VALUES (?, 'cash', 'Bank', 'DE', 'g', ?, '#2f6f4e', 0, 0, 0, 0, 'monthly', 0, '', 0,
             'EUR', '[]')`,
          [id, label],
        );
      }
      const write = (values: Record<string, number>) =>
        db.run("INSERT OR REPLACE INTO snapshots VALUES ('2026-11-01', ?, '')", [
          JSON.stringify(values),
        ]);
      const start = { cash: 1000, save: 2000 };
      write(start);
      const base = db.export();
      write({ ...start, ...cloud });
      const version = db.exec("SELECT value FROM meta WHERE key = 'schema_version'")[0];
      const setVersion = (value: unknown) =>
        db.run("UPDATE meta SET value = ? WHERE key = 'schema_version'", [String(value)]);
      if (newerCloud) setVersion(999);
      const onDrive = db.export();
      setVersion(version.values[0][0]);
      write({ ...start, ...local });
      const onDevice = db.export();
      db.close();

      await connection.importDb(onDevice, { preserveLocalTransactions: false });
      await connection.saveSyncedCopy(base, copyVersion);
      await meta.setDriveVersion(synced);
      await meta.setLastSyncTimestamp(synced);
      await meta.setLastLocalChangeTimestamp('2026-01-02T00:00:00.000Z');
      await meta.setUnsyncedFlag(true);
      await engine.loadPendingState();
      return Array.from(onDrive);
    },
    { local, cloud, synced: SYNCED, newerCloud, copyVersion },
  );
  return drive;
}

async function pull(page: Page) {
  await page.evaluate(async () => {
    const load = (window as unknown as E2EWindow).__wtE2E.load;
    const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
    try {
      await engine.pullFromCloud();
    } catch (error) {
      if (!(error instanceof engine.SyncConflictError)) throw error;
    }
  });
}

async function values(page: Page) {
  return page.evaluate(async () => {
    const load = (window as unknown as E2EWindow).__wtE2E.load;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadSnapshots())[0];
  });
}

test('changes to different values are combined without a dialog', async ({ page }) => {
  const drive = await setup(page, { cash: 1500 }, { save: 2500 });
  drive.version = NEWER;
  await pull(page);
  await expect.poll(() => values(page)).toMatchObject({ cash: 1500, save: 2500 });
  await expect(page.locator('.review-overlay, .conflict-overlay')).toHaveCount(0);
  expect(drive.uploads).toBe(1);
});

test('values changed on both sides are chosen one by one', async ({ page }) => {
  const drive = await setup(page, { cash: 1500, save: 2200 }, { cash: 1700, save: 2400 });
  drive.version = NEWER;
  await pull(page);
  const dialog = page.locator('.review-overlay');
  await expect(dialog).toContainText('2 values differ');
  const apply = dialog.locator('.js-review-apply');
  await expect(apply).toBeDisabled();

  await dialog.locator('.js-keep-all[data-side="cloud"]').click();
  await expect(apply).toBeEnabled();
  await dialog.locator('.review-value[data-index="0"][data-side="local"]').click();
  await expect(dialog.locator('.js-keep-all[data-side="cloud"]')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await apply.click();

  await expect(dialog).toHaveCount(0);
  await expect.poll(() => values(page)).toMatchObject({ cash: 1500, save: 2400 });
  await expect.poll(() => drive.uploads).toBe(1);
});

test('an expired sign-in is renewed when applying', async ({ page }) => {
  const drive = await setup(page, { cash: 1500 }, { cash: 1700 });
  // A returning session starts from cached data, which takes the background sync path.
  await page.evaluate(async () => {
    const load = (window as unknown as E2EWindow).__wtE2E.load;
    const cache = await load<typeof import('../../src/cache/db')>('/src/cache/db.ts');
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    await cache.setCachedConfig({ accounts: [], holdings: [], settings: {} });
    await cache.setCachedSnapshots(await db.loadSnapshots());
    await cache.setCachedTransactions([]);
  });
  drive.version = NEWER;
  await page.reload();
  const dialog = page.locator('.review-overlay');
  await dialog.locator('.js-keep-all[data-side="local"]').click();
  await page.evaluate(async () => {
    const load = (window as unknown as E2EWindow).__wtE2E.load;
    const auth = await load<typeof import('../../src/auth/google')>('/src/auth/google.ts');
    auth.dropToken();
    Object.assign(window, {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: (cfg: { callback: (r: object) => void }) => {
              const client = {
                callback: cfg.callback,
                requestAccessToken: () =>
                  setTimeout(() => client.callback({ access_token: 'new', expires_in: 3600 })),
              };
              return client;
            },
            revoke: () => {},
          },
        },
      },
    });
  });
  await dialog.locator('.js-review-apply').click();

  await expect.poll(() => drive.uploads).toBe(1);
  await expect(page.locator('.review-overlay, .conflict-overlay')).toHaveCount(0);
  expect(await values(page)).toMatchObject({ cash: 1500 });
});

test('leaving the choice for later changes nothing', async ({ page }) => {
  const drive = await setup(page, { cash: 1500 }, { cash: 1700 });
  drive.version = NEWER;
  await pull(page);
  await page.locator('.js-review-later').click();
  await expect(page.locator('.review-overlay')).toHaveCount(0);
  expect(await values(page)).toMatchObject({ cash: 1500 });
  expect(drive.uploads).toBe(0);
});

test('an older app cannot replace newer data in Drive', async ({ page }) => {
  // No matching synced copy, so only the two whole copies are offered.
  const drive = await setup(
    page,
    { cash: 1500 },
    { cash: 1700 },
    { newerCloud: true, copyVersion: 'older' },
  );
  drive.version = NEWER;
  await pull(page);
  await page.evaluate(async () => {
    const load = (window as unknown as E2EWindow).__wtE2E.load;
    const app = await load<typeof import('../../src/app/restore')>('/src/app/restore.ts');
    void app.openSyncConflictResolver();
  });
  await page.click('.js-conflict-keep-local');
  await page.click('.js-conflict-ok');
  await page.click('.js-confirm-ok');

  await expect(page.locator('.toast')).toContainText('needs a newer app version');
  expect(drive.uploads).toBe(0);
  expect(await values(page)).toMatchObject({ cash: 1500 });
});

test('waiting changes are listed from the account menu or sidebar', async ({ page }) => {
  await setup(page, { cash: 1500 }, {});
  const side = page.locator('#btn-side-changes');
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  if (!(await side.isVisible())) {
    await page.click('#btn-header-menu');
    await page.click('#btn-changes-card');
  } else {
    await side.click();
  }
  const dialog = page.locator('.pending-overlay');
  await expect(dialog).toContainText('1 change waiting');
  await expect(dialog).toContainText('Fictional current account');
  await expect(dialog.locator('s')).toContainText('1.000');
  await expect(dialog.locator('b')).toContainText('1.500');
  await dialog.locator('.js-pending-close').click();
  await expect(dialog).toHaveCount(0);
});

for (const [when, offline] of [
  ['offline', true],
  ['with Drive unreachable', false],
] as const) {
  test(`waiting changes are still known after a reload ${when}`, async ({ page }) => {
    await setup(page, { cash: 1500 }, {});
    // Only a start from the cache skips reading the database.
    await page.evaluate(async () => {
      const load = (window as unknown as E2EWindow).__wtE2E.load;
      const cache = await load<typeof import('../../src/cache/db')>('/src/cache/db.ts');
      await cache.setCachedConfig({ accounts: [], holdings: [], settings: {} });
      await cache.setCachedSnapshots([]);
      await cache.setCachedTransactions([]);
    });
    if (offline) {
      await page.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }),
      );
    } else {
      await page.route('https://www.googleapis.com/**', (route) => route.abort());
    }
    await page.reload();

    await page.click('#btn-side-changes');
    await expect(page.locator('.pending-overlay')).toContainText('1 change waiting');
  });
}
