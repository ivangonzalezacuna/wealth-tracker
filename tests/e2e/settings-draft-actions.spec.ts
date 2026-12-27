import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  addAccount,
  addSnapshot,
  ensureCardExpanded,
  gotoApp,
  monthOffsetValue,
  openTab,
  preparePage,
  saveSettings,
  waitForSyncIdle,
  chooseTheme,
  expectToast,
  type E2EWindow,
} from './helpers';

async function capture(page: Page, info: TestInfo, card: string, name: string) {
  for (const dismiss of await page.getByRole('button', { name: 'Close notification' }).all())
    await dismiss.click();
  const target = page.locator(`#settings-card-${card}`);
  await expect(target).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  for (const button of await target
    .locator('[data-discard-for]:visible, button[data-dirty]:visible')
    .all()) {
    await expect(button).toHaveCSS('font-size', '11px');
    expect((await button.boundingBox())!.height).toBeLessThan(35);
  }
  for (const group of await target.locator('.settings-draft-actions:visible').all()) {
    const buttons = await group.locator('button:visible').all();
    if (buttons.length !== 2) continue;
    const [save, discard] = await Promise.all(buttons.map((button) => button.boundingBox()));
    expect(Math.abs(save!.y + save!.height / 2 - discard!.y - discard!.height / 2)).toBeLessThan(1);
  }
  await target.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
}

