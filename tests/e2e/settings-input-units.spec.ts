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

for (const { width, beside } of [
  { width: 390, beside: false },
  { width: 1280, beside: true },
]) {
  test(`Settings labels sit ${beside ? 'beside' : 'above'} their fields at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await preparePage(page);
    await gotoApp(page);
    await openTab(page, 'tab-settings');

    for (const field of FIELDS) {
      await ensureCardExpanded(page, field.card);
      const label = (await page.locator(`label[for="${field.input}"]`).boundingBox())!;
      const box = (await page.locator(`#${field.input}`).boundingBox())!;
      if (beside) expect(label.x + label.width).toBeLessThanOrEqual(box.x);
      else expect(label.y + label.height).toBeLessThanOrEqual(box.y);
    }
  });
}
