import { expect, test } from '@playwright/test';
import {
  addSnapshot,
  gotoApp,
  importCsvFixture,
  monthOffsetValue,
  openTab,
  preparePage,
} from './helpers';

for (const lang of ['de', 'es']) {
  test(`selection actions stay inside a narrow screen in ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await preparePage(page);
    await gotoApp(page);
    await importCsvFixture(page);
    await addSnapshot(page, { month: monthOffsetValue(-1) });
    await page.click('#btn-header-menu');
    await page.locator(`#header-menu [data-lang="${lang}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await openTab(page, 'tab-log');
    await page.setViewportSize({ width: 320, height: 800 });

    for (const [kind, tab] of [
      ['tx', '#log-tab-transactions'],
      ['snap', '#log-tab-snapshots'],
    ]) {
      await page.locator(tab!).click();
      await expect(page.locator(`#${kind}-bulk-actions`)).toBeHidden();
      await page.click(`#btn-start-del-${kind}s`);
      await page.click(`#btn-${kind}-select-all`);

      const bar = (await page.locator(`#${kind}-filter-bar`).boundingBox())!;
      const [all, none, del] = await Promise.all(
        [`#btn-${kind}-select-all`, `#btn-${kind}-clear-all`, `#btn-del-${kind}s`].map(
          async (id) => (await page.locator(id).boundingBox())!,
        ),
      );
      expect(none!.y).toBe(all!.y);
      expect(del!.y).toBeGreaterThan(all!.y);
      expect(del!.width).toBeCloseTo(bar.width, 0);
      expect(none!.x + none!.width).toBeLessThanOrEqual(bar.x + bar.width + 1);
    }
  });
}
