import { expect, test } from '@playwright/test';
import {
  addAccount,
  addSnapshot,
  ensureCardExpanded,
  formatUiMoney,
  gotoApp,
  monthOffsetValue,
  openTab,
  openTransactionDialog,
  preparePage,
  snapshotRow,
  expectToast,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('mixed-currency snapshot flow stays stable when FX integration is disabled', async ({
  page,
}) => {
  const month = monthOffsetValue(-1);

  await gotoApp(page);
  await addAccount(page, {
    label: 'USD Broker',
    institution: 'IBKR',
    annualReturnPct: 6,
    primary: true,
    currency: 'USD',
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-integrations');
  await page.uncheck('#fx-integration-enabled');
  await page.click('#btn-save-fx-integration');
  await expectToast(page, 'fx-int-msg', 'FX preference saved');

  await addSnapshot(page, {
    month,
    note: 'USD snapshot',
    accountValues: { 'USD Broker': 1000 },
  });
  await expect(snapshotRow(page, month)).toContainText(formatUiMoney(1000));

  await snapshotRow(page, month).click();
  await page.click('.snap-detail .js-edit-snap');
  await expect(page.getByLabel('USD Broker (EUR)')).toBeVisible();
  await page.getByLabel('USD Broker (EUR)').fill('1200');
  await page.click('.js-snapd-submit');
  await expect(page.locator('.snapd-review')).toBeVisible();
  await page.click('.js-snapd-submit');
  await expect(page.locator('#snap-msg')).toContainText('Saved');
  await expect(snapshotRow(page, month)).toContainText(formatUiMoney(1200));
});

test('FX integrations card exposes status and save/clear actions', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'USD Cash',
    institution: 'Wise',
    annualReturnPct: 3,
    currency: 'USD',
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-integrations');

  const statementMapping = page.locator('#statement-mapping');
  const frankfurter = page.locator('#settings-card-integrations .card-section-head', {
    hasText: 'FRANKFURTER',
  });
  await expect(frankfurter).toHaveCSS('margin-top', '20px');
  const statementBounds = await statementMapping.boundingBox();
  const frankfurterBounds = await frankfurter.boundingBox();
  expect(
    frankfurterBounds!.y - (statementBounds!.y + statementBounds!.height),
  ).toBeGreaterThanOrEqual(20);

  await expect(page.locator('#fx-status-enabled')).not.toHaveText('-');
  await expect(page.locator('#fx-status-cache-entries')).not.toHaveText('-');

  await page.uncheck('#fx-integration-enabled');
  await page.click('#btn-save-fx-integration');
  await expectToast(page, 'fx-int-msg', 'FX preference saved');
  await expect(page.locator('#fx-status-enabled')).toHaveText('Disabled');

  await page.check('#fx-integration-enabled');
  await page.click('#btn-save-fx-integration');
  await expectToast(page, 'fx-int-msg', 'FX preference saved');
  await expect(page.locator('#fx-status-enabled')).toHaveText('Enabled');

  await page.click('#btn-fx-clear-cache');
  await page.click('.js-confirm-ok');
  await expectToast(page, 'fx-int-msg', 'FX cache cleared');
});

test('unavailable native FX blocks review, keeps draft and permits explicit EUR recovery on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoApp(page);
  await addAccount(page, { label: 'USD Cash', institution: 'Wise', currency: 'USD' });
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-integrations');
  await page.uncheck('#fx-integration-enabled');
  await page.click('#btn-save-fx-integration');
  await expectToast(page, 'fx-int-msg', 'FX preference saved');
  await openTab(page, 'tab-log');
  await page.click('#btn-add-snap');
  await page.uncheck('#snapd-eur');
  await page.getByLabel('USD Cash (USD)').fill('1000');
  await page.click('.js-snapd-submit');
  await expect(page.locator('#snapd-review-err')).toContainText('FX unavailable');
  await expect(page.getByLabel('USD Cash (USD)')).toHaveValue('1000');
  await expect(page.locator('.snapd-review')).toBeHidden();
  await page.getByLabel('USD Cash (USD)').fill('');
  await page.check('#snapd-eur');
  await page.getByLabel('USD Cash (EUR)').fill('900');
  await page.click('.js-snapd-submit');
  await expect(page.locator('.snapd-review')).toContainText(formatUiMoney(900));
  await page.click('.js-snapd-back');
  await expect(page.getByLabel('USD Cash (EUR)')).toHaveValue('900');
  await page.click('.js-snapd-submit');
  await expect(page.locator('.snapd-review')).toBeVisible();
  await page.click('.js-snapd-submit');
  await expect(page.locator('#snap-msg')).toContainText('Saved');
});

test('net worth KPI shows "in USD" indicator for a non-EUR account', async ({ page }) => {
  const month = monthOffsetValue(-1);

  await gotoApp(page);
  await addAccount(page, {
    label: 'USD Broker',
    institution: 'IBKR',
    annualReturnPct: 6,
    primary: true,
    currency: 'USD',
  });

  // Disable FX so save is deterministic (value stored as-is)
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-integrations');
  await page.uncheck('#fx-integration-enabled');
  await page.click('#btn-save-fx-integration');
  await expectToast(page, 'fx-int-msg', 'FX preference saved');

  await addSnapshot(page, { month, accountValues: { 'USD Broker': 5000 } });

  await openTab(page, 'tab-networth');
  // The per-account row in the accounts card should contain "in USD"
  await expect(page.locator('#nw-detail')).toContainText('in USD');
});

test('snapshot dialog shows currency-specific placeholder for non-EUR accounts', async ({
  page,
}) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'GBP Savings',
    institution: 'Monzo',
    annualReturnPct: 2,
    currency: 'GBP',
  });

  await openTab(page, 'tab-log');
  await page.click('#btn-add-snap');
  // Placeholder for the non-EUR account input should mention GBP
  const input = page.locator('[data-currency="GBP"]');
  await expect(input).toHaveAttribute('placeholder', 'total value in GBP');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const monthLayout = await page.locator('#snapd-date').evaluate((input) => {
      const note = document.querySelector('#snapd-month-note')!;
      const error = document.querySelector('#snapd-date-err')!;
      const notes = document.querySelector('#snapd-notes')!;
      const field = input.parentElement!;
      const noteRect = note.getBoundingClientRect();
      return {
        gap: noteRect.top - input.getBoundingClientRect().bottom,
        aligned: noteRect.left === input.getBoundingClientRect().left,
        errorHidden: getComputedStyle(error).display === 'none',
        notesBelowOrBeside:
          notes.getBoundingClientRect().left >= field.getBoundingClientRect().right ||
          notes.getBoundingClientRect().top >= field.getBoundingClientRect().bottom,
      };
    });
    // WebKit rounds to subpixels, so the gap is checked to the nearest pixel.
    expect(monthLayout.gap).toBeCloseTo(3, 0);
    expect(monthLayout).toMatchObject({
      aligned: true,
      errorHidden: true,
      notesBelowOrBeside: true,
    });
    const layout = await page.locator('.snapd-currency-help').evaluate((row) => {
      const label = row.querySelector('label')!;
      const checkbox = label.querySelector('input')!;
      const tip = label.querySelector('.info-tip')!;
      const text = Array.from(label.childNodes).find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes('Enter all'),
      )!;
      const range = document.createRange();
      range.selectNode(text);
      const textRect = range.getBoundingClientRect();
      const checkRect = checkbox.getBoundingClientRect();
      const tipRect = tip.getBoundingClientRect();
      return {
        fontSize: getComputedStyle(label).fontSize,
        fontStyle: getComputedStyle(label).fontStyle,
        sameLine:
          checkRect.top < textRect.bottom &&
          tipRect.top < textRect.bottom &&
          tipRect.bottom > textRect.top,
        overflow: row.scrollWidth > row.clientWidth,
      };
    });
    expect(layout).toEqual({
      fontSize: '12px',
      fontStyle: 'normal',
      sameLine: true,
      overflow: false,
    });
  }
  const eurChecked = await page.locator('#snapd-eur').isChecked();
  await page.locator('.snapd-currency-help .info-tip').hover();
  await expect(page.locator('.info-tip-pop')).toBeVisible();
  await page.locator('.snapd-currency-help .info-tip').click();
  await expect(page.locator('#snapd-eur')).toBeChecked({ checked: eurChecked });
  await page.click('.js-snapd-cancel');
  await expect(page.locator('.info-tip-pop')).toHaveCount(0);
});

