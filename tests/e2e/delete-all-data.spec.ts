import { expect, test, type Browser, type Page } from '@playwright/test';
import { fakeDrive } from './fixtures/fakeDrive';
import {
  addAccount,
  ensureCardExpanded,
  gotoApp,
  importCsvFixture,
  openCsvImportPreview,
  openTab,
  waitForSynced,
  type E2EWindow,
} from './helpers';

const transactionCount = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).length;
  });

async function openDevice(browser: Browser, connect: ReturnType<typeof fakeDrive>) {
  const context = await browser.newContext();
  await connect(context);
  const page = await context.newPage();
  await gotoApp(page);
  await page.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(page);
  return page;
}

async function reload(page: Page) {
  await page.reload();
  await page.waitForFunction(() => '__wtE2E' in window);
}

async function startDelete(page: Page) {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-reset');
  await page.click('#btn-delete-all');
  await page.click('.js-delete-ok');
}

async function deleteAll(page: Page) {
  await startDelete(page);
  await page.click('.js-confirm-ok');
  await expect(page.locator('.toast-text').last()).toContainText('All data deleted.');
  await waitForSynced(page);
}

/** A change the device keeps to itself, as if it had been offline. */
const changeWithoutSync = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
    await db.setSetting('monthly_contrib_budget', '500');
    engine.markLocalChange();
    await new Promise((resolve) => setTimeout(resolve, 500));
  });

test('cancelling either step keeps the data', async ({ browser }) => {
  const page = await openDevice(browser, fakeDrive());
  await importCsvFixture(page);
  await waitForSynced(page);
  const count = await transactionCount(page);

  await startDelete(page);
  await page.click('.js-confirm-cancel');
  await page.click('#btn-delete-all');
  await page.click('.js-delete-cancel');

  await expect(page.locator('.confirm-overlay, .delete-all-overlay')).toHaveCount(0);
  expect(await transactionCount(page)).toBe(count);
  await page.context().close();
});

test('deleting empties this device and the other one, also after a reload', async ({ browser }) => {
  const connect = fakeDrive();
  const laptop = await openDevice(browser, connect);
  await importCsvFixture(laptop);
  await waitForSynced(laptop);
  const phone = await openDevice(browser, connect);
  expect(await transactionCount(phone)).toBeGreaterThan(0);

  await deleteAll(laptop);
  expect(await transactionCount(laptop)).toBe(0);
  await reload(phone);
  await expect.poll(() => transactionCount(phone)).toBe(0);
  await waitForSynced(phone);
  await reload(laptop);
  await waitForSynced(laptop);
  expect(await transactionCount(laptop)).toBe(0);

  await importCsvFixture(phone);
  await waitForSynced(phone);
  await reload(laptop);
  await expect.poll(() => transactionCount(laptop)).toBeGreaterThan(0);
  await laptop.context().close();
  await phone.context().close();
});

test('a failed upload leaves the data in place', async ({ browser }) => {
  const connect = fakeDrive();
  const page = await openDevice(browser, connect);
  await importCsvFixture(page);
  await waitForSynced(page);
  const count = await transactionCount(page);

  connect.failWrites = true;
  await startDelete(page);
  await page.click('.js-confirm-ok');

  await expect(
    page.locator('#reset-msg, .toast-text').filter({ hasText: 'Delete failed' }),
  ).not.toHaveCount(0);
  expect(await transactionCount(page)).toBe(count);
  await page.context().close();
});

for (const choice of ['delete', 'keep'] as const) {
  test(`a device with unsynced changes can ${choice} its data`, async ({ browser }) => {
    const connect = fakeDrive();
    const laptop = await openDevice(browser, connect);
    await importCsvFixture(laptop);
    await waitForSynced(laptop);
    const phone = await openDevice(browser, connect);
    await changeWithoutSync(phone);
    const count = await transactionCount(phone);
    await deleteAll(laptop);

    await reload(phone);
    await expect(phone.locator('.confirm-overlay')).toContainText(
      'Data was deleted on another device',
    );
    await phone.keyboard.press('Escape');
    await expect(phone.locator('.confirm-overlay, .delete-all-overlay')).toHaveCount(0);
    expect(await transactionCount(phone)).toBe(count);

    await phone.click('#sync-status');
    if (choice === 'delete') {
      await phone.click('.js-confirm-ok');
      await expect(phone.locator('.confirm-overlay')).toContainText('Delete everything?');
      await phone.click('.js-confirm-ok');
    } else {
      await phone.click('.js-confirm-cancel');
      await phone.click('.js-confirm-ok');
    }
    const expected = choice === 'delete' ? 0 : count;
    await expect.poll(() => transactionCount(phone)).toBe(expected);
    await waitForSynced(phone);
    await reload(laptop);
    await expect.poll(() => transactionCount(laptop)).toBe(expected);
    await laptop.context().close();
    await phone.context().close();
  });
}

