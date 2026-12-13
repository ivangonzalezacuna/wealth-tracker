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

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('a year in the returns heatmap opens as a bottom sheet', async ({ page }) => {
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
  await openTab(page, 'tab-analytics');

  const sheet = page.locator('.returns-dialog-overlay');
  await page.locator('.ret-year').first().click();
  await expect(sheet.locator('.sheet-grip')).toBeAttached();
  await expect(sheet.locator('.ret-tile')).toHaveCount(12);

  // The three figures stay put while stepping through full and partial years.
  const spots = () =>
    sheet
      .locator('.ret-stats > div')
      .evaluateAll((els) =>
        els.map((e) => [e.getBoundingClientRect().x, e.getBoundingClientRect().y].map(Math.round)),
      );
  await page.waitForTimeout(600);
  const first = await spots();
  const prev = sheet.getByRole('button', { name: 'Previous year' });
  while (await prev.isEnabled()) {
    await prev.click();
    expect(await spots()).toEqual(first);
  }
  // Very long values shrink instead of wrapping or spilling out.
  await page.setViewportSize({ width: 320, height: 844 });
  const spilled = await sheet.locator('.ret-fit').evaluateAll(
    (els) =>
      els.filter((el) => {
        el.textContent = '−12.345.678,90 €';
        (el as HTMLElement).style.setProperty('--len', String(el.textContent.length));
        return el.scrollWidth > el.clientWidth + 1 || el.clientHeight > 24;
      }).length,
  );
  expect(spilled).toBe(0);

  await page.goBack();
  await expect(sheet).toHaveCount(0);
});
