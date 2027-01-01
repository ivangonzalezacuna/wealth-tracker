import type { E2EWindow } from './helpers';
import { expect, test, type Page } from '@playwright/test';
import { chartBackup } from './fixtures/chartBackup';
import { ensureCardExpanded, gotoApp, openTab, preparePage, chooseTheme } from './helpers';

type Win = { start: number; end: number; startValue?: number; endValue?: number };

const monthStart = (month: string) =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);

test.beforeEach(async ({ page }) => {
  await preparePage(page);
  await gotoApp(page);
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-backup');
  await page.setInputFiles('#backup-file-input', {
    name: 'charts.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(chartBackup())),
  });
  await page.locator('.js-restore-ok').click();
  await expect(page.locator('.toast-text').last()).toContainText('Restore complete.');
  await page.getByRole('button', { name: 'Close notification' }).click();
});

async function showChart(page: Page, id: string) {
  const host = page.locator(`#${id}`);
  await host.scrollIntoViewIfNeeded();
  await expect(host.locator('canvas')).toHaveCount(1);
  return (await host.boundingBox())!;
}

async function zoomWindow(page: Page, id: string): Promise<Win | null> {
  return page.evaluate(async (chartId) => {
    const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
      typeof import('../../src/views/charts/registry')
    >('/src/views/charts/registry.ts');
    const dz = (getChart(chartId)?.getOption() as { dataZoom?: Win[] } | undefined)?.dataZoom?.[0];
    return dz
      ? { start: dz.start, end: dz.end, startValue: dz.startValue, endValue: dz.endValue }
      : null;
  }, id);
}

async function wheelZoom(page: Page, id: string) {
  const box = await showChart(page, id);
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Control');
}

async function clickToolbox(page: Page, id: string, title: string) {
  const box = await showChart(page, id);
  const at = await page.evaluate(
    async ([chartId, name]) => {
      const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
        typeof import('../../src/views/charts/registry')
      >('/src/views/charts/registry.ts');
      type El = {
        __title?: string;
        transform?: number[];
        getBoundingRect(): {
          clone(): {
            applyTransform(m: number[]): void;
            x: number;
            y: number;
            width: number;
            height: number;
          };
        };
      };
      const zr = getChart(chartId as string)!.getZr() as unknown as {
        storage: { getDisplayList(update: boolean): El[] };
      };
      const icon = zr.storage.getDisplayList(true).find((el) => el.__title === name);
      if (!icon) return null;
      const r = icon.getBoundingRect().clone();
      if (icon.transform) r.applyTransform(icon.transform);
      return [r.x + r.width / 2, r.y + r.height / 2];
    },
    [id, title],
  );
  expect(at, `toolbox icon "${title}"`).not.toBeNull();
  await page.mouse.click(box.x + at![0], box.y + at![1]);
}

async function pointAt(page: Page, id: string, dataIndex: number) {
  const box = await showChart(page, id);
  const local = await page.evaluate(
    async ([chartId, i]) => {
      const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
        typeof import('../../src/views/charts/registry')
      >('/src/views/charts/registry.ts');
      const chart = getChart(chartId as string)!;
      const opt = chart.getOption() as { series: { data: unknown[] }[] };
      const data = opt.series[0].data;
      const idx = (i as number) < 0 ? data.length + (i as number) : (i as number);
      const raw = data[idx] as unknown;
      if (Array.isArray(raw)) return chart.convertToPixel({ gridIndex: 0 }, raw) as number[];
      const [x, y] = chart.convertToPixel({ gridIndex: 0 }, [idx, 0]) as number[];
      return [x, y - 4];
    },
    [id, dataIndex],
  );
  return { x: box.x + local[0], y: box.y + local[1] };
}

test('history chart zoom, reset, legend, data table and expand', async ({ page }) => {
  await openTab(page, 'tab-networth');
  await showChart(page, 'c-nw-hist');
  expect(await zoomWindow(page, 'c-nw-hist')).toMatchObject({ start: 0, end: 100 });

  await wheelZoom(page, 'c-nw-hist');
  await expect
    .poll(async () => (await zoomWindow(page, 'c-nw-hist'))?.startValue)
    .toBeGreaterThan(monthStart('2023-01'));

  await clickToolbox(page, 'c-nw-hist', 'Reset view');
  await expect.poll(async () => (await zoomWindow(page, 'c-nw-hist'))?.start).toBe(0);

  const legend = page.locator('#c-nw-hist .chart-legend');
  const total = legend.getByRole('button', { name: 'Total net worth' });
  await expect(total).toHaveAttribute('aria-pressed', 'true');
  await total.click();
  await expect(total).toHaveAttribute('aria-pressed', 'false');
  await total.click();
  await expect(total).toHaveAttribute('aria-pressed', 'true');

  await clickToolbox(page, 'c-nw-hist', 'Data table');
  const dialog = page.getByRole('dialog', { name: /data$/ });
  const table = page.locator('#c-nw-hist .chart-dataview-table');
  await expect(table).toBeVisible();
  await expect(dialog.locator('h4')).toHaveCount(0);
  await expect(table).toContainText('Jan 2023');
  await expect(table).toContainText('Jun 2025');
  await page.getByRole('button', { name: 'Close data table' }).click();
  await expect(table).toBeHidden();
  await clickToolbox(page, 'c-nw-hist', 'Data table');
  await expect(table).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(table).toBeHidden();

  await clickToolbox(page, 'c-nw-hist', 'Expand');
  const expanded = () =>
    page.evaluate(
      () =>
        !!document.fullscreenElement?.querySelector('#c-nw-hist') ||
        !!document.querySelector('.chart-expanded #c-nw-hist'),
    );
  await expect.poll(expanded).toBe(true);
  await clickToolbox(page, 'c-nw-hist', 'Exit full screen');
  await expect.poll(expanded).toBe(false);
});

