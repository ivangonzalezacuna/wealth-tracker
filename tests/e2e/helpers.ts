import { expect, type Page } from '@playwright/test';
import path from 'node:path';
import type { BackupFile } from '../../src/backup/exportImport';

/**
 * Test-only handles the e2e build exposes (src/e2e/hooks.ts). Inside page.evaluate, use
 * `(window as unknown as E2EWindow).__wtE2E.load<typeof import('...')>('/src/...')` to get a
 * source module. Module instances are the app's own, so state is shared with the running app.
 */
export interface E2EWindow {
  __wtE2E: { load<T = unknown>(path: string): Promise<T> };
}

export const CSV_FIXTURE = path.resolve(
  process.cwd(),
  'tests',
  'e2e',
  'fixtures',
  'trade-republic-sample.csv',
);

export const INVALID_DATE_CSV_FIXTURE = path.resolve(
  process.cwd(),
  'tests',
  'e2e',
  'fixtures',
  'trade-republic-invalid-date.csv',
);

export function monthOffsetValue(offsetMonths: number): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offsetMonths);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function dayOffsetValue(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function formatUiMoney(value: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatUiMonth(month: string): string {
  const [year, mm] = month.split('-');
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${monthNames[Number(mm) - 1]} ${year}`;
}

export function formatUiDay(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${day}T12:00:00`));
}

export async function preparePage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem(
      'gtoken',
      JSON.stringify({
        access_token: 'e2e-token',
        expires_at: Date.now() + 1000 * 60 * 60,
      }),
    );
    localStorage.setItem('ggranted', '1');
  });
  await page.route('https://accounts.google.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      body: '',
      contentType: 'application/javascript',
    });
  });
  await page.route('https://www.googleapis.com/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/drive/v3/files?')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ files: [] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'file-e2e',
        modifiedTime: '2026-01-01T00:00:00.000Z',
      }),
    });
  });
}

export async function gotoApp(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Boot is finished only once data is loaded and rendered (see markAppReady in src/main.ts).
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('#tab-networth')).toBeVisible();
}

export async function waitForSyncIdle(page: Page): Promise<void> {
  await expect(page.locator('#sync-status[aria-busy="true"]')).toHaveCount(0, {
    timeout: 15_000,
  });
}

/** Waits for the delayed Drive upload, which blocks saves and redraws lists. Needs uploads to work. */
export async function waitForSynced(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const { load } = (window as unknown as E2EWindow).__wtE2E;
          const engine = await load<typeof import('../../src/sync/engine')>('/src/sync/engine.ts');
          const lock = await load<typeof import('../../src/sync/lock')>('/src/sync/lock.ts');
          return !(await engine.hasPendingLocalChanges()) && !engine.isSyncing() && !lock.isBusy();
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
  await waitForSyncIdle(page);
}

export async function openTab(page: Page, tabId: string): Promise<void> {
  await page.click(`#${tabId}`);
}

export async function expectToast(page: Page, source: string, text: string): Promise<void> {
  await expect(
    page.locator(`.toast-host .toast[data-source="${source}"] .toast-text`).last(),
  ).toContainText(text);
}

export async function saveSettings(page: Page, section: string, message: string): Promise<void> {
  const sources: Record<string, string> = { 'fx-integration': 'fx-int', 'cost-basis': 'costbasis' };
  const button = page.locator(`#btn-save-${section}`);
  await expect(button).toHaveAttribute('data-dirty', 'true');
  await button.click();
  await expectToast(page, `${sources[section] || section}-msg`, message);
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('data-dirty', 'false');
  await expect(button).toHaveAttribute('title', 'No changes to save');
}

