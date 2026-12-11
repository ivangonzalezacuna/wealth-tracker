import { expect, test } from '@playwright/test';
import { seedAppDatabase, type SeedProfile } from '../e2e/fixtures/seededDatabase';
import { gotoApp, openTab, preparePage } from '../e2e/helpers';

const SIZES = {
  'phone-320': { width: 320, height: 640 },
  'phone-360': { width: 360, height: 740 },
  'phone-landscape': { width: 740, height: 360 },
  'tablet-portrait': { width: 768, height: 1024 },
  'tablet-landscape': { width: 1024, height: 768 },
  desktop: { width: 1440, height: 900 },
} as const;

const SECTIONS: Array<[string, SeedProfile]> = [
  ['networth', 'planning'],
  ['portfolio', 'portfolio'],
  ['analytics', 'portfolio'],
  ['log', 'portfolio'],
  ['settings', 'portfolio'],
];

for (const [sizeName, viewport] of Object.entries(SIZES)) {
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const [section, profile] of SECTIONS) {
      test(`${section} ${sizeName} ${colorScheme}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await preparePage(page);
        await seedAppDatabase(page, profile);
        await gotoApp(page);
        await openTab(page, `tab-${section}`);
        await expect(page.locator(`#${section}`)).toBeVisible();
        await expect(page).toHaveScreenshot(`${section}-${sizeName}-${colorScheme}.png`, {
          fullPage: true,
          mask: [page.locator('#sync-status'), page.locator('#header-sync')],
        });
      });
    }
  }
}
