import { expect, test, type Locator } from '@playwright/test';
import { chartBackup } from './fixtures/chartBackup';
import {
  ensureCardExpanded,
  expectToast,
  gotoApp,
  openTab,
  preparePage,
  waitForSyncIdle,
} from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

async function expectHighlight(group: Locator): Promise<void> {
  await expect(group).toHaveClass(/tab-indicator-animate/);
  await expect
    .poll(() =>
      group.evaluate((el) => {
        const active = el.querySelector<HTMLElement>(':scope > .active')!;
        return el.style.getPropertyValue('--tab-x') === `${active.offsetLeft}px`;
      }),
    )
    .toBe(true);
}

test('segmented toggles slide their highlight, also after a rebuild', async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-backup');
  await page.setInputFiles('#backup-file-input', {
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(chartBackup())),
  });
  await page.click('.js-restore-ok');
  await expectToast(page, 'backup-msg', 'Restore complete.');
  await waitForSyncIdle(page);

  await openTab(page, 'tab-networth');
  const projections = page.locator('#nw-planning-tabs');
  await projections.getByRole('tab', { name: 'Retirement' }).click();
  await expectHighlight(projections);
  const strategy = page.locator('#dd-strategy-toggle');
  await expectHighlight(strategy);
  // Read both boxes at once, or a rebuild detaches the toggle.
  const offsetInPanel = () =>
    page.evaluate(() => {
      const top = (id: string) => document.getElementById(id)!.getBoundingClientRect().top;
      return top('dd-strategy-toggle') - top('nw-planning-card');
    });
  const before = await offsetInPanel();
  // Slow the slide so it is still running whenever the test looks.
  await page.addStyleTag({
    content: '.tab-indicator-animate::before { transition-duration: 60s !important; }',
  });
  await page.evaluate(() => {
    let last = document.getElementById('dd-strategy-toggle');
    new MutationObserver(() => {
      const el = document.getElementById('dd-strategy-toggle');
      if (el === last) return;
      last = el;
      document.body.dataset.rebuilds = String(Number(document.body.dataset.rebuilds ?? 0) + 1);
    }).observe(document.body, { subtree: true, childList: true });
  });
  const highlightX = () =>
    strategy.evaluate((el) => new DOMMatrix(getComputedStyle(el, '::before').transform).m41);
  const start = await highlightX();
  await strategy.getByRole('button', { name: '% of balance' }).click();
  // The click redraws the panel, and saving the choice redraws it again.
  await expect(page.locator('body')).toHaveAttribute('data-rebuilds', '2');
  await expectHighlight(strategy);
  const end = await strategy.evaluate((el) => parseFloat(el.style.getPropertyValue('--tab-x')));
  await expect.poll(highlightX).toBeGreaterThan(start);
  expect(await highlightX()).toBeLessThan(end);
  expect(await offsetInPanel()).toBeCloseTo(before, 1);
});
