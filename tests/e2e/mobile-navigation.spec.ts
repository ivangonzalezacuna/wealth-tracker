import type { E2EWindow } from './helpers';
import { expect, test, type Page } from '@playwright/test';
import { chartBackup } from './fixtures/chartBackup';
import { ensureCardExpanded, gotoApp, preparePage, waitForSyncIdle } from './helpers';

async function openPhone(page: Page, hash: string) {
  await page.goto(`/#${hash}`);
  await expect(page.locator('#app-sub')).toContainText('30 snapshots');
  await waitForSyncIdle(page);
  const section = hash.split('/')[0];
  await expect(page.locator(`#${section} .section-loading, #${section} .an-computing`)).toHaveCount(
    0,
  );
}

async function wheel(page: Page, delta: number) {
  const target = await page.evaluate(
    (delta) =>
      Math.max(0, Math.min(scrollY + delta, document.documentElement.scrollHeight - innerHeight)),
    delta,
  );
  await page.mouse.move(387, 350);
  await page.mouse.wheel(0, delta);
  await expect
    .poll(() => page.evaluate((target) => Math.abs(scrollY - target), target))
    .toBeLessThanOrEqual(1);
  await nextFrame(page);
}

async function nextFrame(page: Page) {
  // Scroll/resize observers update the dock during the next rendering step.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
}

const body = (page: Page) => page.locator('body');
const HIDDEN = /mobile-nav-hidden/;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparePage(page);
  await gotoApp(page);
  await page.locator('#tab-settings').click();
  await ensureCardExpanded(page, 'settings-card-backup');
  await page.locator('#backup-file-input').setInputFiles({
    name: 'mobile-demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(chartBackup())),
  });
  await page.locator('.js-restore-ok').click();
  await expect(page.locator('.toast-text').last()).toContainText('Restore complete.');
  await page.getByRole('button', { name: 'Dismiss notification' }).last().click();
  await waitForSyncIdle(page);
});

test('dock hides on long pages without reflow and returns upward, on focus and at the end', async ({
  page,
}) => {
  // Pages with less than a screen left below never hide the dock, so it cannot flash.
  for (const hash of ['networth', 'log/snapshots', 'settings/general']) {
    await openPhone(page, hash);
    await page.evaluate(() => scrollTo(0, 0));
    await wheel(page, 120);
    await expect(body(page), hash).not.toHaveClass(HIDDEN);
  }

  await openPhone(page, 'analytics');
  // Analytics is split into tabs on phones, so pad it to guarantee a long page.
  await page.evaluate(() => {
    document
      .getElementById('analytics')!
      .insertAdjacentHTML('beforeend', '<div style="height: 1400px"></div>');
    scrollTo(0, 0);
  });
  await wheel(page, 120);
  await expect(body(page)).toHaveClass(HIDDEN);
  const heights = await page.evaluate(() => {
    const before = document.documentElement.scrollHeight;
    document.body.classList.remove('mobile-nav-hidden');
    const after = document.documentElement.scrollHeight;
    document.body.classList.add('mobile-nav-hidden');
    return [before, after];
  });
  expect(heights[0]).toBe(heights[1]);
  for (let i = 0; i < 3; i++) {
    await wheel(page, -3);
    await wheel(page, 3);
  }
  await expect(body(page)).toHaveClass(HIDDEN);
  await wheel(page, -10);
  await expect(body(page)).not.toHaveClass(HIDDEN);
  await wheel(page, 48);
  await expect(body(page)).toHaveClass(HIDDEN);
  await page.keyboard.press('Tab');
  await expect(body(page)).not.toHaveClass(HIDDEN);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await wheel(page, 200);
  await expect(body(page)).toHaveClass(HIDDEN);

  // URL bars change only the height mid-scroll; that must not reveal the dock.
  await page.setViewportSize({ width: 390, height: 780 });
  await nextFrame(page);
  await expect(body(page)).toHaveClass(HIDDEN);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight - innerHeight - 120));
  await nextFrame(page);
  await expect(body(page)).toHaveClass(HIDDEN);
  // A collapsing URL bar can expose the reserved dock space without any scroll event.
  await page.setViewportSize({ width: 390, height: 880 });
  await expect(body(page)).not.toHaveClass(HIDDEN);
  await expect(page.locator('.nav')).toHaveCSS('transform', 'none');

  await page.setViewportSize({ width: 390, height: 844 });
  await wheel(page, 5000);
  const gap = await page.evaluate(
    () =>
      document.querySelector('.nav')!.getBoundingClientRect().top -
      document.querySelector('.section.active')!.getBoundingClientRect().bottom,
  );
  expect(gap).toBeGreaterThanOrEqual(7);
  expect(gap).toBeLessThanOrEqual(24);
});

