import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { fakeDrive } from './fixtures/fakeDrive';
import {
  addManualTransaction,
  dayOffsetValue,
  ensureCardExpanded,
  openApp,
  openDevice,
  openTab,
  reload,
  restoreBackup,
  waitForSynced,
  type E2EWindow,
} from './helpers';

const notes = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).map((tx) => tx.note).sort();
  });

async function addEntry(page: Page, note: string): Promise<void> {
  await addManualTransaction(page, { date: dayOffsetValue(-2), amount: '10', note });
  await waitForSynced(page);
}

const takenOver = (page: Page) => page.getByRole('alertdialog', { name: 'Open in another window' });

test('two windows on one device keep both entries', async ({ browser }) => {
  const connect = fakeDrive();
  const first = await openDevice(browser, connect);
  const second = await openApp(first.context());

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

  const phone = await openDevice(browser, connect);
  expect(await notes(phone)).toEqual(['from first', 'from second']);
  await first.context().close();
  await phone.context().close();
});

test('a window that was taken over can no longer save', async ({ browser }) => {
  const first = await openDevice(browser, fakeDrive());
  await addEntry(first, 'kept');
  const second = await openApp(first.context());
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
  await reload(second);
  expect(await notes(second)).toEqual(['kept']);
  await first.context().close();
});

for (const elsewhere of [false, true]) {
  const name = elsewhere
    ? 'is merged with a later change on Drive'
    : 'is uploaded on the next open';
  test(`a restore that Drive did not receive ${name}`, async ({ browser }) => {
    const connect = fakeDrive();
    const page = await openDevice(browser, connect);
    await addEntry(page, 'in backup');
    await openTab(page, 'tab-settings');
    await ensureCardExpanded(page, 'settings-card-backup');
    const download = page.waitForEvent('download');
    await page.click('#btn-export-backup');
    const backup = (await (await download).path())!;
    await waitForSynced(page);
    const phone = elsewhere ? await openDevice(browser, connect) : null;
    await addEntry(page, 'after backup');

    connect.failWrites = true;
    const json = JSON.parse(await readFile(backup, 'utf8'));
    await restoreBackup(page, json, 'Google Drive has not received it yet');
    expect(await notes(page)).toEqual(['in backup']);

    connect.failWrites = false;
    if (phone) {
      await reload(phone);
      await waitForSynced(phone);
      await addEntry(phone, 'from phone');
    }
    await reload(page);
    await waitForSynced(page);
    const expected = phone ? ['from phone', 'in backup'] : ['in backup'];
    expect(await notes(page)).toEqual(expected);
    const other = await openDevice(browser, connect);
    expect(await notes(other)).toEqual(expected);
    await other.context().close();
    await phone?.context().close();
    await page.context().close();
  });
}