export async function ensureCardExpanded(page: Page, cardId: string): Promise<void> {
  const card = page.locator(`#${cardId}`);
  await expect(card).toBeAttached();
  await expect(async () => {
    const panelId = await card.evaluate((el) => {
      const panel = el.closest<HTMLElement>('[role="tabpanel"]');
      return panel?.hidden ? panel.id : null;
    });
    if (panelId) await page.click(`[role="tab"][aria-controls="${panelId}"]`);
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  const isCollapsed = await card.evaluate((el) => el.classList.contains('collapsed'));
  if (isCollapsed) {
    await card.locator('.js-card-toggle').click();
  }
}

export async function addAccount(
  page: Page,
  opts: {
    label: string;
    institution?: string;
    annualReturnPct?: number;
    primary?: boolean;
    locked?: boolean;
    lockedUntil?: string;
    country?: string;
    group?: string;
    currency?: string;
  },
): Promise<void> {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-accounts');
  await page.click('#btn-add-acct');
  await page.fill('#acctd-label', opts.label);
  await page.selectOption('#acctd-type', 'investment');
  if (opts.institution) await page.fill('#acctd-institution', opts.institution);
  if (opts.country) await page.fill('#acctd-country', opts.country);
  if (opts.currency) await page.fill('#acctd-currency', opts.currency);
  if (opts.annualReturnPct != null || opts.primary || opts.locked) {
    await openDialogTab(page, 'tracking');
    if (opts.annualReturnPct != null)
      await page.fill('#acctd-return', String(opts.annualReturnPct));
    if (opts.primary) await page.check('#acctd-primary');
    if (opts.locked) {
      await page.check('#acctd-locked');
      if (opts.lockedUntil) await page.fill('#acctd-locked-until', opts.lockedUntil);
    }
  }
  if (opts.group) {
    await openDialogTab(page, 'appearance');
    await page.fill('#acctd-group', opts.group);
  }
  await page.click('.js-acctd-submit');
  await expect(page.locator('#settings-accounts-tbl')).toContainText(opts.label);
  await saveSettings(page, 'accts', 'Accounts saved');
}

export async function openDialogTab(page: Page, tab: string): Promise<void> {
  await page.locator(`[data-dtab="${tab}"]`).click();
}

/** Phones hide the row icons; tapping the row opens the same editor. */
export async function openAccountEditor(page: Page, index: number): Promise<void> {
  const edit = page.locator(`.js-edit-acct[data-idx="${index}"]`);
  if (await edit.isVisible()) await edit.click();
  else await page.locator(`.settings-acct-row[data-idx="${index}"] .settings-item-title`).click();
}

export async function openAccountStatus(page: Page, index: number): Promise<void> {
  await openAccountEditor(page, index);
}

export async function addGoal(
  page: Page,
  opts: { label: string; targetNetWorth: string; targetDate?: string },
): Promise<void> {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-goal');
  await page.click('#btn-add-goal');
  await page.fill('#goald-label', opts.label);
  await page.fill('#goald-target', opts.targetNetWorth);
  if (opts.targetDate) {
    await page.locator('#goald-date').evaluate((el, value) => {
      const input = el as HTMLInputElement;
      input.value = String(value);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, opts.targetDate);
  }
  await page.click('.js-goald-submit');
  await expect(page.locator('#settings-goals-tbl')).toContainText(opts.label);
  await saveSettings(page, 'goal', 'Goals saved');
}

export async function setSnapshotEur(page: Page, eur: boolean): Promise<void> {
  await page.click(`[data-eur="${eur ? 1 : 0}"]`);
  await expect(page.locator('#snapd-eur')).toBeChecked({ checked: eur });
}

export async function addSnapshot(
  page: Page,
  opts: { month: string; note?: string; accountValues?: Record<string, string | number> },
): Promise<void> {
  await openTab(page, 'tab-log');
  await waitForSyncIdle(page);
  await page.click('#btn-add-snap');
  await expect(page.locator('#snapd-date')).toBeVisible();
  await page.fill('#snapd-date', opts.month);
  await expect(page.locator('#snapd-date')).toHaveValue(opts.month);
  if (opts.note) await page.fill('#snapd-notes', opts.note);
  if (await page.locator('#snapd-eur').count()) await setSnapshotEur(page, true);
  for (const input of await page.locator('[data-account-key]').all()) {
    if (!(await input.inputValue()).trim()) await input.fill('0');
  }
  for (const [label, value] of Object.entries(opts.accountValues ?? {})) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await page.getByLabel(new RegExp(`^${escaped} \\([A-Z]{3}\\)$`)).fill(String(value));
  }
  await waitForSyncIdle(page);
  await page.click('.js-snapd-submit');
  await expect(page.locator('.snapd-review')).toBeVisible();
  // A background sync can start between the idle check and the click; the dialog then keeps
  // the draft and asks to retry, so retry like a user would.
  await expect
    .poll(async () => {
      await waitForSyncIdle(page);
      const submit = page.locator('.js-snapd-submit');
      if ((await submit.isVisible()) && (await submit.isEnabled())) await submit.click();
      if (await page.locator('.snap-dialog-overlay').count()) return '';
      return (await page.locator('.toast').allInnerTexts()).join(' ');
    })
    .toContain('saved');
  await waitForSyncIdle(page);
}

export async function addHolding(
  page: Page,
  opts: {
    isin: string;
    shortName: string;
    name: string;
    targetPct?: number;
    ter?: number;
    notes?: string;
    acc?: boolean;
    active?: boolean;
  },
): Promise<void> {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-holdings');
  await page.click('#btn-add-hold');
  await page.fill('#holdd-isin', opts.isin);
  await page.fill('#holdd-short-name', opts.shortName);
  await page.fill('#holdd-name', opts.name);
  if (opts.ter != null) await page.fill('#holdd-f-ter', String(opts.ter));
  if (opts.acc === false) await page.click('[data-seg-for="holdd-f-acc"] [data-seg=""]');
  if (opts.active === false) await page.click('[data-status-badge]');
  if (opts.targetPct != null || opts.notes) {
    await openDialogTab(page, 'plan');
    if (opts.targetPct != null) await page.fill('#holdd-target-pct', String(opts.targetPct));
    if (opts.notes) await page.fill('#holdd-notes', opts.notes);
  }
  await page.click('.js-holdd-submit');
  await expect(page.locator('#settings-holdings-tbl')).toContainText(opts.shortName);
}

export async function saveHoldings(page: Page): Promise<void> {
  await ensureCardExpanded(page, 'settings-card-holdings');
  if (await page.locator('#btn-save-holds').isEnabled()) {
    await saveSettings(page, 'holds', 'Holdings saved');
  }
}

export async function setContributionsSettings(
  page: Page,
  opts: { amount: string; contributionInterval: string; calibrationInterval: string },
): Promise<void> {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-contributions');
  await page.fill('#set-contrib-budget', opts.amount);
  await page.selectOption('#set-contribution-interval', opts.contributionInterval);
  await page.selectOption('#set-calibration-interval', opts.calibrationInterval);
  if (await page.locator('#btn-save-contributions').isEnabled()) {
    await saveSettings(page, 'contributions', 'Contributions saved');
  }
}

export async function importCsvFixture(
  page: Page,
  fixturePath: string = CSV_FIXTURE,
): Promise<void> {
  await openCsvImportPreview(page, fixturePath);
  await page.click('#btn-confirm-import');
  await expect(page.locator('.toast').filter({ hasText: 'imported' }).first()).toBeVisible();
}

export async function openCsvImportPreview(
  page: Page,
  fixturePath: string = CSV_FIXTURE,
): Promise<void> {
  await openTab(page, 'tab-log');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await waitForSyncIdle(page);
    await page.setInputFiles('#csv-file-input', fixturePath);
    const result = await page
      .waitForFunction(
        () => {
          if (document.getElementById('btn-confirm-import')) return 'ready';
          const msg = document.getElementById('import-msg')?.textContent ?? '';
          if (
            msg.includes('A sync is already in progress.') ||
            msg.includes('A sync or save is in progress. Try again in a moment.')
          ) {
            return 'busy';
          }
          return null;
        },
        undefined,
        { timeout: 15_000 },
      )
      .then((handle) => handle.jsonValue() as Promise<'ready' | 'busy'>);
    if (result === 'ready') {
      await expect(page.locator('#btn-confirm-import')).toBeVisible();
      return;
    }
  }
  throw new Error('CSV import preview did not become ready before sync settled.');
}

export function snapshotRow(page: Page, month: string) {
  return page.locator(`.snap-row-compact[data-date="${month}"]`);
}

export async function addManualTransaction(
  page: Page,
  opts: { date: string; type?: string; amount: string; tax?: string; note?: string },
): Promise<void> {
  await openTab(page, 'tab-log');
  await openTransactionDialog(page);
  await page.fill('#txd-date', opts.date);
  await page.selectOption('#txd-type', opts.type ?? 'INTEREST');
  await page.fill('#txd-amount', opts.amount);
  if (opts.tax != null) await page.fill('#txd-tax', opts.tax);
  if (opts.note) await page.fill('#txd-note', opts.note);
  await page.click('.js-txd-submit');
  await expect(page.locator('.toast').filter({ hasText: 'Transaction' }).first()).toBeVisible();
}

/**
 * Retry only a known sync-lock race; unexpected dialog failures must surface.
 */
export async function openTransactionDialog(page: Page): Promise<void> {
  await waitForSyncIdle(page);
  await expect(page.locator('#btn-add-tx')).toBeVisible();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.click('#btn-add-tx');
    const overlay = page.locator('.tx-dialog-overlay');
    try {
      await expect(overlay).toBeVisible({ timeout: 2_000 });
      await expect(page.locator('#txd-date')).toBeVisible({ timeout: 2_000 });
      return;
    } catch (error) {
      const msg = (await page.locator('#tx-msg').textContent()) ?? '';
      if (
        msg.includes('A sync or save is in progress') ||
        msg.includes('A sync is already in progress')
      ) {
        await waitForSyncIdle(page);
        continue;
      }
      throw error;
    }
  }
  throw new Error('Transaction dialog did not open after retries.');
}

