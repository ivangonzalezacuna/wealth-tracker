import { expect, test, type Browser, type Page } from '@playwright/test';
import { fakeDrive } from './fixtures/fakeDrive';
import {
  ensureCardExpanded,
  expectToast,
  importCsvFixture,
  openDevice,
  openTab,
  reload,
  waitForSynced,
  type E2EWindow,
} from './helpers';

const transactionCount = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).length;
  });

const reasons = (drive: ReturnType<typeof fakeDrive>) => () =>
  drive
    .points()
    .map((point) => point.reason)
    .sort();

// The running month is not listed, so this makes the stored one a finished month.
const endMonth = (drive: ReturnType<typeof fakeDrive>) => {
  drive.points().find((point) => point.reason === 'month')!.month = '2026-01';
};

async function syncedDevice(browser: Browser) {
  const drive = fakeDrive();
  const page = await openDevice(browser, drive);
  await importCsvFixture(page);
  await waitForSynced(page);
  await expect.poll(reasons(drive)).toEqual(['month']);
  return { drive, page };
}

async function openBackupCard(page: Page): Promise<void> {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-backup');
}

async function bulkDelete(page: Page): Promise<void> {
  await openTab(page, 'tab-log');
  await waitForSynced(page);
  await page.click('#btn-start-del-txs');
  await page.click('#btn-tx-select-all');
  await page.click('#btn-del-txs');
  await page.click('.js-confirm-ok');
  await expect.poll(() => transactionCount(page)).toBe(0);
}

async function deleteEveryTransaction(page: Page): Promise<void> {
  await bulkDelete(page);
  await waitForSynced(page);
}

test('a bulk delete can be taken back from its restore point', async ({ browser }) => {
  const drive = fakeDrive();
  const page = await openDevice(browser, drive);
  await importCsvFixture(page);
  await waitForSynced(page);
  const count = await transactionCount(page);
  await expect.poll(reasons(drive)).toEqual(['month']);

  await deleteEveryTransaction(page);
  await expect.poll(reasons(drive)).toContain('transactions');

  await openBackupCard(page);
  await expect(page.locator('#restore-points .point-row', { hasText: 'Monthly' })).toHaveCount(0);
  const row = page.locator('#restore-points .point-row', {
    hasText: 'Before deleting transactions',
  });
  await expect(row).toContainText(`+${count} transaction`);
  await row.click();
  await page.click('.js-restore-ok');
  await expectToast(page, 'backup-msg', 'Restore complete.');
  await waitForSynced(page);
  expect(await transactionCount(page)).toBe(count);
  await openBackupCard(page);
  await expect(row).toContainText('same as now');
  expect(reasons(drive)()).toEqual(['month', 'transactions']);

  const phone = await openDevice(browser, drive);
  expect(await transactionCount(phone)).toBe(count);
  await page.context().close();
  await phone.context().close();
});

test('a point waits on the device while Drive refuses it', async ({ browser }) => {
  const { drive, page } = await syncedDevice(browser);

  drive.failWrites = true;
  await bulkDelete(page);
  expect(reasons(drive)()).toEqual(['month']);

  drive.failWrites = false;
  await reload(page);
  await expect.poll(reasons(drive)).toEqual(['month', 'transactions']);
  await page.context().close();
});

test('connecting fills the list without a reload', async ({ browser }) => {
  const { drive, page } = await syncedDevice(browser);

  endMonth(drive);
  // Open and saved first, so nothing is left to upload, which would redraw by itself.
  await openBackupCard(page);
  await waitForSynced(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('signed-out')) return;
    localStorage.removeItem('gtoken');
    Object.assign(window, {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: (config: { callback: (token: object) => void }) => {
              const client = {
                callback: config.callback,
                requestAccessToken: () =>
                  client.callback({ access_token: 'e2e-token', expires_in: 3600 }),
              };
              return client;
            },
          },
        },
      },
    });
  });
  await page.evaluate(() => sessionStorage.setItem('signed-out', '1'));
  await reload(page);
  await openBackupCard(page);
  await expect(page.getByText('Points in Google Drive show once')).toBeVisible();

  await page.getByRole('button', { name: /Select to connect/ }).click();
  await expect(page.locator('#restore-points .point-row')).toHaveCount(1);
  await page.context().close();
});

test('the points in the card are fetched before they are tapped', async ({ browser }) => {
  const { drive, page } = await syncedDevice(browser);

  endMonth(drive);
  const fetched = page.waitForResponse(/\/files\/point-\d+\?alt=media/);
  await openBackupCard(page);
  await fetched;
  await page.route(/\/files\/point-\d+\?alt=media/, (route) => route.abort());
  await page.locator('#restore-points .point-row').first().click();
  await expect(page.locator('.js-restore-ok')).toBeVisible();
  await page.context().close();
});

test('a redraw leaves the rows locked while a point opens', async ({ browser }) => {
  const { drive, page } = await syncedDevice(browser);

  endMonth(drive);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(/\/files\/point-\d+\?alt=media/, async (route) => {
    await held;
    await route.fallback();
  });
  await openBackupCard(page);
  const rows = page.locator('#restore-points .point-row');
  await rows.first().click();
  await expect(rows.first()).toContainText('Opening');

  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const points = await load<typeof import('../../src/sync/restorePoints')>(
      '/src/sync/restorePoints.ts',
    );
    await points.keepPoint('import');
  });
  await page.waitForTimeout(500);
  await expect(rows.first()).toContainText('Opening');
  await expect(rows.first()).toBeDisabled();

  answer();
  await page.click('.js-restore-cancel');
  // Drawn again once the point is closed, now with the one kept meanwhile.
  await expect(rows).toHaveCount(2);
  await page.context().close();
});

test('delete all data removes the restore points', async ({ browser }) => {
  const drive = fakeDrive();
  const page = await openDevice(browser, drive);
  await importCsvFixture(page);
  await waitForSynced(page);
  await deleteEveryTransaction(page);
  await expect.poll(() => drive.points().length).toBeGreaterThan(1);

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-reset');
  await page.click('#btn-delete-all');
  await page.click('.js-delete-ok');
  await page.click('.js-confirm-ok');
  await expect(page.locator('.toast-text').last()).toContainText('All data deleted.');

  await expect.poll(() => drive.points()).toEqual([]);
  await page.context().close();
});
