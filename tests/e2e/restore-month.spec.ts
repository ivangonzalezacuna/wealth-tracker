import { writeFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { fakeDrive } from './fixtures/fakeDrive';
import {
  importCsvFixture,
  openCsvImportPreview,
  openDevice,
  reload,
  waitForSynced,
  type E2EWindow,
} from './helpers';

// Also the bookmark used to try this by hand: it moves the page's clock to 31 December.
const LAST_DECEMBER_EVENING = `(()=>{const R=Date,o=new R(2026,11,31,23,50).getTime()-R.now();window.Date=class extends R{constructor(...a){super(...(a.length?a:[R.now()+o]))}static now(){return R.now()+o}};})()`;

const count = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db')>('/src/db/index.ts');
    return (await db.loadTransactions()).length;
  });

const months = (drive: ReturnType<typeof fakeDrive>) => () =>
  drive
    .points()
    .filter((point) => point.reason === 'month')
    .map((point) => `${point.month}:${point.transactions}`)
    .sort();

function moreCsv(path: string): string {
  const head =
    'transaction_id,date,type,category,name,symbol,shares,price,amount,fee,tax,currency,fx_rate';
  const row = 'tx-more,2026-02-10,BUY,TRADING,MSCI World ETF,IE00B4L5Y983,1,101,101,0,0,EUR,1';
  writeFileSync(path, `${head}\n${row}\n`);
  return path;
}

async function device(browser: Browser, drive: ReturnType<typeof fakeDrive>) {
  const page = await openDevice(browser, drive);
  await page.clock.setSystemTime(new Date('2027-01-01T11:00:00'));
  await reload(page);
  return page;
}

async function importBeforeMidnight(page: Page): Promise<number> {
  await page.evaluate(LAST_DECEMBER_EVENING);
  await importCsvFixture(page);
  return count(page);
}

test('a December change closed before its upload stays in December', async ({
  browser,
}, testInfo) => {
  const drive = fakeDrive();
  const page = await device(browser, drive);
  await page.evaluate(LAST_DECEMBER_EVENING.replace('23,50', '12,0'));
  await importCsvFixture(page);
  await waitForSynced(page);
  const first = await count(page);
  await expect.poll(months(drive)).toEqual([`2026-12:${first}`]);

  await reload(page);
  await waitForSynced(page);
  await page.evaluate(LAST_DECEMBER_EVENING);
  await importCsvFixture(page, moreCsv(testInfo.outputPath('more.csv')));
  const total = await count(page);
  // The reload is the app being closed at once: the clock is back in January.
  await reload(page);
  expect(total).toBeGreaterThan(first);
  await expect.poll(months(drive)).toContain(`2026-12:${total}`);
  await page.context().close();
});

test('a December change made offline stays in December', async ({ browser }) => {
  const drive = fakeDrive();
  const page = await device(browser, drive);
  await page.evaluate(LAST_DECEMBER_EVENING);
  // Opened first, as reading the file loads code the test server only has online.
  await openCsvImportPreview(page);
  await page.context().setOffline(true);
  await page.click('#btn-confirm-import');
  await expect.poll(() => count(page)).toBeGreaterThan(0);
  const total = await count(page);
  await page.waitForTimeout(500);

  await page.context().setOffline(false);
  await reload(page);
  await expect.poll(months(drive)).toContain(`2026-12:${total}`);
  await page.context().close();
});

test('a December change synced at once stays as it was after a January one', async ({
  browser,
}, testInfo) => {
  const moreTransactions = moreCsv(testInfo.outputPath('more.csv'));
  const drive = fakeDrive();
  const page = await device(browser, drive);
  const total = await importBeforeMidnight(page);
  await waitForSynced(page);
  await expect.poll(months(drive)).toEqual([`2026-12:${total}`]);

  await reload(page);
  await waitForSynced(page);
  await importCsvFixture(page, moreTransactions);
  const more = await count(page);
  expect(more).toBeGreaterThan(total);
  await waitForSynced(page);
  await expect.poll(months(drive)).toEqual([`2026-12:${total}`, `2027-01:${more}`]);
  await page.context().close();
});