for (const width of [390, 1365]) {
  test(`chart returns skip redundant resizes but adapt to changed dimensions at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.text().startsWith('chart-regression:')) problems.push(message.text());
    });
    await page.evaluate(() =>
      window.addEventListener('error', (event) =>
        console.warn(`chart-regression:${event.message}`),
      ),
    );
    for (const [section, id] of [
      ['portfolio', 'c-port-drift'],
      ['analytics', 'c-an-contrib'],
    ]) {
      await openTab(page, `tab-${section}`);
      await showChart(page, id);
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await page.evaluate(async (id) => {
        const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
          typeof import('../../src/views/charts/registry')
        >('/src/views/charts/registry.ts');
        const chart = getChart(id)!;
        const host = document.getElementById(id)!;
        const resize = chart.resize.bind(chart);
        host.dataset.resizes = '0';
        chart.resize = (...args) => {
          host.dataset.resizes = String(Number(host.dataset.resizes) + 1);
          resize(...args);
        };
      }, id);
      const canvas = await page.locator(`#${id} canvas`).elementHandle();
      await openTab(page, 'tab-log');
      await openTab(page, `tab-${section}`);
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await expect(page.locator(`#${id}`)).toHaveAttribute('data-resizes', '0');
      await openTab(page, 'tab-log');
      await page.setViewportSize({ width: width === 390 ? 800 : 450, height: 700 });
      await openTab(page, `tab-${section}`);
      await expect
        .poll(() =>
          page.evaluate(async (id) => {
            const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
              typeof import('../../src/views/charts/registry')
            >('/src/views/charts/registry.ts');
            const chart = getChart(id)!,
              host = document.getElementById(id)!;
            return (
              Number(host.dataset.resizes) > 0 &&
              chart.getWidth() === host.clientWidth &&
              chart.getHeight() === host.clientHeight
            );
          }, id),
        )
        .toBe(true);
      expect(await canvas!.evaluate((el) => el.isConnected)).toBe(true);
      await page.setViewportSize({ width, height: 900 });
    }
    expect(problems).toEqual([]);
  });
}

test('Analytics refreshes keep existing content stable and interrupted work refreshes on return', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTab(page, 'tab-analytics');
  await showChart(page, 'c-an-contrib');
  await page.evaluate(() => {
    const content = document.getElementById('an-content')!;
    content.dataset.loadingRows = '0';
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node instanceof Element && node.matches('.an-computing'))
            content.dataset.loadingRows = String(Number(content.dataset.loadingRows) + 1);
    }).observe(content, { childList: true });
  });
  const extra = await page
    .locator('#c-an-contrib')
    .evaluate((el) =>
      el.closest<HTMLElement>('.chart-wrap')!.style.getPropertyValue('--chart-head-extra'),
    );
  await chooseTheme(page, 'dark');
  await expect(page.locator('#c-an-contrib canvas')).toHaveCount(1);
  await expect(page.locator('#an-content')).toHaveAttribute('data-loading-rows', '0');
  expect(
    await page
      .locator('#c-an-contrib')
      .evaluate((el) =>
        el.closest<HTMLElement>('.chart-wrap')!.style.getPropertyValue('--chart-head-extra'),
      ),
  ).toBe(extra);
  await page.reload();
  await expect(page.locator('#app-sub')).toContainText('30 snapshots');
  await page.evaluate(() => {
    document.getElementById('tab-analytics')!.click();
    document.getElementById('tab-networth')!.click();
  });
  await openTab(page, 'tab-analytics');
  await expect(page.locator('#an-content')).toHaveAttribute('data-rendered', 'true');
  await expect(page.locator('#an-content .an-computing')).toHaveCount(0);
});

