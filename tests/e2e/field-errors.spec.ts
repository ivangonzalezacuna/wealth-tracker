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
  await page.locator('#dd-return').fill('-1');
  await page.locator('#dd-return').press('Tab');
  await expect(slot(page, 'dd-return')).toHaveText(/at least 0/);
  await page.locator('#dd-retirement-date').fill('2001-01');
  await page.locator('#dd-retirement-date').press('Tab');
  await expect(page.locator('.month-input-error:not(:empty)')).toBeVisible();
});

async function openPlanner(page: Page): Promise<void> {
  await addAccount(page, { label: 'Broker' });
  await addSnapshot(page, { month: '2026-01', accountValues: { Broker: '100000' } });
  await openTab(page, 'tab-networth');
  await page.click('[data-planning-tab="drawdown"]');
}

async function enter(page: Page, id: string, value: string): Promise<void> {
  await page.locator(`#${id}`).fill(value);
  await page.locator(`#${id}`).press('Tab');
}

test('a refused withdrawal stays in the option it was typed in', async ({ page }) => {
  await openPlanner(page);
  const input = page.locator('#dd-withdrawal');
  const pick = async (attr: string, value: string) => {
    await page.click(`[data-dd-${attr}="${value}"]`);
    await expect(page.locator(`[data-dd-${attr}="${value}"]`)).toHaveClass(/active/);
  };
  const refused = async (value: string) => {
    await expect(input).toHaveValue(value);
    await expect(slot(page, 'dd-withdrawal')).not.toBeEmpty();
  };
  const accepted = async () => {
    await expect(slot(page, 'dd-withdrawal')).toBeEmpty();
    await expect(input).not.toHaveValue(/^(0|-1)$/);
  };

  await enter(page, 'dd-withdrawal', '0');
  await pick('strategy', 'pct');
  await accepted();
  await enter(page, 'dd-withdrawal', '-1');
  await pick('strategy', 'fixed');
  await refused('0');
  await pick('retired', 'true');
  await accepted();
  await enter(page, 'dd-withdrawal', '0');
  await pick('retired', 'false');
  await refused('0');
  await pick('strategy', 'pct');
  await refused('-1');

  // Leaving "Already retired" keeps what was typed there.
  await pick('retired', 'true');
  await pick('strategy', 'fixed');
  await refused('0');

  await page.click('#dd-withdrawal-reset');
  await accepted();
});

test('your own value offers the suggestion without moving the fields', async ({ page }) => {
  await openPlanner(page);
  const input = page.locator('#dd-withdrawal');
  const suggested = await input.inputValue();
  const height = () =>
    page.evaluate(() => document.querySelector<HTMLElement>('.proj-controls')!.offsetHeight);
  const before = await height();
  await enter(page, 'dd-withdrawal', '1234');
  await enter(page, 'dd-return', '2');
  await expect.poll(height).toBe(before);
  await page.click('#dd-withdrawal-reset');
  await expect(input).toHaveValue(suggested);
  await expect.poll(height).toBe(before);
});

test('a refused return is shared by every option until reset', async ({ page }) => {
  await openPlanner(page);
  await enter(page, 'dd-return', '-1');
  for (const choice of ['[data-dd-strategy="pct"]', '[data-dd-retired="true"]']) {
    await page.click(choice);
    await expect(page.locator('#dd-return')).toHaveValue('-1');
    await expect(slot(page, 'dd-return')).not.toBeEmpty();
  }
  await page.click('#dd-return-reset');
  await expect(slot(page, 'dd-return')).toBeEmpty();
});

test('a planner suggestion of 0 is never treated as typed', async ({ page }) => {
  await openPlanner(page);
  await enter(page, 'dd-retirement-date', '2026-06');
  await page.click('[data-dd-strategy="four-pct"]');
  await page.click('[data-dd-strategy="fixed"]');
  await expect(page.locator('#dd-withdrawal')).toHaveValue('0');
  await expect(slot(page, 'dd-withdrawal')).toBeEmpty();
});

for (const id of ['dd-return', 'nw-forecast-inflation']) {
  test(`${id} refuses more than 20 and keeps what was typed`, async ({ page }) => {
    await openPlanner(page);
    await enter(page, id, '50');
    await expect(slot(page, id)).not.toBeEmpty();
    await page.click('[data-dd-strategy="pct"]');
    await expect(page.locator(`#${id}`)).toHaveValue('50');
    await enter(page, id, '3');
    await expect(slot(page, id)).toBeEmpty();
  });
}
