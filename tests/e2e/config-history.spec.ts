import { expect, test } from '@playwright/test';
import { addAccount, ensureCardExpanded, gotoApp, openTab, preparePage } from './helpers';

test.beforeEach(async ({ page }) => {
  await preparePage(page);
});

test('change history shows the latest changes and opens the full list', async ({ page }) => {
  await gotoApp(page);
  await addAccount(page, {
    label: 'History Test Account',
    institution: 'TestBank',
    annualReturnPct: 5,
    primary: true,
  });

  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-config-history');
  const card = page.locator('#settings-card-config-history');
  await expect(card).toContainText('Account added: History Test Account');
  await expect(card.locator('.settings-card-summary')).toContainText('Last change today');

  await card.getByRole('button', { name: 'View all' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change history' });
  await expect(dialog).toContainText('Account added: History Test Account');
  await dialog.getByRole('button', { name: 'Holdings' }).click();
  await expect(dialog).toContainText('No changes in this area.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});