for (const theme of ['light', 'dark']) {
  for (const width of [390, 1280]) {
    test(`shared settings draft actions: ${theme} ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await preparePage(page);
      await gotoApp(page);
      await waitForSyncIdle(page);
      await chooseTheme(page, theme);
      await page.keyboard.press('Escape');
      await openTab(page, 'tab-settings');
      await ensureCardExpanded(page, 'settings-card-accounts');
      await expect(page.locator('#btn-save-accts')).toBeHidden();
      await expect(page.locator('#btn-discard-accts')).toBeHidden();
      await capture(page, info, 'accounts', 'accounts-clean');
      const count = await page.locator('.settings-acct-row').count();
      await page.click('#btn-add-acct');
      await page.fill('#acctd-label', 'Unsaved account');
      await page.click('.js-acctd-submit');
      await expect(page.locator('.settings-acct-row')).toHaveCount(count + 1);
      await expect(page.locator('#btn-save-accts')).toHaveText('Save');
      await expect(page.locator('#btn-discard-accts')).toHaveText('Discard');
      await capture(page, info, 'accounts', 'accounts-draft');
      await page.click('#btn-discard-accts');
      await expect(page.locator('.settings-acct-row')).toHaveCount(count);
      await expect(page.locator('#btn-save-accts')).toBeHidden();
      await expect(page.locator('#btn-discard-accts')).toBeHidden();

      await ensureCardExpanded(page, 'settings-card-holdings');
      await page.click('#btn-add-hold');
      await page.fill('#holdd-isin', 'IE00B4L5Y983');
      await page.fill('#holdd-short-name', 'Draft ETF');
      await page.fill('#holdd-name', 'Unsaved holding');
      await page.click('.js-holdd-submit');
      await expect(page.locator('#settings-holdings-tbl')).toContainText('Draft ETF');
      await capture(page, info, 'holdings', 'holdings-draft');
      await page.click('#btn-discard-holds');
      await expect(page.locator('.settings-hold-row')).toHaveCount(0);
      await expect(page.locator('#btn-save-holds')).toBeHidden();

      await ensureCardExpanded(page, 'settings-card-contributions');
      const amount = await page.locator('#set-contrib-budget').inputValue();
      await page.fill('#set-contrib-budget', '765');
      await expect(page.locator('#btn-discard-contributions')).toBeVisible();
      await capture(page, info, 'contributions', 'contributions-draft');
      await page.click('#btn-discard-contributions');
      await expect(page.locator('#set-contrib-budget')).toHaveValue(amount);
      await expect(page.locator('#btn-save-contributions')).toBeHidden();

      await ensureCardExpanded(page, 'settings-card-calc-assumptions');
      const method = await page.locator('#set-cost-basis-method').inputValue();
      await page.selectOption('#set-cost-basis-method', method === 'fifo' ? 'avgco' : 'fifo');
      await page.fill('#analytics-risk-free-rate', '3.25');
      await capture(page, info, 'calc-assumptions', 'independent-drafts');
      await page.click('#btn-discard-cost-basis');
      await expect(page.locator('#set-cost-basis-method')).toHaveValue(method);
      await expect(page.locator('#analytics-risk-free-rate')).toHaveValue('3,25');
      await expect(page.locator('#btn-save-cost-basis')).toBeHidden();
      await expect(page.locator('#btn-save-analytics')).toBeVisible();
      await saveSettings(page, 'analytics', 'Analytics saved');
      await expect(page.locator('#btn-save-analytics')).toBeHidden();
      await expect(page.locator('#btn-discard-analytics')).toBeHidden();
      await waitForSyncIdle(page);
      await page.fill('#analytics-risk-free-rate', '4.5');
      await page.click('#btn-discard-analytics');
      await expect(page.locator('#analytics-risk-free-rate')).toHaveValue('3,25');
      await capture(page, info, 'calc-assumptions', 'assumptions-clean');

      await ensureCardExpanded(page, 'settings-card-portfolio-behavior');
      await page.fill('#alert-drift-threshold', '8');
      await capture(page, info, 'portfolio-behavior', 'alert-draft');
      await page.click('#btn-discard-alerts');
      await expect(page.locator('#btn-save-alerts')).toBeHidden();

      await ensureCardExpanded(page, 'settings-card-goal');
      await page.click('#btn-add-goal');
      await page.fill('#goald-label', 'Unsaved goal');
      await page.fill('#goald-target', '10000');
      await page.click('.js-goald-submit');
      await expect(page.locator('#settings-goals-tbl')).toContainText('Unsaved goal');
      await capture(page, info, 'goal', 'goals-draft');
      await page.click('#btn-discard-goal');
      await expect(page.locator('.settings-goal-row')).toHaveCount(0);
      await expect(page.locator('#btn-save-goal')).toBeHidden();

      await page.reload();
      await gotoApp(page);
      await openTab(page, 'tab-settings');
      await ensureCardExpanded(page, 'settings-card-accounts');
      await expect(page.locator('.settings-acct-row')).toHaveCount(count);
      await ensureCardExpanded(page, 'settings-card-calc-assumptions');
      await expect(page.locator('#analytics-risk-free-rate')).toHaveValue('3,25');
      await expect(page.locator('#set-cost-basis-method')).toHaveValue(method);
      await expect(page.locator('#btn-save-analytics')).toBeHidden();
    });
  }
}

test('one bar sums the drafts of every card and saves them all', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  const bar = page.locator('#draft-bar');
  await expect(bar).toBeHidden();
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.click('#btn-add-acct');
  await page.fill('#acctd-label', 'Giro');
  await page.click('.js-acctd-submit');
  await expect(bar).toContainText('1 unsaved change');
  await expect(bar).toContainText('1 account');
  await openTab(page, 'tab-networth');
  await expect(page.locator('#tab-settings .attn-dot')).toHaveCount(1);
  await openTab(page, 'tab-settings');
  await expect(bar).toContainText('1 account');
  await bar.getByRole('button', { name: 'Save all' }).click();
  await expect(bar).toBeHidden();
  await expect(page.locator('.toast-text')).toHaveText(['1 change saved']);
  await expect(page.locator('#tab-settings .attn-dot')).toHaveCount(0);
  await expect(page.locator('#settings-card-accounts')).toContainText('Giro');
});

for (const [name, width, height] of [
  ['phone', 390, 780],
  ['desktop', 1280, 800],
] as const) {
  test(`a toast never covers the draft bar on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await preparePage(page);
    await gotoApp(page);
    await openTab(page, 'tab-settings');
    await ensureCardExpanded(page, 'settings-card-accounts');
    await page.click('#btn-add-acct');
    await page.fill('#acctd-label', 'Giro');
    await page.click('.js-acctd-submit');
    await page.evaluate(async () => {
      const { load } = (window as unknown as E2EWindow).__wtE2E;
      const toasts = await load<typeof import('../../src/ui/toast')>('/src/ui/toast.ts');
      toasts.notify('Could not delete the account.', { variant: 'error' });
    });

    const toast = (await page.locator('.toast').boundingBox())!;
    const bar = (await page.locator('#draft-bar').boundingBox())!;
    expect(toast.y + toast.height).toBeLessThan(bar.y);
  });
}

test('Save all says which card stopped it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  await page.fill('#set-contrib-budget', '500');
  await ensureCardExpanded(page, 'settings-card-portfolio-behavior');
  await page.fill('#alert-drift-threshold', '999');
  await page.locator('#draft-bar').getByRole('button', { name: 'Save all' }).click();
  await expect(page.locator('.toast-text')).toHaveText(['Alerts not saved. 1 other change saved.']);
  await expect(page.locator('#draft-bar')).toContainText('1 unsaved change');
  const reason = page.getByText('Threshold must be between 1 and 20');
  await expect
    .poll(async () => {
      const bar = (await page.locator('#draft-bar').boundingBox())!;
      const text = (await reason.boundingBox())!;
      return bar.y - (text.y + text.height);
    })
    .toBeGreaterThan(0);
});

