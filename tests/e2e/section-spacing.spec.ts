import { expect, test } from '@playwright/test';
import { chartBackup } from './fixtures/chartBackup';
import {
  ensureCardExpanded,
  expectToast,
  gotoApp,
  openTab,
  preparePage,
  waitForSyncIdle,
} from './helpers';

// Chip row and the first thing under it, per section.
const rows = [
  ['tab-portfolio', '#portfolio-subnav', '#subview-holdings'],
  ['tab-analytics', '#an-tabs', '#an-kpis-l1'],
  ['tab-settings', '.settings-tabs', '.settings-tabs ~ .settings-group:visible'],
  ['tab-log', '#log-toolbar', '#log-toolbar ~ :visible'],
] as const;

test.use({ viewport: { width: 390, height: 844 } });

test('every section keeps the same space around its chip row', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-backup');
  await page.setInputFiles('#backup-file-input', {
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(chartBackup())),
  });
  await page.click('.js-restore-ok');
  await expectToast(page, 'backup-msg', 'Restore complete.');
  await waitForSyncIdle(page);
  for (const [tab, chips, content] of rows) {
    await openTab(page, tab);
    await expect(async () => {
      const a = (await page.locator(chips).boundingBox())!;
      const b = (await page.locator(content).first().boundingBox())!;
      expect([Math.round(a.height), Math.round(b.y - a.y - a.height)], tab).toEqual([26, 12]);
    }).toPass({ timeout: 5000 });
  }
  await openTab(page, 'tab-analytics');
  for (const [view, content] of [
    ['Returns', '#an-kpis-l1'],
    ['Allocation', '#an-allocation-card'],
    ['Risk', '#an-advanced'],
    ['Income', '#an-income'],
  ] as const) {
    await page.locator('#an-tabs').getByRole('button', { name: view }).click();
    await expect(async () => {
      const a = (await page.locator('#an-tabs').boundingBox())!;
      const b = (await page.locator(content).boundingBox())!;
      expect(Math.round(b.y - a.y - a.height), view).toBe(12);
    }).toPass({ timeout: 5000 });
  }
  // Stacked cards keep the normal card margin.
  await page.locator('#an-tabs').getByRole('button', { name: 'Allocation' }).click();
  const [first, second] = await page.locator('#an-allocation-card > .card').all();
  const a = (await first!.boundingBox())!;
  const b = (await second!.boundingBox())!;
  const margin = await first!.evaluate((el) => parseFloat(getComputedStyle(el).marginBottom));
  expect(margin).toBeGreaterThan(0);
  expect(b.y - a.y - a.height).toBeCloseTo(margin, 0);
});

test('the backup status starts as close to its header as the report text', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await page.click('#settings-tab-advanced');
  const gap = async (card: string, text: string) => {
    await ensureCardExpanded(page, card);
    const header = await page.locator(`#${card} .card-header`).boundingBox();
    const first = await page.locator(`#${card} ${text}`).first().boundingBox();
    return Math.round(first!.y - (header!.y + header!.height));
  };
  expect(await gap('settings-card-backup', '#settings-backup-status .note')).toBe(
    await gap('settings-card-reports', '.card-body > .note'),
  );
});
