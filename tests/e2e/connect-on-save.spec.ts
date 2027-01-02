import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  addAccount,
  addGoal,
  addManualTransaction,
  addSnapshot,
  ensureCardExpanded,
  expectToast,
  gotoApp,
  isPointUpload,
  monthOffsetValue,
  openTab,
  openTransactionDialog,
  preparePage,
  saveSettings,
  txRow,
  waitForSynced,
  snapshotRow,
  type E2EWindow,
} from './helpers';

// Signed in before but not connected: Google is asked only when something is saved.

type Popup = 'ok' | 'closed';
interface GisWindow extends Window {
  __asked: number;
  __popup: Popup;
}

function sharedDrive() {
  return { bytes: null as Buffer | null, version: '', email: 'owner@example.com' };
}

async function openDevice(browser: Browser, drive: ReturnType<typeof sharedDrive>) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await preparePage(page);
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.__asked ??= 0; window.__popup ??= 'ok';
      window.google = { accounts: { oauth2: {
        initTokenClient: (cfg) => { const c = { callback: cfg.callback,
          requestAccessToken: () => { window.__asked++; setTimeout(() =>
            window.__popup === 'closed'
              ? cfg.error_callback({ type: 'popup_closed' })
              : c.callback({ access_token: 'e2e-token', expires_in: 3600 }), 50); } };
          return c; },
        revoke: (_t, cb) => cb && cb() } } };`,
    }),
  );
  await page.route('https://www.googleapis.com/**', async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.includes('/about')) {
      await route.fulfill({ json: { user: { emailAddress: drive.email } } });
    } else if (isPointUpload(request)) {
      await route.fulfill({ json: { id: 'point' } });
    } else if (url.includes('/upload/')) {
      let body = request.postDataBuffer()!;
      if (request.method() === 'POST') {
        body = body.subarray(body.indexOf('SQLite format 3'), body.lastIndexOf('\r\n--'));
      }
      drive.bytes = body;
      drive.version = new Date().toISOString();
      await route.fulfill({ json: { id: 'shared', modifiedTime: drive.version } });
    } else if (url.includes('alt=media')) {
      await route.fulfill({ body: drive.bytes! });
    } else {
      const file = { id: 'shared', name: 'wealth-tracker.db', modifiedTime: drive.version };
      await route.fulfill({ json: { files: drive.bytes ? [file] : [] } });
    }
  });
  await gotoApp(page);
  await waitForSynced(page);
  return { context, page };
}

/** Stands for the hour-long Google token running out. */
const expire = (page: Page, popup: Popup = 'ok') =>
  page.evaluate(async (next) => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const auth = await load<typeof import('../../src/auth/google')>('/src/auth/google.ts');
    auth.dropToken();
    (window as unknown as GisWindow).__popup = next;
  }, popup);

const asked = (page: Page) => page.evaluate(() => (window as unknown as GisWindow).__asked ?? 0);
const answer = (page: Page, popup: Popup) =>
  page.evaluate((next) => ((window as unknown as GisWindow).__popup = next), popup);

const stored = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return {
      txs: (await db.loadTransactions()).map((tx) => [tx.amount, tx.tax, tx.note]),
      snaps: (await db.loadSnapshots()).map((s) => s.notes),
    };
  });

/** The closed popup answers late, so wait for the attempt to end before changing the answer. */
async function signInEnded(page: Page, attempts: number) {
  await expect.poll(() => asked(page)).toBe(attempts);
  await expect(page.locator('#signin-overlay')).toHaveCount(0);
}

const month = monthOffsetValue(-2);
const date = `${month}-10`;

async function fillTransaction(page: Page, note: string) {
  await openTab(page, 'tab-log');
  await openTransactionDialog(page);
  await page.fill('#txd-date', date);
  await page.selectOption('#txd-type', 'INTEREST');
  await page.fill('#txd-amount', '10');
  await page.fill('#txd-note', note);
}

/** Opens the one stored transaction for editing and returns once the form shows. */
async function openEdit(page: Page) {
  await openTab(page, 'tab-log');
  await page.click('[data-logview="transactions"]');
  await page.locator('#tx-ledger-list .js-edit-tx:visible').first().click();
  await expect(page.locator('#txd-amount')).toBeVisible();
}

async function saveEdit(page: Page) {
  await page.click('.js-txd-submit');
}

async function twoDevices(browser: Browser) {
  const drive = sharedDrive();
  const first = await openDevice(browser, drive);
  await addManualTransaction(first.page, { date, amount: '10', note: 'start' });
  await waitForSynced(first.page);
  const second = await openDevice(browser, drive);
  return { drive, first, second };
}

async function editElsewhere(page: Page, fields: { amount?: string; note?: string }) {
  await openEdit(page);
  if (fields.amount) await page.fill('#txd-amount', fields.amount);
  if (fields.note) await page.fill('#txd-note', fields.note);
  await saveEdit(page);
  await expect(page.locator('.tx-dialog-overlay')).toHaveCount(0);
  await waitForSynced(page);
}

test('opening and typing never ask; saving does', async ({ browser }) => {
  const { context, page } = await openDevice(browser, sharedDrive());
  await expire(page);
  await fillTransaction(page, 'later');
  expect(await asked(page)).toBe(0);

  await page.click('.js-txd-submit');
  await expect(page.locator('.tx-dialog-overlay')).toHaveCount(0);
  expect(await asked(page)).toBe(1);
  expect((await stored(page)).txs).toHaveLength(1);
  await context.close();
});

test('a closed popup keeps the input and saves nothing, every time', async ({ browser }) => {
  const { context, page } = await openDevice(browser, sharedDrive());
  await expire(page, 'closed');
  await fillTransaction(page, 'kept');

  for (const attempt of [1, 2]) {
    await page.click('.js-txd-submit');
    await expect.poll(() => asked(page)).toBe(attempt);
    await expect(page.locator('.js-txd-submit')).toBeEnabled();
    await expect(page.locator('#txd-note')).toHaveValue('kept');
    expect((await stored(page)).txs).toEqual([]);
  }

  await answer(page, 'ok');
  await page.click('.js-txd-submit');
  await expect(page.locator('.tx-dialog-overlay')).toHaveCount(0);
  expect((await stored(page)).txs).toHaveLength(1);
  await context.close();
});

test('another Google account is refused and nothing is lost', async ({ browser }) => {
  const drive = sharedDrive();
  const { context, page } = await openDevice(browser, drive);
  await expire(page);
  await page.evaluate(() => localStorage.setItem('gowner', 'owner@example.com'));
  drive.email = 'someone-else@example.com';
  await fillTransaction(page, 'mine');
  await page.click('.js-txd-submit');

  await expect(page.locator('.toast').filter({ hasText: 'owner@example.com' })).toBeVisible();
  await expect(page.locator('#txd-note')).toHaveValue('mine');
  expect((await stored(page)).txs).toEqual([]);
  await context.close();
});

test('a change to another field made elsewhere is combined', async ({ browser }) => {
  const { first, second } = await twoDevices(browser);
  await expire(second.page);
  await openEdit(second.page);
  await second.page.fill('#txd-note', 'from second');
  await editElsewhere(first.page, { amount: '25' });

  await saveEdit(second.page);
  await expect(second.page.locator('.tx-dialog-overlay')).toHaveCount(0);
  await expect(second.page.locator('.review-overlay')).toHaveCount(0);
  expect((await stored(second.page)).txs).toEqual([[25, expect.anything(), 'from second']]);
  await first.context.close();
  await second.context.close();
});

test('the same field changed elsewhere is asked, and cancel saves nothing', async ({ browser }) => {
  const { first, second } = await twoDevices(browser);
  await expire(second.page);
  await openEdit(second.page);
  await second.page.fill('#txd-amount', '30');
  await editElsewhere(first.page, { amount: '25' });

  await saveEdit(second.page);
  await expect(second.page.locator('.review-overlay')).toBeVisible();
  await second.page.click('.js-review-later');
  await expect(second.page.locator('#txd-amount')).toHaveValue('30');
  expect((await stored(second.page)).txs).toEqual([[25, expect.anything(), 'start']]);

  await saveEdit(second.page);
  await second.page.locator('.review-value[data-side="local"]').click();
  await second.page.click('.js-review-apply');
  await expect(second.page.locator('.tx-dialog-overlay')).toHaveCount(0);
  expect((await stored(second.page)).txs).toEqual([[30, expect.anything(), 'start']]);
  await first.context.close();
  await second.context.close();
});

test('a delete stops when the entry changed elsewhere', async ({ browser }) => {
  const { first, second } = await twoDevices(browser);
  await expire(second.page);
  await openTab(second.page, 'tab-log');
  await second.page.click('[data-logview="transactions"]');
  await second.page.locator('#tx-ledger-list .js-del-tx:visible').first().click();
  await expect(second.page.getByRole('alertdialog')).toBeVisible();
  expect(await asked(second.page)).toBe(0);
  await editElsewhere(first.page, { amount: '25' });

  await second.page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => asked(second.page)).toBe(1);
  await expect(txRow(second.page, '25')).toBeVisible();
  expect((await stored(second.page)).txs).toHaveLength(1);
  await first.context.close();
  await second.context.close();
});

test('a snapshot opens without asking and keeps its input when sign-in is closed', async ({
  browser,
}) => {
  const { context, page } = await openDevice(browser, sharedDrive());
  await addSnapshot(page, { month, note: 'start' });
  await waitForSynced(page);
  await expire(page, 'closed');

  await openTab(page, 'tab-log');
  await page.click('#btn-add-snap');
  await page.fill('#snapd-date', month);
  await page.fill('#snapd-notes', 'typed');
  expect(await asked(page)).toBe(0);
  await page.click('.js-snapd-submit');
  await expect(page.locator('.snapd-review')).toBeVisible();
  await page.click('.js-snapd-submit');

  await signInEnded(page, 1);
  await expect(page.locator('.snap-dialog-overlay')).toBeVisible();
  expect((await stored(page)).snaps).toEqual(['start']);
  await answer(page, 'ok');
  await expect(page.locator('.js-snapd-submit')).toBeEnabled();
  await page.click('.js-snapd-submit');
  await expect(page.locator('.snap-dialog-overlay')).toHaveCount(0);
  expect((await stored(page)).snaps).toEqual(['typed']);
  await context.close();
});

test('a value for an account removed elsewhere is not saved', async ({ browser }) => {
  const drive = sharedDrive();
  const first = await openDevice(browser, drive);
  await addAccount(first.page, { label: 'Keep' });
  await addAccount(first.page, { label: 'Gone' });
  await waitForSynced(first.page);
  const second = await openDevice(browser, drive);
  await expire(second.page);
  await openTab(second.page, 'tab-log');
  await second.page.click('#btn-add-snap');
  await second.page.fill('#snapd-date', month);
  await second.page.getByLabel(/^Keep \(/).fill('100');
  await second.page.getByLabel(/^Gone \(/).fill('555');

  await openTab(first.page, 'tab-settings');
  await ensureCardExpanded(first.page, 'settings-card-accounts');
  await first.page.locator('.js-del-acct:visible').last().click();
  await saveSettings(first.page, 'accts', 'Accounts saved');
  await waitForSynced(first.page);

  await second.page.click('.js-snapd-submit');
  await second.page.click('.js-snapd-submit');
  await expect.poll(() => asked(second.page)).toBe(1);
  await expect(second.page.locator('.js-snapd-submit')).toBeEnabled();
  expect((await stored(second.page)).snaps).toEqual([]);
  await first.context.close();
  await second.context.close();
});

test('a settings draft needs no connection until Save, then combines', async ({ browser }) => {
  const drive = sharedDrive();
  const first = await openDevice(browser, drive);
  await addGoal(first.page, { label: 'Start', targetNetWorth: '100' });
  await waitForSynced(first.page);
  const second = await openDevice(browser, drive);
  await expire(second.page, 'closed');

  await openTab(second.page, 'tab-settings');
  await ensureCardExpanded(second.page, 'settings-card-goal');
  await second.page.click('#btn-add-goal');
  await second.page.fill('#goald-label', 'Second');
  await second.page.fill('#goald-target', '200');
  await second.page.click('.js-goald-submit');
  expect(await asked(second.page)).toBe(0);
  await addGoal(first.page, { label: 'First', targetNetWorth: '300' });
  await waitForSynced(first.page);

  await second.page.click('#btn-save-goal');
  await signInEnded(second.page, 1);
  await expect(
    second.page.locator('.toast').filter({ hasText: 'nothing was saved' }),
  ).toBeVisible();
  await expect(second.page.locator('#btn-save-goal')).toBeEnabled();
  await expect(second.page.locator('#settings-goals-tbl')).toContainText('Second');

  await answer(second.page, 'ok');
  await openTab(second.page, 'tab-settings');
  await second.page.click('#btn-save-goal');
  await expectToast(second.page, 'goal-msg', 'Goals saved');
  for (const label of ['Start', 'First', 'Second']) {
    await expect(second.page.locator('#settings-goals-tbl')).toContainText(label);
  }
  await first.context.close();
  await second.context.close();
});

async function openResync(browser: Browser) {
  const device = await openDevice(browser, sharedDrive());
  await addSnapshot(device.page, { month, note: 'Kept' });
  await waitForSynced(device.page);
  await openTab(device.page, 'tab-settings');
  await ensureCardExpanded(device.page, 'settings-card-cache');
  return device;
}

test('resync with an expired sign-in connects first, without waiting on itself', async ({
  browser,
}) => {
  const { context, page } = await openResync(browser);
  await expire(page);

  await page.click('#btn-force-resync');

  await expectToast(page, 'resync-msg', 'Full resync complete');
  expect(await asked(page)).toBe(1);
  await context.close();
});

test('resync with a closed sign-in reports no success', async ({ browser }) => {
  const { context, page } = await openResync(browser);
  await expire(page, 'closed');

  await page.click('#btn-force-resync');
  await signInEnded(page, 1);

  await expectToast(page, 'settings-connect-msg', 'nothing was synced');
  await expect(page.locator('.toast[data-source="resync-msg"]')).toHaveCount(0);
  await context.close();
});

test('a failed resync says so and keeps the data on screen', async ({ browser }) => {
  const { context, page } = await openResync(browser);
  await page.route('https://www.googleapis.com/**', (route) => route.abort());

  await page.click('#btn-force-resync');

  await expect(page.locator('.toast[data-source="resync-msg"] .toast-text')).toContainText(
    'Resync failed',
    { timeout: 45_000 },
  );
  await openTab(page, 'tab-log');
  await page.click('[data-logview="snapshots"]');
  await expect(snapshotRow(page, month)).toHaveCount(1);
  await context.close();
});

test('resync with another Google account is refused in its own words', async ({ browser }) => {
  const drive = sharedDrive();
  const { context, page } = await openDevice(browser, drive);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-cache');
  await page.evaluate(() => localStorage.setItem('gowner', 'owner@example.com'));
  drive.email = 'other@example.com';
  await expire(page);

  await page.click('#btn-force-resync');
  await signInEnded(page, 1);

  await expectToast(page, 'sync', 'Sign in as owner@example.com to sync. Nothing was synced.');
  await expect(page.locator('.toast[data-source="resync-msg"]')).toHaveCount(0);
  await context.close();
});