test('phone widths fit compact sub-tabs, the snapshot action and toasts above the dock', async ({
  page,
}) => {
  await openPhone(page, 'networth');
  const subnavs = {
    portfolio: '#portfolio-subnav',
    log: '#log-subnav',
    settings: '.settings-tabs',
  };
  for (const width of [320, 390, 640]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.nav')).toHaveCSS('position', 'fixed');
    for (const section of ['networth', 'portfolio', 'analytics', 'settings', 'log']) {
      await page.locator(`#tab-${section}`).click();
      const sizes = await page
        .locator('.nav button')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
      expect(sizes.every((size) => size.width >= 44 && size.height >= 44)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      const selector = subnavs[section as keyof typeof subnavs];
      if (!selector) continue;
      const heights = await page
        .locator(`${selector} > button`)
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      expect(Math.max(...heights)).toBeLessThanOrEqual(24);
      expect((await page.locator(selector).boundingBox())!.height).toBeLessThanOrEqual(30);
    }
    // Transactions puts its actions on their own row; Snapshots shares the tab line.
    await page.locator('#log-tab-snapshots').click();
    const action = page.getByRole('button', { name: 'Add monthly snapshot' });
    const [tabs, box] = await Promise.all([
      page.locator('#log-subnav').boundingBox(),
      action.boundingBox(),
    ]);
    expect(Math.abs(tabs!.y + tabs!.height / 2 - (box!.y + box!.height / 2))).toBeLessThan(2);
    if (width < 360) expect(Math.abs(box!.width - box!.height)).toBeLessThan(2);
    else await expect(action).toHaveText('Snapshot', { useInnerText: true });
    await page.locator('#log-tab-transactions').click();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    const { notify } = await (window as unknown as E2EWindow).__wtE2E.load<
      typeof import('../../src/ui/toast')
    >('/src/ui/toast.ts');
    notify('Mobile layout check');
  });
  const dock = (await page.locator('.nav').boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await page.locator('.toast').boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(dock.y - 8);
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await page.locator('#btn-add-snap').click();
  await page.locator('.snap-dialog-overlay .dialog-fields').hover();
  await page.mouse.wheel(0, 600);
  await nextFrame(page);
  await expect(body(page)).not.toHaveClass(HIDDEN);
  await page.keyboard.press('Escape');

  const viewportMeta = () =>
    page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content);
  await page.setViewportSize({ width: 1280, height: 900 });
  // Wide screens: the same tablist is a fixed sidebar with icons and labels.
  await expect(page.locator('.nav')).toHaveCSS('flex-direction', 'column');
  await expect(page.locator('.nav-icon').first()).toBeVisible();
  await expect(page.locator('.nav')).toHaveAttribute('aria-orientation', 'vertical');
  await expect(page.locator('#btn-add-snap')).toHaveText('Add monthly snapshot', {
    useInnerText: true,
  });
  await expect.poll(viewportMeta).not.toContain('viewport-fit');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(viewportMeta).toContain('viewport-fit=cover');
});