test('contribution batch saves persist all three values across reload', async ({ page }) => {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  await page.fill('#set-contrib-budget', '650');
  await page.selectOption('#set-contribution-interval', 'biweekly');
  await page.selectOption('#set-calibration-interval', 'weekly');
  await page.locator('#btn-save-contributions').click();
  await expect(page.locator('.toast-text').last()).toContainText('Contributions saved');
  await page.reload();
  await ensureCardExpanded(page, 'settings-card-contributions');
  await expect(page.locator('#set-contrib-budget')).toHaveValue('650');
  await expect(page.locator('#set-contribution-interval')).toHaveValue('biweekly');
  await expect(page.locator('#set-calibration-interval')).toHaveValue('weekly');
});

test('clicking a history point opens that snapshot in the log', async ({ page }) => {
  await openTab(page, 'tab-networth');
  await expect(async () => {
    const pt = await pointAt(page, 'c-nw-hist', -2);
    await page.mouse.click(pt.x, pt.y);
    await expect(page.locator('#log-tab-snapshots')).toHaveAttribute('aria-selected', 'true', {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
  const row = page.locator('#snaps-list .snap-row-compact[data-date="2025-05"]');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeInViewport();
});

test('clicking a drift bar opens that holding', async ({ page }) => {
  await openTab(page, 'tab-portfolio');
  const box = await showChart(page, 'c-port-drift');
  const target = await page.evaluate(async () => {
    const { getChart } = await (window as unknown as E2EWindow).__wtE2E.load<
      typeof import('../../src/views/charts/registry')
    >('/src/views/charts/registry.ts');
    const chart = getChart('c-port-drift')!;
    const opt = chart.getOption() as { series: { data: { value: number }[] }[] };
    const v = opt.series[0].data[0].value;
    return chart.convertToPixel({ gridIndex: 0 }, [v / 2, 0]) as number[];
  });
  await page.mouse.click(box.x + target[0], box.y + target[1]);
  const row = page.locator('#port-table .hold-row[aria-expanded="true"]');
  await expect(row).toHaveCount(1);
  await expect(row).toBeInViewport();
});

test('clicking a contributions month filters the ledger to its purchases', async ({ page }) => {
  await openTab(page, 'tab-portfolio');
  await page.locator('#tab-contributions').click();
  const pt = await pointAt(page, 'c-dca-bar', -1);
  await page.mouse.click(pt.x, pt.y);
  await expect(page.locator('#log-tab-transactions')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tx-search')).toHaveValue('2025-06');
  await expect(page.locator('#tx-filter-status')).toContainText('From chart');
  await expect(page.locator('#tx-ledger-list .tx-row:not(.th)')).toHaveCount(2);
});

test('the zoomed dates stay when the grouping changes', async ({ page }) => {
  await openTab(page, 'tab-portfolio');
  await page.locator('#tab-contributions').click();
  await showChart(page, 'c-dca-bar');
  const pick = (name: string) =>
    page.locator('#c-dca-bar-period').getByRole('button', { name }).click();
  const months = () => zoomWindow(page, 'c-dca-bar').then((w) => [w!.startValue, w!.endValue]);

  await wheelZoom(page, 'c-dca-bar');
  const zoomed = await months();
  await pick('Quarter');
  expect(await months()).toEqual(zoomed.map((bar) => Math.floor(bar! / 3)));
  await pick('Year');
  await pick('Month');
  expect(await months()).toEqual(zoomed);
});

test('market movement also opens on the last 24 months', async ({ page }) => {
  await openTab(page, 'tab-analytics');
  await showChart(page, 'c-an-contrib');
  expect(await zoomWindow(page, 'c-an-contrib')).toMatchObject({ startValue: 5, endValue: 28 });
});

test.describe('touch screens', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a tap only shows the tooltip; its button opens the snapshot', async ({ page }) => {
    await openTab(page, 'tab-networth');
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const pt = await pointAt(page, 'c-nw-hist', -2);
    await page.touchscreen.tap(pt.x, pt.y);
    const open = page.locator('#c-nw-hist [data-chart-drill]');
    await expect(open).toBeVisible();
    await expect(page.locator('#log-tab-snapshots')).not.toHaveAttribute('aria-selected', 'true');
    await open.tap();
    await expect(page.locator('#log-tab-snapshots')).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.locator('#snaps-list .snap-row-compact[data-date="2025-05"]'),
    ).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe('Spanish phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 915 } });

  test('a tap at the end of the page does not scroll it', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('wt-lang', 'es'));
    await page.reload();
    await page.waitForSelector('html[data-app-ready="true"]');
    await openTab(page, 'tab-portfolio');
    await showChart(page, 'c-port-drift');
    const scrolled = await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      return window.scrollY;
    });
    expect(scrolled).toBeGreaterThan(0);
    const box = (await page.locator('#c-port-drift').boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 47);
    await expect(page.locator('#c-port-drift [data-chart-drill]')).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });
});