test('a device that only changed settings is asked before it is wiped', async ({ browser }) => {
  const connect = fakeDrive();
  const laptop = await openDevice(browser, connect);
  await importCsvFixture(laptop);
  await waitForSynced(laptop);
  await deleteAll(laptop);
  const phone = await openDevice(browser, connect);
  await changeWithoutSync(phone);
  await importCsvFixture(laptop);
  await waitForSynced(laptop);
  await deleteAll(laptop);

  await reload(phone);

  await expect(phone.locator('.confirm-overlay')).toContainText(
    'Data was deleted on another device',
  );
  await laptop.context().close();
  await phone.context().close();
});

test('a delete whose response got lost still counts', async ({ browser }) => {
  const connect = fakeDrive();
  const page = await openDevice(browser, connect);
  await importCsvFixture(page);
  await waitForSynced(page);

  connect.dropResponses = true;
  await deleteAll(page);

  expect(await transactionCount(page)).toBe(0);
  await page.context().close();
});

for (const dialog of [false, true]) {
  const name = dialog ? 'a tab with an open dialog' : 'an earlier tab';
  test(`${name} comes back without the deleted data`, async ({ browser }) => {
    const page = await openDevice(browser, fakeDrive());
    await importCsvFixture(page);
    await waitForSynced(page);
    if (dialog) {
      await openTab(page, 'tab-log');
      await page.click('#btn-add-tx');
    }
    const other = await page.context().newPage();
    await gotoApp(other);
    await other.waitForFunction(() => '__wtE2E' in window);
    await waitForSynced(other);

    await deleteAll(other);
    await page.getByRole('button', { name: 'Use here' }).click();

    await expect.poll(() => transactionCount(page).catch(() => -1)).toBe(0);
    await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
    await page.context().close();
  });
}

test('an unsaved draft on another device does not bring deleted data back', async ({ browser }) => {
  const connect = fakeDrive();
  const laptop = await openDevice(browser, connect);
  await addAccount(laptop, { label: 'Base' });
  await waitForSynced(laptop);
  const phone = await openDevice(browser, connect);
  await openTab(phone, 'tab-settings');
  await ensureCardExpanded(phone, 'settings-card-accounts');
  await phone.click('#btn-add-acct');
  await phone.fill('#acctd-label', 'Draft');
  await phone.selectOption('#acctd-type', 'investment');
  await phone.click('.js-acctd-submit');
  await expect(phone.locator('#settings-accounts-tbl')).toContainText('Draft');

  await deleteAll(laptop);
  await phone.click('#sync-status');

  await expect(phone.locator('#settings-accounts-tbl')).not.toContainText('Base');
  await expect(phone.locator('.settings-dirty')).toHaveCount(0);
  await laptop.context().close();
  await phone.context().close();
});

for (const [name, open] of [
  [
    'snapshot dialog',
    async (page: Page) => {
      await openTab(page, 'tab-log');
      await page.click('#log-tab-snapshots');
      await page.click('#btn-add-snap');
    },
  ],
  [
    'transaction dialog',
    async (page: Page) => {
      await openTab(page, 'tab-log');
      await page.click('#btn-add-tx');
    },
  ],
  ['import preview', (page: Page) => openCsvImportPreview(page)],
] as const) {
  test(`a delete elsewhere closes an open ${name}`, async ({ browser }) => {
    const connect = fakeDrive();
    const laptop = await openDevice(browser, connect);
    await addAccount(laptop, { label: 'Base' });
    await waitForSynced(laptop);
    const phone = await openDevice(browser, connect);
    await open(phone);
    await expect(phone.locator('[aria-modal="true"]')).toBeVisible();

    await deleteAll(laptop);
    await phone.evaluate(() => window.dispatchEvent(new Event('online')));

    await expect(phone.locator('[aria-modal="true"]')).toHaveCount(0);
    await laptop.context().close();
    await phone.context().close();
  });
}