export function txRow(page: Page, text: string) {
  return page.locator('#tx-ledger-list .tx-row').filter({ hasText: text }).first();
}

/** Theme controls sit in the sidebar on wide screens and in the header menu elsewhere. */
export async function chooseTheme(page: Page, theme: string): Promise<void> {
  const side = page.locator(`[data-side-theme="${theme}"]`);
  if (await side.isVisible()) return side.click();
  if (!(await page.locator('#header-menu').isVisible()))
    await page.locator('#btn-header-menu').click();
  await page.locator(`[data-theme-choice="${theme}"]`).click();
}

export async function signOut(page: Page): Promise<void> {
  const side = page.locator('#btn-side-signout');
  if (await side.isVisible()) return side.click();
  await page.locator('#btn-header-menu').click();
  await page.locator('#btn-signout').click();
}

/** Picks a month in the account lifecycle grid, paging back to its year first. */
export async function pickMonth(page: Page, month: string): Promise<void> {
  const cell = page.locator(`.lifecycle-months [data-month="${month}"]`);
  const year = page.locator('.lifecycle-months .month-strip-year');
  while ((await year.textContent())! > month.slice(0, 4))
    await page.locator('.lifecycle-months [data-year="-1"]').click();
  await cell.click();
}

/** Restores a backup through Settings and waits for the sync that follows. */
export async function restoreBackup(page: Page, backup: BackupFile): Promise<void> {
  await openTab(page, 'tab-settings');
  await ensureCardExpanded(page, 'settings-card-backup');
  await page.setInputFiles('#backup-file-input', {
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.click('.js-restore-ok');
  await expectToast(page, 'backup-msg', 'Restore complete.');
  await waitForSyncIdle(page);
}
