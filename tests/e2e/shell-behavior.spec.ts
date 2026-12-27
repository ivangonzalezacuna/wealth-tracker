import type { E2EWindow } from './helpers';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, importCsvFixture, preparePage, waitForSyncIdle } from './helpers';

test.use({ viewport: { width: 900, height: 800 } });

test.describe('Theme menu', () => {
  test.beforeEach(async ({ page }) => {
    await preparePage(page);
  });

  const pick = async (page: Page, choice: string) => {
    if (!(await page.locator('#header-menu').isVisible())) await page.click('#btn-header-menu');
    await page.click(`[data-theme-choice="${choice}"]`);
  };

  test('switches between light, dark and system from the header menu', async ({ page }) => {
    await gotoApp(page);

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
    await page.click('#btn-header-menu');
    await expect(page.locator('#btn-header-menu')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-theme-choice="system"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );

    for (const choice of ['light', 'dark', 'system']) {
      await pick(page, choice);
      await expect(page.locator('html')).toHaveAttribute('data-theme', choice);
      await expect(page.locator(`[data-theme-choice="${choice}"]`)).toHaveAttribute(
        'aria-checked',
        'true',
      );
    }

    await page.keyboard.press('Escape');
    await expect(page.locator('#header-menu')).toBeHidden();
    await expect(page.locator('#btn-header-menu')).toBeFocused();
  });

  test('persists the selected dark theme across a page reload', async ({ page }) => {
    await gotoApp(page);
    await pick(page, 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.reload();
    await expect(page.locator('#tab-networth')).toBeVisible();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.click('#btn-header-menu');
    await expect(page.locator('[data-theme-choice="dark"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

test.describe('Auth state', () => {
  test('unauthenticated with no prior grant shows sign-in controls and hides sign-out', async ({
    page,
  }) => {
    await page.route('https://accounts.google.com/**', (route) =>
      route.fulfill({ status: 200, body: '', contentType: 'application/javascript' }),
    );

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('#btn-signin-screen')).toBeVisible();
    await expect(page.locator('.nav')).not.toBeVisible();
  });

  test('signed-in state shows correct shell controls', async ({ page }) => {
    await preparePage(page);
    await gotoApp(page);

    await expect(page.locator('#sync-status')).toBeVisible();
    await expect(page.locator('#btn-signin-global')).not.toBeVisible();
    await page.click('#btn-header-menu');
    await expect(page.locator('#btn-signout')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#auth-prompt')).not.toBeVisible();
  });

  test('a browser set up before but without a token stays editable and offers to connect', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('ggranted', '1'));
    await page.route('https://accounts.google.com/**', (route) =>
      route.fulfill({ status: 200, body: '', contentType: 'application/javascript' }),
    );
    const driveCalls: string[] = [];
    await page.route('https://www.googleapis.com/**', (route) => {
      driveCalls.push(route.request().url());
      return route.fulfill({ status: 401, body: '{}', contentType: 'application/json' });
    });

    await gotoApp(page);

    const chip = page.locator('#sync-status');
    await expect(chip).toContainText('Not connected');
    await expect(chip).toHaveAttribute('data-action', 'sync');
    await expect(page.locator('#btn-signin-global')).not.toBeVisible();
    await expect(page.locator('#auth-prompt')).not.toBeVisible();
    await page.click('#btn-header-menu');
    await expect(page.locator('#btn-signout')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(driveCalls).toEqual([]);
  });

  test('clicking sign-out triggers a page reload clearing the session', async ({ page }) => {
    await preparePage(page);
    await gotoApp(page);
    await page.click('#btn-header-menu');
    await expect(page.locator('#btn-signout')).toBeVisible();

    await Promise.all([page.waitForEvent('load'), page.click('#btn-signout')]);

    await expect(page.locator('#tab-networth')).toBeVisible();
  });
});

test.describe('Offline shell behavior', () => {
  test.beforeEach(async ({ page }) => {
    await preparePage(page);
  });

  test('all primary tabs remain accessible while offline', async ({ page, context }) => {
    await gotoApp(page);

    await context.setOffline(true);

    for (const tabId of [
      'tab-networth',
      'tab-portfolio',
      'tab-analytics',
      'tab-log',
      'tab-settings',
    ]) {
      await page.click(`#${tabId}`);
      await expect(page.locator(`#${tabId}`)).toBeVisible();
    }

    await context.setOffline(false);
  });

  test('sync chip cannot be triggered while offline and the shell keeps working', async ({
    page,
    context,
  }) => {
    await gotoApp(page);
    const chip = page.locator('#sync-status');
    await expect(chip).toBeVisible();

    await context.setOffline(true);

    await expect(chip).toContainText('Offline');
    await expect(chip).toHaveAttribute('aria-disabled', 'true');
    await expect(chip).not.toHaveAttribute('data-action', /.+/);
    await expect(page.locator('#tab-networth')).toBeVisible();
    await expect(page.locator('#tab-portfolio')).toBeVisible();

    await context.setOffline(false);
  });
});

test.describe('Sidebar foot', () => {
  test('keeps the sync status clear of a data line that wraps', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await preparePage(page);
    await gotoApp(page);

    const chip = page.locator('#sync-status');
    const line = page.locator('#app-sub');
    await expect(chip).toBeVisible();
    await line.evaluate((el) => {
      el.textContent = 'Transactions imported 30 Nov 2026 · 335 snapshots · latest Nov 2026';
    });

    await expect
      .poll(async () => {
        const [a, b] = await Promise.all([chip.boundingBox(), line.boundingBox()]);
        return b!.y - (a!.y + a!.height);
      })
      .toBeGreaterThanOrEqual(0);
  });
});

test.describe('Phone header', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  test('the focus outline clears the sync ring', async ({ page }) => {
    await preparePage(page);
    await gotoApp(page);
    const offset = await page.evaluate(() => {
      const button = document.getElementById('btn-header-menu')!;
      button.dataset.ring = 'solid';
      button.focus({ focusVisible: true } as FocusOptions);
      return getComputedStyle(button).outlineOffset;
    });
    expect(offset).toBe('7px');
  });

  test('the syncing ring never widens the page', async ({ page }) => {
    await preparePage(page);
    await gotoApp(page);
    const overflow = await page.evaluate(async () => {
      const button = document.getElementById('btn-header-menu')!;
      button.dataset.sync = 'muted';
      button.dataset.ring = 'spin';
      const root = document.documentElement;
      let widest = 0;
      for (let frame = 0; frame < 60; frame++) {
        await new Promise(requestAnimationFrame);
        widest = Math.max(widest, root.scrollWidth - root.clientWidth);
      }
      return widest;
    });
    expect(overflow).toBe(0);
  });

  test('after sign-out the status word says read-only, with no header button', async ({ page }) => {
    await preparePage(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) {
        localStorage.removeItem('gtoken');
        localStorage.removeItem('ggranted');
      } else sessionStorage.setItem('seeded', '1');
    });
    await gotoApp(page);
    await importCsvFixture(page);
    await page.click('#tab-log');
    await page.click('[data-logview="transactions"]');
    await expect(page.locator('#page-sub')).toHaveText(/^\d{2} \w{3} \d{4} to \d{2} \w{3} \d{4}$/);
    await page.click('#btn-header-menu');
    await Promise.all([page.waitForEvent('load'), page.click('#btn-signout')]);

    await expect(page.locator('#sync-sub')).toHaveText('Read-only');
    const ring = await page
      .locator('#btn-header-menu')
      .evaluate((el) => getComputedStyle(el, '::before').borderTopStyle);
    expect(ring).toBe('dotted');
    await expect(page.locator('#btn-signin-global')).toBeHidden();
  });
});

test.describe('Tablet rail', () => {
  test.use({ viewport: { width: 800, height: 900 } });

  test('offline changes and waiting ones look different without the label', async ({ page }) => {
    await preparePage(page);
    await gotoApp(page);
    await waitForSyncIdle(page);
    const borders = await page.evaluate(async () => {
      const load = (window as unknown as E2EWindow).__wtE2E.load;
      const header =
        await load<typeof import('../../src/ui/headerStatus')>('/src/ui/headerStatus.ts');
      const chip = document.getElementById('sync-status')!;
      return (['offline', 'pending'] as const).map((status) => {
        const input = { status, pending: true, busy: false, lastOkAt: null, now: Date.now() };
        header.renderSyncChip(chip, header.syncChipView(input));
        return getComputedStyle(chip).borderTopStyle;
      });
    });
    expect(borders).toEqual(['dashed', 'none']);
  });
});