test('warning dots never steal navigation and the affected card carries the warning', async ({
  page,
}) => {
  await openPhone(page, 'networth');
  const portfolioDot = page.locator('#tab-portfolio .attn-dot');
  await page.locator('#tab-portfolio').hover({ position: { x: 8, y: 42 } });
  await expect(page.locator('.info-tip-pop')).toHaveCount(0);
  await portfolioDot.hover();
  await expect(page.locator('.info-tip-pop')).toBeVisible();
  await expect(page.locator('.info-tip-pop')).toHaveCSS('z-index', '101');
  await portfolioDot.click();
  await expect(page).toHaveURL(/#portfolio$/);
  const driftCard = page.locator('#port-alloc-card');
  await expect(driftCard).toHaveClass(/attn-card--(warn|alert)/);
  await expect(driftCard.locator('.drift-chip')).toContainText('drift');
  await page.locator('#tab-contributions').click();
  await page.locator('#tab-holdings .attn-dot').click();
  await expect(page.locator('#tab-holdings')).toHaveAttribute('aria-selected', 'true');
});

test('chart tooltips stay below the dock and close on scroll', async ({ page }) => {
  await openPhone(page, 'analytics');
  const host = page.locator('#analytics .chart-host').first();
  await host.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, -200));
  await expect(host.locator('canvas').first()).toBeVisible();
  const tip = host.locator('div[style*="z-index: var(--z-popover)"]');
  await expect(async () => {
    await page.mouse.move(5, 5);
    await host.hover({ position: { x: 150, y: 120 } });
    await expect(tip).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.evaluate(() => scrollBy(0, 120));
  await expect(tip).toBeHidden();
});

test('tab icons keep a consistent size and active highlights slide between tabs', async ({
  page,
  browserName,
}) => {
  await openPhone(page, 'portfolio');
  const boxes = await page
    .locator('.nav-icon')
    .evaluateAll((els) =>
      els
        .map((el) => (el as SVGGraphicsElement).getBBox())
        .map((b) => [b.x, b.y, b.width, b.height]),
    );
  // Icons are frameless 24px glyphs: bounds differ per icon and slightly per engine for arcs,
  // so check they stay inside the viewBox and have a similar visual size.
  expect(boxes).toHaveLength(5);
  for (const [x, y, width, height] of boxes) {
    expect(x).toBeGreaterThanOrEqual(1);
    expect(y).toBeGreaterThanOrEqual(1);
    expect(x + width).toBeLessThanOrEqual(23);
    expect(y + height).toBeLessThanOrEqual(23);
    expect(Math.max(width, height)).toBeGreaterThanOrEqual(15);
    expect(Math.max(width, height)).toBeLessThanOrEqual(20.5);
  }
  if (browserName === 'chromium')
    expect(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('-webkit-tap-highlight-color'),
      ),
    ).toBe('rgba(0, 0, 0, 0)');
  const indicator = (selector: string) =>
    page.locator(selector).evaluate((el) => {
      const active = el.querySelector<HTMLElement>(':scope > [aria-selected="true"]')!;
      return {
        x: el.style.getPropertyValue('--tab-x'),
        activeX: `${active.offsetLeft}px`,
        transition: getComputedStyle(el, '::before').transitionDuration,
      };
    });
  await expect(page.locator('.nav')).toHaveClass(/tab-indicator-animate/);
  await expect(page.locator('#portfolio-subnav')).toHaveClass(/tab-indicator-animate/);
  const before = await indicator('#portfolio-subnav');
  expect(before.x).toBe(before.activeX);
  expect(before.transition).toContain('0.22s');
  await page.locator('#tab-dividends').click();
  await expect
    .poll(async () => {
      const state = await indicator('#portfolio-subnav');
      return state.x === state.activeX && state.x !== before.x;
    })
    .toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => (await indicator('#portfolio-subnav')).transition).toBe('0s');
});

test('Settings sub-tabs keep drafts and reselecting returns to the top', async ({ page }) => {
  await openPhone(page, 'settings/planning');
  const card = page.locator('#settings-card-contributions');
  if (await card.evaluate((el) => el.classList.contains('collapsed')))
    await card.locator('.js-card-toggle').click();
  await page.locator('#set-contrib-budget').fill('765');
  await page.locator('#settings-tab-advanced').click();
  await page.locator('#settings-tab-planning').click();
  await expect(page.locator('#set-contrib-budget')).toHaveValue('765');
  await page.evaluate(() => scrollTo(0, 150));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(150);
  await page.locator('#tab-settings').click();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('#set-contrib-budget')).toHaveValue('765');
  await page.locator('#settings-tab-planning').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#settings-tab-advanced')).toBeFocused();
  await expect(page).toHaveURL(/#settings\/advanced$/);
});

test('the privacy page colours the status bar like the chosen theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('wt-theme', 'dark'));
  await page.goto('/privacy.html');
  for (const meta of await page.locator('meta[name="theme-color"]').all())
    await expect(meta).toHaveAttribute('content', '#171d23');
});
