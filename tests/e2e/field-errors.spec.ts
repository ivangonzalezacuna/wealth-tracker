import { expect, test, type Page } from '@playwright/test';
import {
  addAccount,
  addSnapshot,
  ensureCardExpanded,
  gotoApp,
  openTab,
  preparePage,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparePage(page);
  await gotoApp(page);
});

const slot = (page: Page, id: string) => page.locator(`#${id}-err`);

for (const { card, field, save, message } of [
  {
    card: 'settings-card-contributions',
    field: 'set-contrib-budget',
    save: 'btn-save-contributions',
    message: /at least 0/,
  },
  {
    card: 'settings-card-portfolio-behavior',
    field: 'alert-drift-threshold',
    save: 'btn-save-alerts',
    message: /between 1 and 20/,
  },
  {
    card: 'settings-card-calc-assumptions',
    field: 'analytics-risk-free-rate',
    save: 'btn-save-analytics',
    message: /between/,
  },
]) {
  test(`${field} shows its error until edited or discarded`, async ({ page }) => {
    await openTab(page, 'tab-settings');
    await ensureCardExpanded(page, card);
    const input = page.locator(`#${field}`);
    const fail = async () => {
      await input.fill('-5');
      await page.locator(`#${save}`).click();
      await expect(slot(page, field)).toHaveText(message);
      await expect(input).toHaveAttribute('aria-invalid', 'true');
    };
    await fail();
    await input.fill('3');
    await expect(slot(page, field)).toBeEmpty();
    await fail();
    await page.locator(`[data-discard-for="${save}"]`).click();
    await expect(slot(page, field)).toBeEmpty();
    await expect(input).not.toHaveAttribute('aria-invalid');
  });
}

test('the retirement planner says why a value was not taken', async ({ page }) => {
  await addAccount(page, { label: 'Broker' });
  await addSnapshot(page, { month: '2026-01', accountValues: { Broker: '100000' } });
  await openTab(page, 'tab-networth');
  await page.click('[data-planning-tab="drawdown"]');
  await page.locator('#dd-withdrawal').fill('0');
  await page.locator('#dd-withdrawal').press('Tab');
  await expect(slot(page, 'dd-withdrawal')).not.toBeEmpty();
  await page.click('[data-dd-strategy="pct"]');
  await expect(slot(page, 'dd-withdrawal')).not.toBeEmpty();
  await expect(page.locator('#dd-withdrawal')).toHaveValue('0');
  await page.locator('#dd-return').fill('-1');
  await page.locator('#dd-return').press('Tab');
  await expect(slot(page, 'dd-return')).toHaveText(/at least 0/);
  await page.locator('#dd-retirement-date').fill('2001-01');
  await page.locator('#dd-retirement-date').press('Tab');
  await expect(page.locator('.month-input-error:not(:empty)')).toBeVisible();
});
