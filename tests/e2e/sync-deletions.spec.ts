import { expect, test, type Page } from '@playwright/test';
import { fakeDrive } from './fixtures/fakeDrive';
import { gotoApp, importCsvFixture, waitForSynced, type E2EWindow } from './helpers';

const transactionIds = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).map((tx) => tx.id).sort();
  });

const deleteTransaction = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
    const [first] = await db.loadTransactions();
    await db.deleteTransaction(first.rowId!);
    engine.scheduleUpload();
  });

const setReturn = (page: Page, value: string | null) =>
  page.evaluate(async (next) => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSettings({ dd_return_pct: next });
  }, value);

const readReturn = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadSettings()).dd_return_pct;
  });

const readInflation = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadSettings()).nw_inflation_rate;
  });

test('a transaction deleted on one device is deleted on the other', async ({ browser }) => {
  const connect = fakeDrive();
  const [first, second] = [await browser.newContext(), await browser.newContext()];
  await connect(first);
  await connect(second);

  const laptop = await first.newPage();
  await gotoApp(laptop);
  await importCsvFixture(laptop);
  await waitForSynced(laptop);

  const phone = await second.newPage();
  await gotoApp(phone);
  await phone.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(phone);
  const before = await transactionIds(phone);
  expect(before.length).toBeGreaterThan(0);

  await deleteTransaction(laptop);
  await waitForSynced(laptop);
  expect(await transactionIds(laptop)).toHaveLength(before.length - 1);
  await phone.reload();
  await phone.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(phone);

  expect(await transactionIds(phone)).toEqual(await transactionIds(laptop));
  await first.close();
  await second.close();
});

test('a planning input cleared on one device is cleared on the other', async ({ browser }) => {
  const connect = fakeDrive();
  const [first, second] = [await browser.newContext(), await browser.newContext()];
  await connect(first);
  await connect(second);
  const laptop = await first.newPage();
  await gotoApp(laptop);
  await laptop.waitForFunction(() => '__wtE2E' in window);
  await setReturn(laptop, '7');
  await waitForSynced(laptop);
  const phone = await second.newPage();
  await gotoApp(phone);
  await phone.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(phone);
  expect(await readReturn(phone)).toBe('7');

  await setReturn(laptop, null);
  await waitForSynced(laptop);
  await phone.reload();
  await phone.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(phone);

  expect(await readReturn(phone)).toBeUndefined();
  await first.close();
  await second.close();
});

test('a planning input set while signed out survives later syncs', async ({ browser }) => {
  const connect = fakeDrive();
  const [first, second] = [await browser.newContext(), await browser.newContext()];
  await connect(first);
  await connect(second);
  const laptop = await first.newPage();
  await gotoApp(laptop);
  await laptop.waitForFunction(() => '__wtE2E' in window);
  await setReturn(laptop, '5');
  await waitForSynced(laptop);
  const phone = await second.newPage();
  await gotoApp(phone);
  await phone.waitForFunction(() => '__wtE2E' in window);
  await waitForSynced(phone);
  // What setSetting records for a planning input while signed out.
  await phone.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    await db.setSetting('nw_inflation_rate', '3');
    await db.addDeviceOnlyKeys(['nw_inflation_rate']);
  });

  for (const value of ['6', '7']) {
    await setReturn(laptop, value);
    await waitForSynced(laptop);
    await phone.reload();
    await phone.waitForFunction(() => '__wtE2E' in window);
    await waitForSynced(phone);
    expect(await readReturn(phone)).toBe(value);
    expect(await readInflation(phone)).toBe('3');
    await laptop.reload();
    await laptop.waitForFunction(() => '__wtE2E' in window);
    await waitForSynced(laptop);
  }

  expect(await readInflation(laptop)).toBe('3');
  await first.close();
  await second.close();
});
