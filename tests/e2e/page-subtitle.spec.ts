import { expect, test, type Page } from '@playwright/test';
import { chartBackup } from './fixtures/chartBackup';
import {
  ensureCardExpanded,
  expectToast,
  gotoApp,
  openTab,
  preparePage,
  waitForSyncIdle,
  type E2EWindow,
} from './helpers';

// After a reload the line under the page title must show its final text from the first paint,
// and the stored data must be what it was before.

const NOW = new Date('2025-07-15T12:00:00Z');
const RANGE = '05 Jan 2023 to 20 Jun 2025';

const ROUTES: [hash: string, subtitle: string, emptyText: string][] = [
  ['networth', 'Net worth at end of Jun 2025', 'No snapshots yet'],
  ['portfolio', 'Holdings across all accounts', 'Holdings across all accounts'],
  ['portfolio/contributions', 'Into investments and pensions', 'Into investments and pensions'],
  ['portfolio/dividends', 'Dividends and interest', 'Dividends and interest'],
  ['analytics', 'Jan 2023 to Jun 2025', 'No snapshots yet'],
  ['settings', 'Accounts, holdings, properties', 'Accounts, holdings, properties'],
  ['settings/planning', 'Plans, assumptions and goals', 'Plans, assumptions and goals'],
  ['settings/advanced', 'Behaviour, sync, backup, reports', 'Behaviour, sync, backup, reports'],
  ['log', RANGE, 'No transactions yet'],
  ['log/snapshots', 'Latest Jun 2025 · 15.050,00\u00a0€', 'No snapshots yet'],
];

/** Records every text the subtitle takes, and whether it ever collapsed. */
async function recordSubtitle(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { texts: [] as string[], collapsed: false };
    Object.assign(window, { __sub: seen });
    new MutationObserver(() => {
      const el = document.getElementById('page-sub');
      if (!el) return;
      const text = el.textContent ?? '';
      if (text && seen.texts.at(-1) !== text) seen.texts.push(text);
      const header = el.closest('header')!;
      if (header.getClientRects().length && !el.getClientRects().length) seen.collapsed = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

const recorded = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sub: { texts: string[]; collapsed: boolean } }).__sub,
  );

async function reloadOn(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => history.replaceState(null, '', `#${h}`), hash);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await waitForSyncIdle(page);
}

async function expectSubtitle(page: Page, text: string): Promise<void> {
  await expect(page.locator('#page-sub')).toHaveText(text);
  expect(await recorded(page)).toEqual({ texts: [text], collapsed: false });
}

/** Everything the app stores, read back through its own repositories. */
function storedData(page: Page) {
  return page.evaluate(async () => {
    const { load } = (window as unknown as E2EWindow).__wtE2E;
    const db = await load<typeof import('../../src/db/index')>('/src/db/index.ts');
    const [snapshots, transactions] = await Promise.all([
      db.loadSnapshots(),
      db.loadTransactions(),
    ]);
    return { snapshots, transactions };
  });
}

async function restoreData(page: Page): Promise<void> {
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
}

async function expectData(page: Page, before: Awaited<ReturnType<typeof storedData>>) {
  expect(before.snapshots).toHaveLength(30);
  expect(before.transactions).toHaveLength(90);
  expect(before.snapshots.find((s) => s.date === '2025-06')).toMatchObject({
    broker: 9600,
    cash: 5450,
  });
  expect(await storedData(page)).toEqual(before);
}

for (const [device, viewport] of [
  ['laptop', { width: 1440, height: 900 }],
  ['phone', { width: 412, height: 915 }],
] as const) {
  test.describe(`Subtitle after reload, ${device}`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(NOW);
      await preparePage(page);
      await recordSubtitle(page);
    });

    for (const [hash, subtitle, emptyText] of ROUTES) {
      test(`#${hash} with data`, async ({ page }) => {
        await gotoApp(page);
        await restoreData(page);
        const before = await storedData(page);
        await reloadOn(page, hash);
        await expectSubtitle(page, subtitle);
        await expectData(page, before);
      });

      test(`#${hash} with no data`, async ({ page }) => {
        await gotoApp(page);
        await reloadOn(page, hash);
        await expectSubtitle(page, emptyText);
        expect(await storedData(page)).toEqual({ snapshots: [], transactions: [] });
      });
    }
  });
}

test.describe('Subtitle on other ways of starting', () => {
  const DATA_ROUTES = ROUTES.filter(([, subtitle, empty]) => subtitle !== empty);

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await preparePage(page);
    await page.addInitScript(() => {
      const mode = sessionStorage.getItem('start-mode');
      if (mode === 'offline') Object.defineProperty(navigator, 'onLine', { get: () => false });
      if (mode === 'disconnected' || mode === 'signed-out') localStorage.removeItem('gtoken');
      if (mode === 'signed-out') localStorage.removeItem('ggranted');
      if (mode === 'no-cache-refocused') {
        const timer = setInterval(() => window.dispatchEvent(new Event('focus')), 1);
        setTimeout(() => clearInterval(timer), 1500);
      }
    });
    await recordSubtitle(page);
    await gotoApp(page);
    await restoreData(page);
  });

  for (const mode of ['no-cache', 'no-cache-refocused', 'offline', 'disconnected', 'signed-out']) {
    for (const [hash, subtitle] of DATA_ROUTES) {
      test(`${mode}: #${hash}`, async ({ page }) => {
        const before = await storedData(page);
        await page.evaluate(async (m) => {
          sessionStorage.setItem('start-mode', m);
          if (!m.startsWith('no-cache')) return;
          const { load } = (window as unknown as E2EWindow).__wtE2E;
          const cache = await load<typeof import('../../src/cache/db')>('/src/cache/db.ts');
          await cache.clearCache();
        }, mode);
        await reloadOn(page, hash);
        await expectSubtitle(page, subtitle);
        await expectData(page, before);
      });
    }
  }
});

/** Samples every painted frame for the selected sub-tab, empty states and moving tabs. */
async function recordFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { tabs: [] as string[], empty: [] as string[], moved: [] as string[] };
    Object.assign(window, { __frames: seen });
    const add = (list: string[], value: string) => list.includes(value) || list.push(value);
    const sample = () => {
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

const frames = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __frames: { tabs: string[]; empty: string[]; moved: string[] } })
        .__frames,
  );

const SUB_PAGES: [hash: string, tab: string][] = [
  ['portfolio', 'tab-holdings'],
  ['portfolio/contributions', 'tab-contributions'],
  ['portfolio/dividends', 'tab-dividends'],
  ['log', 'log-tab-transactions'],
  ['log/snapshots', 'log-tab-snapshots'],
];

for (const [device, viewport] of [
  ['laptop', { width: 1440, height: 900 }],
  ['phone', { width: 412, height: 915 }],
] as const) {
  test.describe(`Sub-tabs after reload, ${device}`, () => {
    test.use({ viewport });

    for (const [hash, tab] of SUB_PAGES) {
      test(`#${hash} opens in place`, async ({ page }) => {
        await page.clock.setFixedTime(NOW);
        await preparePage(page);
        await recordFrames(page);
        await gotoApp(page);
        await restoreData(page);
        const before = await storedData(page);
        await reloadOn(page, hash);
        await expect(page.locator(`#${tab}`)).toHaveAttribute('aria-selected', 'true');
        // Let late counts and status dots land before reading the record.
        await page.waitForTimeout(500);
        expect(await frames(page)).toEqual({ tabs: [tab], empty: [], moved: [] });
        await expectData(page, before);
      });
    }
  });
}
