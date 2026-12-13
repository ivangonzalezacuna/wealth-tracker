import { expect, test } from '@playwright/test';
import { addAccount, gotoApp, preparePage } from './helpers';
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
for (const shot of [true, false]) {
  test(`probe screenshot=${shot}`, async ({ page }, info) => {
    await page.addInitScript(() => {
      for (const type of ['scroll', 'resize', 'overlaychange', 'pointerdown', 'pointercancel', 'keydown'])
        window.addEventListener(type, (e) => {
          const w = window as unknown as { probe?: string[] };
          w.probe?.push(`${type}:${(e.target as Element | null)?.className ?? (e.target as Element | null)?.nodeName ?? 'window'}`);
        }, true);
    });
    await preparePage(page);
    await gotoApp(page);
    await addAccount(page, { label: 'Swipe account' });
    const row = page.locator('#settings-accounts-tbl .settings-acct-row').first();
    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    await page.evaluate(() => ((window as unknown as { probe: string[] }).probe = []));
    for (const [type, x] of [['pointerdown', 250], ['pointermove', 100], ['pointerup', 100]] as const)
      await row.dispatchEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: box.y + 15, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 });
    if (shot) await page.screenshot({ path: info.outputPath('s.png') });
    try {
      await row.locator('.gesture-row-actions').getByRole('button', { name: 'Edit' }).click({ timeout: 5_000 });
      await expect(page.locator('.acct-dialog-overlay')).toBeVisible();
    } finally {
      console.log('PROBE', shot, info.status, await page.evaluate(() => JSON.stringify((window as unknown as { probe: string[] }).probe)));
    }
  });
}
