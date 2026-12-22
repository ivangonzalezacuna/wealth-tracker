import { expect, test } from '@playwright/test';
import { ensureCardExpanded, gotoApp, openTab, preparePage } from './helpers';

const FIELDS = [
  { card: 'settings-card-contributions', input: 'set-contrib-budget', unit: '€' },
  { card: 'settings-card-calc-assumptions', input: 'analytics-risk-free-rate', unit: '%/yr' },
  { card: 'settings-card-portfolio-behavior', input: 'alert-drift-threshold', unit: 'pp' },
];

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
]) {
  test(`Settings units sit inside their fields at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await preparePage(page);
    await gotoApp(page);
    await openTab(page, 'tab-settings');

    for (const field of FIELDS) {
      await ensureCardExpanded(page, field.card);
      const input = page.locator(`#${field.input}`);
      const unit = input.locator('xpath=following-sibling::span');
      await expect(unit).toHaveText(field.unit);
      const box = (await input.boundingBox())!;
      const unitBox = (await unit.boundingBox())!;
      expect(unitBox.x).toBeGreaterThan(box.x);
      expect(unitBox.x + unitBox.width).toBeLessThanOrEqual(box.x + box.width);
    }
  });
}
