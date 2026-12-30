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

function sharedDrive() {
  return { bytes: null as Buffer | null, version: '', uploads: 0 };
}

async function openDevice(browser: Browser, drive: ReturnType<typeof sharedDrive>) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await preparePage(page);
  await page.route('https://www.googleapis.com/**', async (route) => {
    if (isPointUpload(route.request())) return route.fulfill({ json: { id: 'point' } });
    const request = route.request();
    const url = request.url();
    if (url.includes('/upload/')) {
      let body = request.postDataBuffer()!;
      if (request.method() === 'POST') {
        body = body.subarray(body.indexOf('SQLite format 3'), body.lastIndexOf('\r\n--'));
      }
      drive.bytes = body;
      drive.version = new Date().toISOString();
      drive.uploads++;
      await route.fulfill({ json: { id: 'shared', modifiedTime: drive.version } });
    } else if (url.includes('alt=media')) {
      await route.fulfill({ body: drive.bytes! });
    } else {
      const file = { id: 'shared', name: 'wealth-tracker.db', modifiedTime: drive.version };
      await route.fulfill({ json: { files: drive.bytes ? [file] : [] } });
    }
  });
  await gotoApp(page);
  await waitForSyncIdle(page);
  return { context, page };
}

async function expectSynced(page: Page) {
  await expect(page.locator('#sync-status')).toContainText('Synced', { timeout: 15_000 });
}

test('a device that was offline downloads newer Drive data instead of overwriting it', async ({
  browser,
}) => {
  const drive = sharedDrive();
  const stale = await openDevice(browser, drive);
  await addSnapshot(stale.page, { month: monthOffsetValue(-3) });
  await expectSynced(stale.page);

  const other = await openDevice(browser, drive);
  const month = monthOffsetValue(-2);
  await addSnapshot(other.page, { month, note: 'From the other device' });
  await expectSynced(other.page);
  const uploads = drive.uploads;

  await stale.context.setOffline(true);
  await stale.context.setOffline(false);

  await openTab(stale.page, 'tab-log');
  await stale.page.click('[data-logview="snapshots"]');
  await expect(snapshotRow(stale.page, month)).toHaveCount(1);
  expect(drive.uploads).toBe(uploads);

  await stale.context.close();
  await other.context.close();
});