test('transaction dialog renders FX rate hint span and hides it for EUR currency', async ({
  page,
}) => {
  await gotoApp(page);
  await openTab(page, 'tab-log');
  await openTransactionDialog(page);

  // Hint span must be present in the DOM
  const hintEl = page.locator('#txd-fxrate-hint');
  await expect(hintEl).toBeAttached();

  // With currency left as EUR the hint must be hidden
  await page.fill('#txd-currency', 'EUR');
  (page.locator('#txd-currency') as any).dispatchEvent?.('input');
  await page.locator('#txd-currency').dispatchEvent('input');
  await expect(hintEl).toBeHidden();

  await page.click('.js-txd-cancel');
});

test('transaction dialog shows FX rate hint for non-EUR currency when integration is enabled', async ({
  page,
}) => {
  await page.route('https://api.frankfurter.dev/**', async (route) => {
    await route.fulfill({
      json: { date: '2024-01-15', base: 'USD', quote: 'EUR', rate: 0.92 },
    });
  });
  await gotoApp(page);

  // Ensure FX integration is enabled
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-integrations');
  await page.check('#fx-integration-enabled');
  await expect(page.locator('#btn-save-fx-integration')).toBeDisabled();
  await expect(page.locator('#btn-save-fx-integration')).toHaveAttribute('data-dirty', 'false');
  await expect(page.locator('#btn-save-fx-integration')).toHaveAttribute(
    'title',
    'No changes to save',
  );

  await openTab(page, 'tab-log');
  await openTransactionDialog(page);

  // Select a type that shows the FX row (BUY)
  await page.selectOption('#txd-type', 'BUY');

  // Fill a past date and a non-EUR currency
  await page.fill('#txd-date', '2024-01-15');
  await page.fill('#txd-currency', 'USD');
  await page.locator('#txd-currency').dispatchEvent('input');

  const hintEl = page.locator('#txd-fxrate-hint');
  await expect(hintEl).toContainText('1 USD = 0.9200 EUR');
  await expect(hintEl).toBeVisible();
  const rateInput = page.locator('#txd-fxrate');
  await expect(rateInput).toHaveValue('0.92');
  await rateInput.fill('0.95');
  await expect(rateInput).toHaveValue('0.95');

  await page.click('.js-txd-cancel');
});
