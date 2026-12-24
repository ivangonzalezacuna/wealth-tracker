import { expect, test, type Page } from '@playwright/test';
import { chartBackup } from './fixtures/chartBackup';
import { gotoApp, preparePage, restoreBackup, waitForSyncIdle, type E2EWindow } from './helpers';

// [hash, sub-tab, subtitle with data, content with data, subtitle with no data]
const ROUTES = [
  ['networth', '', 'Net worth at end of Jun 2025', '15.050', 'No snapshots yet'],
  ['portfolio', 'tab-holdings', 'Holdings across all accounts', '9.600', ''],
  ['portfolio/contributions', 'tab-contributions', 'Into investments and pensions', '9.000', ''],
  ['portfolio/dividends', 'tab-dividends', 'Dividends and interest', '300', ''],
  ['analytics', '', 'Jan 2023 to Jun 2025', '2023', 'No snapshots yet'],
  ['settings', '', 'Accounts, holdings, properties', 'Savings', ''],
  ['settings/planning', '', 'Plans, assumptions and goals', 'Goals', ''],
  ['settings/advanced', '', 'Behaviour, sync, backup, reports', 'Backup', ''],
  ['log', 'log-tab-transactions', '05 Jan 2023 to 20 Jun 2025', 'Dividend', 'No transactions yet'],
  [
    'log/snapshots',
    'log-tab-snapshots',
    'Latest Jun 2025 · 15.050,00\u00a0€',
    '15.050',
    'No snapshots yet',
  ],
] as const;

interface Seen {
  subs: string[];
  tabs: string[];
  empty: string[];
  moved: string[];
}

/** Samples every painted frame: subtitle, selected sub-tab, empty states and moving tabs. */
async function recordFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: Seen = { subs: [], tabs: [], empty: [], moved: [] };
    Object.assign(window, { __frames: seen });
    const add = (list: string[], value: string) => list.includes(value) || list.push(value);
    const sample = () => {
      const sub = document.getElementById('page-sub');
      if (sub?.closest('header')!.getClientRects().length) {
        if (!sub.getClientRects().length) add(seen.subs, 'collapsed');
        else if (sub.textContent) add(seen.subs, sub.textContent);
      }
      const id = location.hash.startsWith('#log') ? 'log-subnav' : 'portfolio-subnav';
      const nav = document.getElementById(id);
      if (nav?.getClientRects().length) {
        const tab = nav.querySelector<HTMLElement>('[aria-selected="true"]');
        if (tab) add(seen.tabs, tab.id);
        for (const el of document.querySelectorAll('.empty-title'))
          if (el.getClientRects().length) add(seen.empty, el.textContent ?? '');
        for (const animation of nav.getAnimations({ subtree: true }))
          if (animation instanceof CSSTransition) add(seen.moved, animation.transitionProperty);
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

const stored = (page: Page) =>
  page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db/index')>('/src/db/index.ts');
    return Promise.all([db.loadSnapshots(), db.loadTransactions()]);
  });

async function reloadOn(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => history.replaceState(null, '', `#${h}`), hash);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await waitForSyncIdle(page);
  // Let late counts and status dots land.
  await page.waitForTimeout(500);
}

async function reloadEveryRoute(page: Page, mode: string): Promise<void> {
  await gotoApp(page);
  await restoreBackup(page, chartBackup());
  const before = await stored(page);
  expect(before.map((rows) => rows.length)).toEqual([30, 90]);
  for (const [hash, tab, subtitle, content] of ROUTES) {
    await test.step(hash, async () => {
      await page.evaluate(async (m) => {
        sessionStorage.setItem('start-mode', m);
        if (!m.startsWith('no-cache')) return;
        const { load } = (window as unknown as E2EWindow).__wtE2E;
        await (await load<typeof import('../../src/cache/db')>('/src/cache/db.ts')).clearCache();
      }, mode);
      await reloadOn(page, hash);
      const locked = mode === 'signed-out' && hash.startsWith('settings');
      await expect(page.locator('.section.active')).toContainText(locked ? 'Sign in' : content);
      const seen = await page.evaluate(() => (window as unknown as { __frames: Seen }).__frames);
      expect.soft(seen, hash).toEqual({
        subs: [subtitle],
        tabs: tab ? [tab] : [],
        empty: [],
        moved: [],
      });
      expect(await stored(page)).toEqual(before);
    });
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2025-07-15T12:00:00Z'));
  await preparePage(page);
  await page.addInitScript(() => {
    const mode = sessionStorage.getItem('start-mode') ?? '';
    if (mode === 'offline') Object.defineProperty(navigator, 'onLine', { get: () => false });
    if (mode === 'disconnected' || mode === 'signed-out') localStorage.removeItem('gtoken');
    if (mode === 'signed-out') localStorage.removeItem('ggranted');
    if (mode === 'no-cache-refocused') {
      const timer = setInterval(() => window.dispatchEvent(new Event('focus')), 1);
      setTimeout(() => clearInterval(timer), 1500);
    }
  });
  await recordFrames(page);
});

for (const mode of [
  'cached',
  'no-cache',
  'no-cache-refocused',
  'offline',
  'disconnected',
  'signed-out',
])
  test(`reload keeps every page in place, ${mode}`, async ({ page }) => {
    await reloadEveryRoute(page, mode);
  });

test.describe('phone', () => {
  test.use({ viewport: { width: 412, height: 915 } });
  test('reload keeps every page in place', async ({ page }) => {
    await reloadEveryRoute(page, 'cached');
  });
});

test('reload with no data shows the empty subtitle', async ({ page }) => {
  await gotoApp(page);
  for (const [hash, , subtitle, , empty] of ROUTES) {
    await reloadOn(page, hash);
    await expect(page.locator('#page-sub')).toHaveText(empty || subtitle);
  }
  expect(await stored(page)).toEqual([[], []]);
});

test('changing the Log address updates the subtitle', async ({ page }) => {
  await gotoApp(page);
  await restoreBackup(page, chartBackup());
  await reloadOn(page, 'log');
  for (const route of [ROUTES[9], ROUTES[8]]) {
    await page.evaluate((hash) => (location.hash = hash), route[0]);
    await expect(page.locator('#page-sub')).toHaveText(route[2]);
  }
});
