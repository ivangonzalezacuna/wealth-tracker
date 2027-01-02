import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fakeDrive } from './fixtures/fakeDrive';
import type { E2EWindow } from './helpers';
import { addSnapshot, gotoApp, monthOffsetValue, openTab, waitForSyncIdle } from './helpers';

for (const pendingConflict of [false, true])
  test(`a backup replaces newer Drive data${pendingConflict ? ' during a conflict' : ''}`, async ({
    browser,
  }) => {
    const drive = fakeDrive();
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 760 },
    });
    await drive(context);
    await context.route('https://www.googleapis.com/**/about**', (route) =>
      route.fulfill({ json: { user: { emailAddress: 'first@example.com' } } }),
    );
    const page = await context.newPage();
    await gotoApp(page);
    await waitForSyncIdle(page);
    await addSnapshot(page, { month: monthOffsetValue(-1), note: 'Kept' });
    await openTab(page, 'tab-settings');
    await page.click('#settings-tab-advanced');
    await page.click('#settings-heading-backup');
    const exported = page.waitForEvent('download');
    await page.click('#btn-export-backup');
    const backup = await readFile(await (await exported).path());

    await page.evaluate(async () => {
      const load = (window as unknown as E2EWindow).__wtE2E.load;
      const db = await load<typeof import('../../src/db/connection')>('/src/db/connection.ts');
      const files = await load<typeof import('../../src/sync/drive')>('/src/sync/drive.ts');
      const copy = await db.openCopy(await db.buildEmptyDb(''));
      copy.run("UPDATE meta SET value = '999' WHERE key = 'schema_version'");
      await files.uploadDbFile(copy.export(), await files.findDbFile());
    });
    if (pendingConflict) {
      // No shared copy to merge from, so the push stops at a conflict and opens the chooser.
      await page.evaluate(async () => {
        const load = (window as unknown as E2EWindow).__wtE2E.load;
        const meta = await load<typeof import('../../src/db/repositories/meta')>(
          '/src/db/repositories/meta.ts',
        );
        const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
        await meta.setDriveVersion('unknown');
        engine.markLocalChange();
        await engine.pushToCloud().catch(() => {});
      });
      const chooseCopy = page.locator('.conflict-overlay');
      await chooseCopy.getByText('This device', { exact: true }).click();
      await chooseCopy.locator('.dialog-actions button').last().click();
      await page.locator('.confirm-overlay .js-confirm-ok').click();
    } else {
      await page.reload();
    }
    await expect(page.locator('#sync-status')).toContainText('Sync failed');
    await openTab(page, 'tab-networth');
    await page.locator('#sync-sub').click();
    const dialog = page.getByRole('alertdialog', { name: 'Drive has data from a newer version' });
    await expect(dialog).toBeVisible();

    const chooser = page.waitForEvent('filechooser');
    await dialog.getByRole('button', { name: 'Replace with a backup' }).click();
    await (
      await chooser
    ).setFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: backup,
    });
    await page.click('.js-restore-ok');
    const confirm = page.locator('.confirm-overlay .js-confirm-ok');
    await expect(confirm).toBeDisabled();
    await page.fill('.js-confirm-word', 'replace');
    await confirm.click();

    await expect(page.getByText('Restore complete.')).toBeVisible();
    await expect(page.locator('#sync-status')).not.toContainText('Sync failed');
    await page.reload();
    await waitForSyncIdle(page);
    await openTab(page, 'tab-settings');
    await expect(page.locator('#settings-tab-advanced')).toBeVisible();
    await expect(page.getByText('Not synced')).toHaveCount(0);
    await context.close();
  });