test('Save all reports every card with invalid input and saves the rest', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  await page.fill('#set-contrib-budget', '-12');
  await ensureCardExpanded(page, 'settings-card-calc-assumptions');
  await page.selectOption('#set-cost-basis-method', { index: 1 });
  await ensureCardExpanded(page, 'settings-card-portfolio-behavior');
  await page.fill('#alert-drift-threshold', '999');
  for (const card of ['settings-card-contributions', 'settings-card-portfolio-behavior']) {
    await openTab(page, 'tab-settings');
    await page.locator(`#${card} .js-card-toggle`).dispatchEvent('click');
  }
  await page.locator('#draft-bar').getByRole('button', { name: 'Save all' }).click();
  await expect(page.locator('.toast-text')).toHaveText([
    'Contributions and Alerts not saved. 1 other change saved.',
  ]);
  for (const card of ['settings-card-contributions', 'settings-card-portfolio-behavior'])
    await expect(page.locator(`#${card}`)).not.toHaveClass(/collapsed/);
  await expect(page.locator('#set-contrib-budget-err')).not.toBeEmpty();
  await expect(page.locator('#alert-drift-threshold-err')).not.toBeEmpty();
  await expect(page.locator('#draft-bar')).toContainText('2 unsaved changes');
});

test('a missing backup shows as a chip on its card, not as a dot on Settings', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await addAccount(page, { label: 'Giro' });
  await addSnapshot(page, { month: monthOffsetValue(-1), accountValues: { Giro: '100' } });
  await openTab(page, 'tab-settings');
  await page.click('#settings-tab-advanced');
  await expect(page.locator('#settings-heading-backup .attn-badge')).toHaveText('No backup');
  await expect(page.locator('#tab-settings .attn-dot')).toHaveCount(0);
  await expect(page.locator('#settings-tab-advanced .attn-dot')).toHaveCount(0);
});

test('a value typed while saving stays a draft', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await waitForSyncIdle(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-calc-assumptions');
  const input = page.locator('#analytics-risk-free-rate');
  await input.fill('3');
  // In one task, so the value changes before the save resolves.
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('#btn-save-analytics')!.click();
    const field = document.querySelector<HTMLInputElement>('#analytics-risk-free-rate')!;
    field.value = '4';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await expectToast(page, 'analytics-msg', 'Analytics saved');
  await expect(page.locator('#btn-save-analytics')).toBeVisible();
  await page.click('[data-discard-for="btn-save-analytics"]');
  await expect(input).toHaveValue('3');
});

test('the draft bar waits with the card buttons while Drive uploads', async ({ page }) => {
  await preparePage(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let hold = false;
  await page.route('https://www.googleapis.com/**', async (route) => {
    if (hold && route.request().method() !== 'GET') await held;
    await route.fallback();
  });
  await gotoApp(page);
  await waitForSyncIdle(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-calc-assumptions');
  hold = true;
  await page.fill('#analytics-risk-free-rate', '3');
  await page.click('#btn-save-analytics');
  await page.fill('#analytics-risk-free-rate', '4');
  await expect(page.locator('#draft-bar .note')).toHaveText('Syncing, one moment', {
    timeout: 15_000,
  });
  await expect(page.locator('#btn-draft-save-all')).toBeDisabled();
  await expect(page.locator('#btn-save-analytics')).toBeDisabled();
  release();
  await expect(page.locator('#btn-draft-save-all')).toBeEnabled();
  await expect(page.locator('#btn-save-analytics')).toBeEnabled();
});

test('discard shows what is saved now, not what the card was drawn with', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await waitForSyncIdle(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  const budget = page.locator('#set-contrib-budget');
  await budget.fill('1500');
  // What a sync from another device does while the draft is open.
  await page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSettings({ monthly_contrib_budget: '1600' });
  });
  await expect(budget).toHaveValue('1500');
  await page.locator('#btn-discard-contributions').click();
  await expect(budget).toHaveValue('1.600');
  await expect(page.locator('#btn-save-contributions')).toBeHidden();
});

test('discarding one of two drafts in a card still shows what is saved', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await waitForSyncIdle(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-calc-assumptions');
  const method = page.locator('#set-cost-basis-method');
  const original = await method.inputValue();
  const other = original === 'fifo' ? 'avgco' : 'fifo';
  await method.selectOption(other);
  await page.locator('#analytics-risk-free-rate').fill('3');
  await page.evaluate(async (value) => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const config = await load<typeof import('../../src/store/config')>('/src/store/config.ts');
    await config.setSettings({ costBasisMethod: value });
  }, other);
  await page.locator('#btn-discard-cost-basis').click();
  await expect(method).toHaveValue(other);
  await expect(page.locator('#analytics-risk-free-rate')).toHaveValue('3');
});
