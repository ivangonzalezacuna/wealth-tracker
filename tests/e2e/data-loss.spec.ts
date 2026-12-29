import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { fakeDrive } from './fixtures/fakeDrive';
import {
  addManualTransaction,
  dayOffsetValue,
  ensureCardExpanded,
  expectToast,
  gotoApp,
  openTab,
  waitForSynced,
  type E2EWindow,
} from './helpers';

const notes = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).map((tx) => tx.note).sort();
  });

async function openApp(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await gotoApp(page);
  await page.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(page);
  return page;
}

async function device(browser: Browser, connect: ReturnType<typeof fakeDrive>) {
  const context = await browser.newContext();
  await connect(context);
  return { context, page: await openApp(context) };
}

async function addEntry(page: Page, note: string): Promise<void> {
  await addManualTransaction(page, { date: dayOffsetValue(-2), amount: '10', note });
  await waitForSynced(page);
}

const takenOver = (page: Page) => page.getByRole('alertdialog', { name: 'Open in another window' });

test('two windows on one device keep both entries', async ({ browser }) => {
  const connect = fakeDrive();
  const { context, page: first } = await device(browser, connect);
  const second = await openApp(context);

  await expect(takenOver(first)).toBeVisible();
  await first.keyboard.press('Escape');
  await expect(takenOver(first)).toBeVisible();
  await addEntry(second, 'from second');

  await first.getByRole('button', { name: 'Use here' }).click();
  await first.waitForFunction(() => '__wtE2E' in window);
  await expect(takenOver(second)).toBeVisible();
  await expect(takenOver(first)).toHaveCount(0);
  await waitForSynced(first);
  await addEntry(first, 'from first');

  const phone = await device(browser, connect);
  expect(await notes(phone.page)).toEqual(['from first', 'from second']);
  await context.close();
  await phone.context.close();
});

test('a window that was taken over can no longer save', async ({ browser }) => {
  const { context, page: first } = await device(browser, fakeDrive());
  await addEntry(first, 'kept');
  const second = await openApp(context);
  await expect(takenOver(first)).toBeVisible();

  const failed = await first.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    const [tx] = await db.loadTransactions();
    return db.deleteTransaction(tx.rowId!).then(
      () => false,
      () => true,
    );
  });

  expect(failed).toBe(true);
  await second.reload();
  await second.waitForFunction(() => '__wtE2E' in window);
  expect(await notes(second)).toEqual(['kept']);
  await context.close();
});

for (const elsewhere of [false, true]) {
  const name = elsewhere
    ? 'is merged with a later change on Drive'
    : 'is uploaded on the next open';
  test(`a restore that Drive did not receive ${name}`, async ({ browser }) => {
    const connect = fakeDrive();
    const { context, page } = await device(browser, connect);
    await addEntry(page, 'in backup');
    await openTab(page, 'tab-settings');
    await ensureCardExpanded(page, 'settings-card-backup');
    const download = page.waitForEvent('download');
    await page.click('#btn-export-backup');
    const backup = (await (await download).path())!;
    await waitForSynced(page);
    const phone = elsewhere ? await device(browser, connect) : null;
    await addEntry(page, 'after backup');

    connect.failWrites = true;
    await openTab(page, 'tab-settings');
    await ensureCardExpanded(page, 'settings-card-backup');
    await page.setInputFiles('#backup-file-input', backup);
    await page.click('.js-restore-ok');
    await expectToast(page, 'backup-msg', 'Google Drive has not received it yet');
    expect(await notes(page)).toEqual(['in backup']);

    connect.failWrites = false;
    if (phone) {
      await phone.page.reload();
      await phone.page.waitForFunction(() => '__wtE2E' in window);
      await waitForSynced(phone.page);
      await addEntry(phone.page, 'from phone');
    }
    await page.reload();
    await page.waitForFunction(() => '__wtE2E' in window);

    await waitForSynced(page);
    const expected = phone ? ['from phone', 'in backup'] : ['in backup'];
    expect(await notes(page)).toEqual(expected);
    const other = await device(browser, connect);
    expect(await notes(other.page)).toEqual(expected);
    await other.context.close();
    await phone?.context.close();
    await context.close();
  });
}
