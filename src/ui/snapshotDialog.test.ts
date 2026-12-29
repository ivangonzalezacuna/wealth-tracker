/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshotDialog, type SnapshotDialogFxPrefetchResult } from './snapshotDialog';
import type { Account, Holding, PortfolioData, Snapshot } from '../types';
import { fmtEur2, fmtMoney2 } from '../utils';
import { lastLoggableMonth, shiftMonth } from '../model/monthCalendar';
import { positionKey } from '../model/snapshotPositions';
import { FAKE_ISINS } from '../../tests/fixtures/snapshot-import/synthetic';

const accounts: Account[] = [
  { id: 'cash', label: 'Cash account' },
  {
    id: 'broker',
    label: 'Broker',
    currency: 'USD',
    moneyType: 'investment',
    isPrimaryInvestment: true,
  },
];

const configHoldings: Holding[] = [
  {
    isin: 'IE00B4L5Y983',
    name: 'World ETF',
    shortName: 'WORLD',
    color: '#111111',
    kind: 'fund',
    acc: true,
    active: true,
    targetPct: 100,
    assetClass: 'equity',
    region: 'world',
    foldInto: '',
    order: 1,
  },
  {
    isin: 'IE00B3F81R35',
    name: 'Legacy ETF',
    shortName: 'LEGACY',
    color: '#222222',
    kind: 'fund',
    acc: true,
    active: false,
    assetClass: 'bond',
    region: 'eu',
    foldInto: '',
    order: 2,
  },
];

const holdings: PortfolioData['etfs'] = {
  IE00B4L5Y983: {
    isin: 'IE00B4L5Y983',
    shortName: 'WORLD',
    name: 'World ETF',
    color: '#111111',
    acc: true,
    active: true,
    shares: 10,
    cost: 1000,
    divNet: 0,
    taxPaid: 0,
    buys: 0,
    realizedPnL: 0,
    totalFees: 0,
    exited: false,
  },
  IE00B3F81R35: {
    isin: 'IE00B3F81R35',
    shortName: 'LEGACY',
    name: 'Legacy ETF',
    color: '#222222',
    acc: true,
    active: false,
    shares: 5,
    cost: 500,
    divNet: 0,
    taxPaid: 0,
    buys: 0,
    realizedPnL: 0,
    totalFees: 0,
    exited: false,
  },
};

function getOverlay() {
  return document.querySelector('.snap-dialog-overlay') as HTMLElement | null;
}
function getSubmit() {
  return document.querySelector('.js-snapd-submit') as HTMLElement | null;
}
function getCancel() {
  return document.querySelector('.js-snapd-cancel') as HTMLElement | null;
}
function addHolding(isin: string) {
  const search = document.querySelector<HTMLInputElement>('[data-add-existing]')!;
  search.value = isin;
  search.dispatchEvent(new Event('change', { bubbles: true }));
}
async function reviewDraft() {
  getSubmit()!.click();
  await vi.waitFor(() => expect(getSubmit()!.textContent).toBe('Save snapshot'));
}
async function saveDraft() {
  await reviewDraft();
  getSubmit()!.click();
}
function fxPrefetchResult(
  overrides: Partial<SnapshotDialogFxPrefetchResult> = {},
): SnapshotDialogFxPrefetchResult {
  return {
    needed: true,
    disabled: false,
    attempted: 1,
    resolved: 1,
    failed: 0,
    rates: { USD: 0.9 },
    ...overrides,
  };
}
function setField(id: string, value: string) {
  let el = document.getElementById(id) as HTMLInputElement | null;
  if (!el && id.startsWith('snapd-etf-')) {
    const match = /^snapd-etf-(.+)-([A-Z0-9]+)$/.exec(id)!;
    const selector = `[data-position-account="${match[1]}"][data-etf-isin="${match[2]}"]`;
    el = document.querySelector<HTMLInputElement>(selector);
    if (!el) {
      const search = document.querySelector<HTMLInputElement>(`#snapd-existing-${match[1]}`)!;
      search.value = match[2];
      search.dispatchEvent(new Event('change', { bubbles: true }));
      el = document.querySelector<HTMLInputElement>(selector);
    }
  }
  expect(el, `Missing snapshot field ${id}`).not.toBeNull();
  el!.value = value;
  el!.dispatchEvent(new Event('input', { bubbles: true }));
}
function baseOpts(extra: Partial<Parameters<typeof snapshotDialog>[0]> = {}) {
  return {
    accounts,
    holdings,
    configHoldings,
    onReview: async (draft: Snapshot) => ({ snapshot: draft }),
    ...extra,
  };
}

function nextMonth(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function depotRows(label: string): string {
  const depot = Array.from(document.querySelectorAll('.snapd-review .snapd-depot')).find((el) =>
    el.querySelector('summary .snapd-row-name')!.textContent!.startsWith(label),
  );
  return depot?.querySelector('.snapd-depot-rows')!.textContent ?? '';
}

describe('snapshotDialog', () => {
  const scopedAccounts: Account[] = [
    { id: 'cash', label: 'Cash' },
    {
      id: 'spain',
      label: 'Spain',
      moneyType: 'investment',
      currency: 'USD',
      isPrimaryInvestment: true,
    },
    { id: 'france', label: 'France', moneyType: 'investment', currency: 'EUR' },
  ];
  const scopedOpts = (extra: Partial<Parameters<typeof snapshotDialog>[0]> = {}) =>
    baseOpts({
      accounts: scopedAccounts,
      holdings: {},
      configHoldings: [{ ...configHoldings[0], isin: FAKE_ISINS[0] }],
      ...extra,
    });
  const scopedInput = (accountId: string) =>
    document.querySelector<HTMLInputElement>(`[data-position-account="${accountId}"]`)!;

  it('keeps saved inactive ETFs under Other holdings without omitting their values on review', async () => {
    const inactive = { ...configHoldings[0], isin: FAKE_ISINS[1], active: false, targetPct: 0 };
    const pending = snapshotDialog(
      scopedOpts({
        configHoldings: [
          { ...configHoldings[0], isin: FAKE_ISINS[0], active: true, targetPct: 100 },
          inactive,
        ],
        prefill: {
          date: '2024-01',
          cash: 0,
          spain: 200,
          france: 0,
          [positionKey('spain', FAKE_ISINS[0])]: 100,
          [positionKey('spain', FAKE_ISINS[1])]: 50,
        },
      }),
    );
    const other = document.querySelector<HTMLElement>(
      '#snapd-etf-section-spain [data-other-etfs]',
    )!;
    expect(other.querySelector(`[data-etf-isin="${FAKE_ISINS[1]}"]`)).not.toBeNull();
    expect(
      document.querySelector(
        `#snapd-etf-section-spain [data-usual-etfs] [data-etf-isin="${FAKE_ISINS[0]}"]`,
      ),
    ).not.toBeNull();
    await reviewDraft();
    getSubmit()!.click();
    expect(await pending).toMatchObject({
      [positionKey('spain', FAKE_ISINS[0])]: 100,
      [positionKey('spain', FAKE_ISINS[1])]: 50,
    });
  });

  it('opens the ETF popover from the name column only, never from the value inputs', async () => {
    const result = snapshotDialog(
      scopedOpts({
        prefill: {
          date: '2024-01',
          cash: 0,
          spain: 100,
          france: 200,
          [positionKey('spain', FAKE_ISINS[0])]: 80,
          [positionKey('france', FAKE_ISINS[0])]: 150,
        },
      }),
    );
    const cols = document.querySelectorAll<HTMLElement>('.snap-etf-name-col[data-pop-isin]');
    expect(cols.length).toBe(2);
    expect(document.querySelectorAll('input[data-etf-isin][data-pop-isin]')).toHaveLength(0);
    expect(cols[0].getAttribute('tabindex')).toBe('0');

    cols[0].click();
    const pop = document.querySelector('.etf-pop');
    expect(pop?.querySelector('.etf-pop-isin')?.textContent).toBe(FAKE_ISINS[0]);
    expect(pop?.querySelector('.etf-pop-name')?.textContent).toBeTruthy();

    document.querySelector<HTMLElement>('.js-snapd-cancel')?.click();
    await result;
  });

  it('renders only saved account positions, isolates shared ISINs and omits coverage from financial review', async () => {
    const result = snapshotDialog(
      scopedOpts({
        prefill: {
          date: '2024-01',
          cash: 0,
          spain: 100,
          france: 200,
          [positionKey('spain', FAKE_ISINS[0])]: 80,
          [positionKey('france', FAKE_ISINS[0])]: 150,
        },
      }),
    );
    expect(document.querySelectorAll('[data-etf-isin]')).toHaveLength(2);
    expect(scopedInput('spain').value).toBe('80');
    expect(scopedInput('france').value).toBe('150');
    const cue = document.querySelector<HTMLElement>('[data-cross-account]')!;
    expect(cue.textContent).toBe('+1');
    expect(cue.dataset.tip).toContain('France');
    expect(cue.getAttribute('aria-label')).toBe(cue.dataset.tip);
    expect(document.querySelector('[data-coverage-account]')).toBeNull();
    expect(document.querySelector<HTMLElement>('#snapd-etf-section-france')!.hidden).toBe(true);
    scopedInput('spain').value = '0';
    scopedInput('spain').dispatchEvent(new Event('input', { bubbles: true }));
    await reviewDraft();
    const review = document.querySelector('.snapd-review')!.textContent!;
    expect(review).toContain(fmtEur2(150));
    expect(depotRows('Spain')).toContain('World ETF');
    expect(depotRows('France')).toContain('World ETF');
    getSubmit()!.click();
    expect(await result).toMatchObject({
      [positionKey('spain', FAKE_ISINS[0])]: 0,
      [positionKey('france', FAKE_ISINS[0])]: 150,
    });
  });

  it('adds only selected existing ETFs and applies each account native currency independently', async () => {
    const onReview = vi.fn(async (draft: Snapshot, currencies: Record<string, string>) => ({
      snapshot: Object.fromEntries(
        Object.entries(draft).map(([key, value]) => [
          key,
          typeof value === 'number' && currencies[key] === 'USD' ? value * 0.5 : value,
        ]),
      ) as Snapshot,
    }));
    snapshotDialog(scopedOpts({ onReview }));
    expect(document.querySelectorAll('[data-etf-isin]')).toHaveLength(0);
    setField('snapd-date', '2024-01');
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-spain', '200');
    setField('snapd-acc-france', '300');
    for (const id of ['spain', 'france']) {
      const combo = document.querySelector<HTMLInputElement>(
        `[data-add-existing][data-acct-key="${id}"]`,
      )!;
      expect(combo.getAttribute('role')).toBe('combobox');
      combo.value = FAKE_ISINS[0];
      combo.dispatchEvent(new Event('change'));
      scopedInput(id).value = '100';
    }
    await reviewDraft();
    expect(onReview.mock.calls[0][1]).toMatchObject({
      [positionKey('spain', FAKE_ISINS[0])]: 'USD',
      [positionKey('france', FAKE_ISINS[0])]: 'EUR',
    });
    expect(depotRows('Spain')).toContain(fmtEur2(50));
    expect(depotRows('France')).toContain(fmtEur2(100));
  });

  it('rejects a per-account post-FX excess that another account cannot offset', async () => {
    snapshotDialog(
      scopedOpts({
        prefill: {
          date: '2024-01',
          cash: 0,
          spain: 100,
          france: 1000,
          [positionKey('spain', FAKE_ISINS[0])]: 80,
        },
        onReview: async (draft) => ({
          snapshot: { ...draft, [positionKey('spain', FAKE_ISINS[0])]: 120 },
        }),
      }),
    );
    getSubmit()!.click();
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-review-err')!.textContent).toContain('Spain'),
    );
    expect(document.querySelector<HTMLElement>('.snapd-review')!.hidden).toBe(true);
  });

  it('refreshes closed-month controls without erasing retained nonzero values, and permits historical edits', async () => {
    snapshotDialog(
      scopedOpts({
        accounts: scopedAccounts.map((a) =>
          a.id === 'spain'
            ? {
                ...a,
                closedPeriods: [{ closedFromMonth: '2024-02', reopenedFromMonth: '2024-05' }],
              }
            : a,
        ),
        prefill: {
          date: '2024-01',
          cash: 0,
          spain: 100,
          france: 0,
          [positionKey('spain', FAKE_ISINS[0])]: 80,
        },
      }),
    );
    const month = document.querySelector<HTMLInputElement>('#snapd-date')!;
    month.value = '2024-03';
    month.dispatchEvent(new Event('change'));
    expect(scopedInput('spain').value).toBe('80');
    expect(document.querySelector<HTMLInputElement>('#snapd-acc-spain')!.value).toBe('100');
    expect(
      document.querySelector<HTMLButtonElement>('.js-snapd-extra[data-acct-key="spain"]')!.disabled,
    ).toBe(true);
    getSubmit()!.click();
    expect(document.querySelector('#snapd-acc-spain-err')!.textContent).toContain('closed');
    expect(document.querySelector('#snapd-etf-spain-err')!.textContent).toContain('closed');
    month.value = '2024-01';
    month.dispatchEvent(new Event('change'));
    expect(
      document.querySelector<HTMLButtonElement>('.js-snapd-extra[data-acct-key="spain"]')!.disabled,
    ).toBe(false);
    await reviewDraft();
  });

  it('forces missing closed balances to explicit EUR zero and rechecks current lifecycle at Save', async () => {
    let live = scopedAccounts.map((a) =>
      a.id === 'spain'
        ? {
            ...a,
            closedPeriods: [{ closedFromMonth: '2024-02' }],
          }
        : a,
    );
    snapshotDialog(
      scopedOpts({
        accounts: live,
        prefill: { date: '2024-03', cash: 0, france: 0 },
        importAccounts: () => live,
      }),
    );
    expect(document.querySelector<HTMLInputElement>('#snapd-acc-spain')!.value).toBe('0');
    expect(document.querySelector<HTMLInputElement>('#snapd-acc-spain')!.readOnly).toBe(true);
    await reviewDraft();
    live = [
      ...live,
      {
        id: 'new_closed',
        label: 'New closed account',
        closedPeriods: [{ closedFromMonth: '2024-02' }],
      },
    ];
    getSubmit()!.click();
    expect(document.querySelector('#snapd-save-err')!.textContent).toContain('New closed account');
  });
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    getOverlay()?.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', () => {});
  });

  it('marks copied and modified account/holding values in the draft, including reverts', async () => {
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-01', cash: 0, broker: 1000, 'position:broker:IE00B4L5Y983': 200 },
        copiedFromMonth: '2024-01',
      }),
    );
    const marker = (selector: string) =>
      document
        .querySelector(selector)!
        .parentElement!.querySelector<HTMLElement>('.snap-field-status')!;
    expect(marker('#snapd-acc-cash').textContent).toBe('Copied');
    expect(marker('#snapd-acc-broker').textContent).toBe('Copied');
    expect(marker('[data-etf-isin="IE00B4L5Y983"]').textContent).toBe('Copied');
    setField('snapd-etf-broker-IE00B3F81R35', '');
    expect(marker('[data-etf-isin="IE00B3F81R35"]').textContent).toBe('Missing');
    setField('snapd-acc-cash', '0.00');
    expect(marker('#snapd-acc-cash').textContent).toBe('Copied');
    setField('snapd-acc-broker', '1100');
    expect(marker('#snapd-acc-broker').textContent).toBe('Modified');
    setField('snapd-acc-broker', '1000');
    expect(marker('#snapd-acc-broker').textContent).toBe('Copied');
    setField('snapd-etf-broker-IE00B4L5Y983', '250');
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).toContain('will be omitted');
    document.querySelector<HTMLElement>('.js-snapd-back')!.click();
    expect(marker('[data-etf-isin="IE00B4L5Y983"]').textContent).toBe('Modified');
  });

  it('uses Unchanged for saved snapshots and New for values without a baseline', async () => {
    snapshotDialog(baseOpts({ existing: { date: '2024-01', cash: 10, broker: 1000 } }));
    expect(document.querySelector('#snapd-acc-cash')!.parentElement!.textContent).toContain(
      'Unchanged',
    );
    setField('snapd-etf-broker-IE00B4L5Y983', '100');
    expect(
      document.querySelector('[data-etf-isin="IE00B4L5Y983"]')!.parentElement!.textContent,
    ).toContain('New');
  });

  it('appends exactly one .snap-dialog-overlay', () => {
    snapshotDialog(baseOpts());
    expect(document.querySelectorAll('.snap-dialog-overlay').length).toBe(1);
  });

  it('cancelling resolves null and removes overlay', async () => {
    const p = snapshotDialog(baseOpts());
    getCancel()!.click();
    expect(await p).toBeNull();
    expect(getOverlay()).toBeNull();
  });

  it('Escape resolves null and removes overlay', async () => {
    const p = snapshotDialog(baseOpts());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await p).toBeNull();
    expect(getOverlay()).toBeNull();
  });

  it('clicking backdrop resolves null', async () => {
    const p = snapshotDialog(baseOpts());
    getOverlay()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(await p).toBeNull();
  });

  it('flags an unreadable balance while typing and withholds the total', async () => {
    void snapshotDialog({ accounts, holdings, configHoldings });
    const input = document.querySelector<HTMLInputElement>('[data-account-key="cash"]')!;
    input.value = '1,500';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('.snapd-live-total')!.textContent).toBe('-');
    input.value = '1500';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });

  it('validates required date field', async () => {
    const p = snapshotDialog(baseOpts());
    setField('snapd-date', '');
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect((document.querySelector('#snapd-date-err') as HTMLElement).textContent).not.toBe('');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it('validates future date field', async () => {
    const p = snapshotDialog(baseOpts());
    setField('snapd-date', nextMonth());
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect((document.querySelector('#snapd-date-err') as HTMLElement).textContent).toContain(
      'completed',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it('toggles ETF details without replacing the shared decorative disclosure or draft', async () => {
    const p = snapshotDialog(baseOpts());
    const toggle = document.querySelector<HTMLButtonElement>('.snap-etf-toggle')!;
    const icon = toggle.querySelector('svg.row-expand-chevron')!;
    const section = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    const wasOpen = toggle.getAttribute('aria-expanded') === 'true';
    setField('snapd-etf-broker-IE00B4L5Y983', '700');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.getAttribute('focusable')).toBe('false');
    expect(icon.hasAttribute('tabindex')).toBe(false);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe(String(!wasOpen));
    expect(section.hidden).toBe(wasOpen);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe(String(wasOpen));
    expect(section.hidden).toBe(!wasOpen);
    expect(toggle.querySelector('svg.row-expand-chevron')).toBe(icon);
    expect(
      (document.querySelector('[data-etf-isin="IE00B4L5Y983"]') as HTMLInputElement).value,
    ).toBe('700');
    getCancel()!.click();
    await p;
  });

  it('accepts partial ETF allocation as unallocated cash', async () => {
    const p = snapshotDialog(baseOpts());
    (document.querySelector('.snap-etf-toggle') as HTMLButtonElement).click();
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    setField('snapd-etf-broker-IE00B4L5Y983', '700');
    await saveDraft();
    const snap = await p;
    expect(snap).not.toBeNull();
    expect(snap!.broker).toBe(1000);
    expect(snap!['position:broker:IE00B4L5Y983']).toBe(700);
  });

  it('shows zero rather than negative zero when ETF totals match in draft and review', async () => {
    const p = snapshotDialog(baseOpts());
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '0.3');
    setField('snapd-etf-broker-IE00B4L5Y983', '0.1');
    setField('snapd-etf-broker-IE00B3F81R35', '0.2');
    expect(document.querySelector('.snap-etf-recon-remain b')!.textContent).toBe(
      fmtMoney2(0, 'USD'),
    );
    await reviewDraft();
    expect(depotRows('Broker')).toContain(`Cash or other${fmtEur2(0)}`);
    getCancel()!.click();
    await p;
  });

  it('rejects ETF over-allocation inline', async () => {
    const p = snapshotDialog(baseOpts());
    (document.querySelector('.snap-etf-toggle') as HTMLButtonElement).click();
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    setField('snapd-etf-broker-IE00B4L5Y983', '700');
    setField('snapd-etf-broker-IE00B3F81R35', '400');
    let settled = false;
    void p.then(() => {
      settled = true;
    });
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    getSubmit()!.click();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect((document.querySelector('#snapd-acc-broker-err') as HTMLElement).textContent).toContain(
      'cannot exceed the account total',
    );
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    expect(scrolled).toContain('snapd-acc-broker-err');
    expect(document.activeElement?.id).toBe('snapd-acc-broker');
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement?.getAttribute('aria-describedby')).toContain(
      'snapd-acc-broker-err',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
  });

  it('submits with valid fields and resolves a Snapshot', async () => {
    const p = snapshotDialog(baseOpts());
    (document.querySelector('.snap-etf-toggle') as HTMLButtonElement).click();
    setField('snapd-date', '2024-06');
    setField('snapd-notes', 'Done');
    setField('snapd-acc-cash', '500');
    setField('snapd-acc-broker', '1000');
    setField('snapd-etf-broker-IE00B4L5Y983', '750');
    setField('snapd-etf-broker-IE00B3F81R35', '250');
    await saveDraft();
    const snap = await p;
    expect(snap).not.toBeNull();
    expect(snap!.date).toBe('2024-06');
    expect(snap!.notes).toBe('Done');
    expect(snap!.cash).toBe(500);
    expect(snap!.broker).toBe(1000);
    expect(snap!['position:broker:IE00B4L5Y983']).toBe(750);
    expect(snap!['position:broker:IE00B3F81R35']).toBe(250);
  });

  it('title shows edit mode and prefills existing values', () => {
    const existing: Snapshot = {
      date: '2024-04',
      notes: 'Prefilled',
      cash: 200,
      broker: 800,
      'position:broker:IE00B4L5Y983': 500,
    };
    snapshotDialog(baseOpts({ existing, mode: 'edit' }));
    expect((document.querySelector('.dialog-title') as HTMLElement).textContent).toContain('Edit');
    expect((document.querySelector('#snapd-date') as HTMLInputElement).value).toBe('2024-04');
    expect((document.querySelector('#snapd-notes') as HTMLInputElement).value).toBe('Prefilled');
    expect((document.querySelector('#snapd-acc-broker') as HTMLInputElement).value).toBe('800');
    expect(
      (document.querySelector('[data-etf-isin="IE00B4L5Y983"]') as HTMLInputElement).value,
    ).toBe('500');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('calling a second time resolves first call null', async () => {
    const p1 = snapshotDialog(baseOpts());
    const p2 = snapshotDialog(baseOpts());
    expect(await p1).toBeNull();
    expect(document.querySelectorAll('.snap-dialog-overlay').length).toBe(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await p2).toBeNull();
  });

  it('traps Tab inside the dialog', () => {
    snapshotDialog(baseOpts());
    const ov = getOverlay()!;
    const focusables = Array.from(
      ov.querySelectorAll('input:not([disabled]), button:not([disabled])'),
    ) as HTMLElement[];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    last.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(first);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('keeps compact account spacing classes for regression safety', () => {
    snapshotDialog(baseOpts());
    const accountBlocks = document.querySelectorAll('.snap-dialog-account');
    expect(accountBlocks.length).toBe(2);
    expect(
      document.querySelectorAll('.snap-dialog-account .dialog-error.dialog-error-compact').length,
    ).toBeGreaterThan(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('shows account labels with per-account currency', () => {
    snapshotDialog(baseOpts());
    const cashLabel = document.querySelector('label[for="snapd-acc-cash"]') as HTMLElement | null;
    const brokerLabel = document.querySelector(
      'label[for="snapd-acc-broker"]',
    ) as HTMLElement | null;
    expect(cashLabel?.textContent).toContain('Cash account (EUR)');
    expect(brokerLabel?.textContent).toContain('Broker (USD)');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('prefetches FX rates on open and when month changes', async () => {
    const onFxPrefetchMonth = vi.fn().mockResolvedValue(fxPrefetchResult());
    snapshotDialog(baseOpts({ onFxPrefetchMonth }));
    await Promise.resolve();
    const initialMonth = (document.querySelector('#snapd-date') as HTMLInputElement).value;
    expect(onFxPrefetchMonth).toHaveBeenCalledWith(initialMonth);
    setField('snapd-date', '2024-06');
    (document.querySelector('#snapd-date') as HTMLInputElement).dispatchEvent(
      new Event('change', { bubbles: true }),
    );
    await Promise.resolve();
    expect(onFxPrefetchMonth).toHaveBeenCalledWith('2024-06');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it('renders unavailable FX prefetch status message', async () => {
    const onFxPrefetchMonth = vi
      .fn()
      .mockResolvedValue(fxPrefetchResult({ resolved: 0, failed: 1, rates: {} }));
    snapshotDialog(baseOpts({ onFxPrefetchMonth }));
    await Promise.resolve();
    const status = document.querySelector('#snapd-fx-status') as HTMLElement | null;
    expect(status?.textContent).toContain('FX rate fetch failed');
    expect(status?.textContent).toContain('converted to EUR');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

  it.each([
    [2026, 0, '2025-12', '2026-01'],
    [2026, 2, '2026-02', '2026-03'],
    [2024, 2, '2024-02', '2024-03'],
    [2026, 9, '2026-09', '2026-10'],
  ] as const)('limits %s-%s snapshots to completed months', (year, month, expected, current) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(year, month, 31));
      snapshotDialog(baseOpts());
      expect((document.querySelector('#snapd-date') as HTMLInputElement).value).toBe(expected);
      expect((document.querySelector('#snapd-date') as HTMLInputElement).max).toBe(expected);
      for (const date of [current, `${year + 1}-01`]) {
        setField('snapd-date', date);
        getSubmit()!.click();
        expect(document.querySelector('#snapd-date-err')!.textContent).toContain('completed');
        expect(document.querySelector('.snapd-review')!.hasAttribute('hidden')).toBe(true);
      }
      getCancel()!.click();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['', '12junk', 'Infinity', 'NaN', '1e309', '1e3', '12,34.50'])(
    'rejects non-complete account number %s',
    async (raw) => {
      snapshotDialog(baseOpts());
      setField('snapd-acc-cash', raw);
      setField('snapd-acc-broker', '1000');
      getSubmit()!.click();
      expect(document.querySelector('#snapd-acc-cash-err')!.textContent).toMatch(
        /explicit finite|Not clear/,
      );
      expect(document.querySelector('.snapd-review')!.hasAttribute('hidden')).toBe(true);
      getCancel()!.click();
    },
  );

  it.each([
    ['100000', 'over 10 times higher'],
    ['10', 'over 10 times lower'],
  ])('points out a likely typo (%s) in Review and still saves it', async (typed, text) => {
    const p = snapshotDialog(baseOpts({ previousFor: () => ({ date: '2024-05-01', cash: 1000 }) }));
    setField('snapd-date', '2024-06');
    setField('snapd-acc-cash', typed);
    setField('snapd-acc-broker', '1000');
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).toContain(text);
    getSubmit()!.click();
    expect((await p)!.cash).toBe(Number(typed));
  });

  it('reviews canonical amounts once, warns about replacement and Back preserves draft', async () => {
    const onReview = vi.fn(async (draft: Snapshot) => ({ snapshot: { ...draft, broker: 900 } }));
    const p = snapshotDialog(
      baseOpts({ existingMonths: ['2024-06'], copiedFromMonth: '2024-05', onReview }),
    );
    setField('snapd-date', '2024-06');
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    setField('snapd-etf-broker-IE00B4L5Y983', '500');
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).toContain('Replaces saved');
    expect(document.querySelector('.snapd-review')!.textContent).not.toContain('Copied from');
    expect(depotRows('Broker')).toContain('Cash or other');
    expect(document.querySelector('.snapd-review')!.textContent).toContain('900');
    expect(document.querySelector('.dialog-header')!.hasAttribute('hidden')).toBe(true);
    expect(document.querySelector('.snapd-review .dialog-title')!.textContent).toContain(
      'Jun 2024',
    );
    const values = document.querySelectorAll('.snapd-row-value');
    for (const value of values) {
      expect(value.textContent).toContain('€');
      expect(value.textContent).not.toContain('EUR');
    }
    expect(document.querySelector('.snapd-review')!.textContent).toContain('World ETF');
    (document.querySelector('.js-snapd-back') as HTMLElement).click();
    expect(document.querySelector('.dialog-header')!.hasAttribute('hidden')).toBe(false);
    expect((document.querySelector('#snapd-acc-broker') as HTMLInputElement).value).toBe('1000');
    await saveDraft();
    expect((await p)!.broker).toBe(900);
    expect(onReview).toHaveBeenCalledTimes(2);
  });

  it('says a save was not made because connecting was cancelled', async () => {
    snapshotDialog(
      baseOpts({
        existing: { date: '2024-06', cash: 0, broker: 1000 },
        onSave: vi.fn().mockResolvedValue('cancelled'),
      }),
    );
    await reviewDraft();
    getSubmit()!.click();
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-save-err')!.textContent).toContain(
        'connecting was cancelled',
      ),
    );
    getCancel()!.click();
  });

  it.each(['rejected', 'exception'])(
    'keeps review and draft after a %s save, then saves once on retry',
    async (failure) => {
      const onSave = vi.fn<(snapshot: Snapshot) => Promise<boolean>>();
      if (failure === 'rejected') onSave.mockResolvedValueOnce(false);
      else onSave.mockRejectedValueOnce(new Error('Storage unavailable'));
      onSave.mockResolvedValueOnce(true);
      const p = snapshotDialog(
        baseOpts({
          existing: { date: '2024-06', cash: 0, broker: 1000, historical_metadata: 25 },
          onSave,
        }),
      );
      setField('snapd-notes', 'Retain my draft');
      setField('snapd-etf-broker-IE00B4L5Y983', '500');
      await reviewDraft();
      getSubmit()!.click();
      await vi.waitFor(() =>
        expect(document.querySelector('#snapd-save-err')!.textContent).toContain(
          'Your draft is kept',
        ),
      );
      expect(getOverlay()).not.toBeNull();
      expect(document.querySelector('.snapd-review')!.hasAttribute('hidden')).toBe(false);
      expect(document.activeElement?.id).toBe('snapd-save-err');
      expect((getSubmit() as HTMLButtonElement).disabled).toBe(false);
      expect((document.querySelector('#snapd-notes') as HTMLInputElement).value).toBe(
        'Retain my draft',
      );
      expect(
        (document.querySelector('[data-etf-isin="IE00B4L5Y983"]') as HTMLInputElement).value,
      ).toBe('500');
      if (failure === 'exception') {
        (document.querySelector('.js-snapd-back') as HTMLElement).click();
        expect(document.querySelector('#snapd-save-err')!.hasAttribute('hidden')).toBe(true);
        await reviewDraft();
      }
      getSubmit()!.click();
      expect(await p).toMatchObject({
        cash: 0,
        broker: 1000,
        historical_metadata: 25,
        'position:broker:IE00B4L5Y983': 500,
      });
      expect(onSave).toHaveBeenCalledTimes(2);
      expect(onSave.mock.calls[0][0]).toEqual(onSave.mock.calls[1][0]);
      expect(getOverlay()).toBeNull();
    },
  );

  it('prevents duplicate writes, editing and dismissal while the final save is pending', async () => {
    let finish!: (saved: boolean) => void;
    const onSave = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    const p = snapshotDialog(baseOpts({ onSave }));
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    await reviewDraft();
    getSubmit()!.click();
    const overlay = getOverlay()!;
    expect(overlay.getAttribute('aria-busy')).toBe('true');
    expect(getSubmit()!.textContent).toBe('Saving…');
    for (const button of overlay.querySelectorAll<HTMLButtonElement>('.dialog-actions button')) {
      expect(button.disabled).toBe(true);
      button.click();
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(getOverlay()).toBe(overlay);
    expect(onSave).toHaveBeenCalledTimes(1);
    finish(true);
    expect((await p)!.broker).toBe(1000);
    expect(getOverlay()).toBeNull();
  });

  it('keeps draft on failed FX review and supports explicit EUR retry', async () => {
    const onReview = vi
      .fn()
      .mockResolvedValueOnce({ error: 'FX unavailable for USD. Retry or use EUR.' })
      .mockImplementation(async (draft: Snapshot) => ({ snapshot: draft }));
    const p = snapshotDialog(baseOpts({ onReview }));
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    getSubmit()!.click();
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-review-err')!.textContent).toContain('FX unavailable'),
    );
    expect(getOverlay()).not.toBeNull();
    expect((document.querySelector('#snapd-acc-broker') as HTMLInputElement).value).toBe('1000');
    setField('snapd-acc-broker', '');
    (document.querySelector('#snapd-eur') as HTMLInputElement).click();
    setField('snapd-acc-broker', '900');
    await reviewDraft();
    expect(onReview.mock.calls[1][1].broker).toBe('EUR');
    getSubmit()!.click();
    expect((await p)!.broker).toBe(900);
  });

  it('preserves hidden extra ETFs, retired balances, unknown keys and explicit zeros on edit', async () => {
    const existing = {
      date: '2024-06',
      cash: 0,
      broker: 1000,
      retired: 123,
      future: 'metadata',
      'position:broker:IE00B4L5YC18': 250,
      'position:broker:IE00B4L5Y983': 0,
    };
    const p = snapshotDialog(baseOpts({ existing }));
    expect(document.querySelector('[data-etf-isin="IE00B4L5YC18"]')).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('[data-extra-isin]')!.value).toBe(
      'IE00B4L5YC18',
    );
    await saveDraft();
    expect(await p).toEqual({ ...existing, notes: '' });
  });

  it('copies canonical EUR safely, converts to native on request, and clears stale month context', async () => {
    const onFxPrefetchMonth = vi.fn().mockResolvedValue(fxPrefetchResult());
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 0, broker: 900, 'position:broker:IE00B4L5Y983': 450 },
        onFxPrefetchMonth,
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    expect(document.querySelector('label[for="snapd-acc-broker"]')!.textContent).toContain('EUR');
    const badge = () =>
      document
        .querySelector('#snapd-acc-broker')!
        .parentElement!.querySelector<HTMLElement>('.snap-field-status')!.dataset.fieldStatus;
    expect(badge()).toBe('unchanged');
    (document.querySelector('#snapd-eur') as HTMLInputElement).click();
    expect(badge()).toBe('unchanged');
    expect((document.querySelector('#snapd-acc-broker') as HTMLInputElement).value).toBe('1.000');
    expect(
      (document.querySelector('#snapd-etf-broker-IE00B4L5Y983') as HTMLInputElement).value,
    ).toBe('500');
    setField('snapd-date', '2024-07');
    document.querySelector('#snapd-date')!.dispatchEvent(new Event('change'));
    expect((document.querySelector('#snapd-eur') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('#snapd-acc-broker') as HTMLInputElement).value).toBe('900');
    expect(badge()).toBe('unchanged');
    expect(
      (document.querySelector('#snapd-etf-broker-IE00B4L5Y983') as HTMLInputElement).value,
    ).toBe('450');
    getCancel()!.click();
  });

  it('rounds converted figures and returns the exact EUR figure', async () => {
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 0, broker: 900 },
        onFxPrefetchMonth: async () => fxPrefetchResult({ rates: { USD: 0.92 } }),
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    const broker = document.querySelector<HTMLInputElement>('#snapd-acc-broker')!;
    const toggle = document.querySelector<HTMLInputElement>('#snapd-eur')!;
    const units = () =>
      Array.from(
        document.querySelectorAll('[data-type] .input-suffix .input-unit'),
        (unit) => unit.textContent,
      );
    expect(new Set(units())).toEqual(new Set(['€']));
    toggle.click();
    expect(units()).toContain('$');
    expect(broker.value).toBe('978,26');
    expect(broker.dataset.fieldStatus).toBe('unchanged');
    toggle.click();
    expect(broker.value).toBe('900');
    broker.dataset.pdfCurrency = 'EUR';
    toggle.click();
    expect(broker.nextElementSibling!.textContent).toBe('€');
    broker.value = '';
    broker.dispatchEvent(new Event('input', { bubbles: true }));
    expect(broker.nextElementSibling!.textContent).toBe('$');
    getCancel()!.click();
  });

  it('saves the exact euros of a converted balance that was not edited', async () => {
    let reviewed: Snapshot | undefined;
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 0, broker: 900 },
        onFxPrefetchMonth: async () => fxPrefetchResult({ rates: { USD: 0.92 } }),
        onReview: async (snap) => {
          reviewed = { ...snap, broker: Number(snap.broker) * 0.92 };
          return { snapshot: reviewed, rates: { USD: 0.92 } };
        },
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    document.querySelector<HTMLInputElement>('#snapd-eur')!.click();
    expect(document.querySelector('.snapd-fx-rates .snapd-rate')!.textContent).toBe(
      '1 USD0,9200 €',
    );
    document.querySelector<HTMLButtonElement>('.js-snapd-submit')!.click();
    await vi.waitFor(() => expect(reviewed?.broker).toBe(900));
    await vi.waitFor(() =>
      expect(document.querySelector('.snapd-review .snapd-row-name small')!.textContent).toContain(
        '$',
      ),
    );
    getCancel()!.click();
  });

  it('accepts a fully allocated depot whose converted figures round a cent over', async () => {
    let reviewed = false;
    snapshotDialog(
      baseOpts({
        prefill: {
          date: '2024-06',
          cash: 0,
          broker: 30.03,
          'position:broker:IE00B4L5Y983': 10.01,
          'position:broker:IE00B3F81R35': 10.01,
          'position:broker:IE0000000001': 10.01,
        },
        onFxPrefetchMonth: async () => fxPrefetchResult({ rates: { USD: 1.17 } }),
        onReview: async (draft) => {
          reviewed = true;
          return { snapshot: draft };
        },
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    document.querySelector<HTMLInputElement>('#snapd-eur')!.click();
    expect(document.querySelector('.snap-etf-recon-warn')).toBeNull();
    document.querySelector<HTMLButtonElement>('.js-snapd-submit')!.click();
    await vi.waitFor(() => expect(reviewed).toBe(true));
    getCancel()!.click();
  });

  it('accepts a fully allocated depot typed in its currency and switched to EUR', async () => {
    let reviewed: Snapshot | undefined;
    snapshotDialog(
      baseOpts({
        prefill: {
          date: '2024-06',
          cash: 0,
          broker: 0,
          'position:broker:IE00B4L5Y983': 0,
          'position:broker:IE00B3F81R35': 0,
          'position:broker:IE0000000001': 0,
        },
        onFxPrefetchMonth: async () => fxPrefetchResult({ rates: { USD: 0.8004 } }),
        onReview: async (draft) => {
          reviewed = draft;
          return { snapshot: draft };
        },
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    const toggle = document.querySelector<HTMLInputElement>('#snapd-eur')!;
    toggle.click();
    for (const input of document.querySelectorAll<HTMLInputElement>(
      '#snapd-acc-broker, [data-etf-isin]',
    )) {
      input.value = input.id === 'snapd-acc-broker' ? '30' : '10';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    toggle.click();
    expect(document.querySelector('.snap-etf-recon-warn')).toBeNull();
    const total = document.querySelector<HTMLInputElement>('#snapd-acc-broker')!;
    total.value = '24';
    total.dispatchEvent(new Event('input', { bubbles: true }));
    const submit = document.querySelector<HTMLButtonElement>('.js-snapd-submit')!;
    submit.click();
    await vi.waitFor(() => expect(submit.textContent).toBe('Save snapshot'));
    expect(reviewed!['position:broker:IE00B4L5Y983']).toBe(8);
    getCancel()!.click();
  });

  it('forgets a conversion once the field is emptied, and keeps the rates open', async () => {
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 0, broker: 10.01 },
        onFxPrefetchMonth: async () => fxPrefetchResult({ rates: { USD: 1.17 } }),
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    const broker = document.querySelector<HTMLInputElement>('#snapd-acc-broker')!;
    const toggle = document.querySelector<HTMLInputElement>('#snapd-eur')!;
    const type = (value: string) => {
      broker.value = value;
      broker.dispatchEvent(new Event('input', { bubbles: true }));
    };
    toggle.click();
    document.querySelector<HTMLDetailsElement>('.snapd-rates')!.open = true;
    toggle.click();
    toggle.click();
    expect(document.querySelector<HTMLDetailsElement>('.snapd-rates')!.open).toBe(true);
    type('');
    type('8,56');
    toggle.click();
    expect(broker.value).toBe('10,02');
    getCancel()!.click();
  });

  it.each<Record<string, number>>([
    {},
    { GBP: 1.25 },
    { USD: 0 },
    { USD: -1 },
    { USD: Infinity },
    { USD: NaN },
  ])(
    'keeps draft and reverts the currency toggle with missing or invalid rates %j',
    async (rates) => {
      snapshotDialog(
        baseOpts({
          prefill: { date: '2024-06', cash: 0, broker: 900, 'position:broker:IE00B4L5Y983': 450 },
          onFxPrefetchMonth: async () => fxPrefetchResult({ rates }),
        }),
      );
      await vi.waitFor(() =>
        expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
      );
      const eurMode = document.querySelector<HTMLInputElement>('#snapd-eur')!;
      eurMode.click();
      expect(eurMode.checked).toBe(true);
      expect(document.querySelector('#snapd-review-err')!.textContent).toContain('FX unavailable');
      eurMode.checked = false;
      setField('snapd-date', '2024-07');
      document.querySelector('#snapd-date')!.dispatchEvent(new Event('change'));
      expect(eurMode.checked).toBe(false);
      expect(document.querySelector<HTMLInputElement>('#snapd-acc-broker')!.value).toBe('900');
      expect(
        document.querySelector<HTMLInputElement>('[data-etf-isin="IE00B4L5Y983"]')!.value,
      ).toBe('450');
      getCancel()!.click();
    },
  );

  it.each(['resolved', 'rejected'] as const)(
    'ignores a %s FX prefetch after dismissal',
    async (outcome) => {
      let resolve!: (result: SnapshotDialogFxPrefetchResult) => void;
      let reject!: (error: Error) => void;
      const p = snapshotDialog(
        baseOpts({
          onFxPrefetchMonth: () =>
            new Promise<SnapshotDialogFxPrefetchResult>((res, rej) => {
              resolve = res;
              reject = rej;
            }),
        }),
      );
      const status = document.querySelector('#snapd-fx-status')!;
      getCancel()!.click();
      expect(await p).toBeNull();
      if (outcome === 'resolved') resolve(fxPrefetchResult());
      else reject(new Error('offline'));
      await Promise.resolve();
      await Promise.resolve();
      expect(status.textContent).toContain('Fetching');
      expect(getOverlay()).toBeNull();
    },
  );

  it('keeps an etf-prefixed account out of ETF review totals', async () => {
    const existing = {
      date: '2024-06',
      cash: 0,
      broker: 900,
      etf_broker: 125,
      'position:broker:IE00B4L5Y983': 450,
    };
    const p = snapshotDialog(
      baseOpts({
        accounts: [...accounts, { id: 'etf_broker', label: 'GBP account', currency: 'GBP' }],
        existing,
      }),
    );
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).toContain('GBP account');
    expect(depotRows('Broker')).not.toContain('GBP account');
    expect(depotRows('Broker')).toContain(`Cash or other${fmtEur2(450)}`);
    getSubmit()!.click();
    expect(await p).toEqual({ ...existing, notes: '' });
  });

  it('locks draft while asynchronous review is pending and ignores a dismissed result', async () => {
    let complete!: (value: { snapshot: Snapshot }) => void;
    const onReview = () =>
      new Promise<{ snapshot: Snapshot }>((resolve) => {
        complete = resolve;
      });
    const p = snapshotDialog(baseOpts({ onReview }));
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    getSubmit()!.click();
    expect((document.querySelector('#snapd-acc-broker') as HTMLInputElement).disabled).toBe(true);
    getCancel()!.click();
    complete({ snapshot: { date: '2024-06', broker: 900 } });
    expect(await p).toBeNull();
    await Promise.resolve();
    expect(getOverlay()).toBeNull();
  });

  it('keeps review focus on visible actions rather than hidden draft fields', async () => {
    snapshotDialog(baseOpts());
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    await reviewDraft();
    expect(document.activeElement).toBe(document.querySelector('.snapd-review'));
    const immediateShiftTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(immediateShiftTab);
    expect(immediateShiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(getSubmit());
    getSubmit()!.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(getCancel());
    getCancel()!.focus();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
    );
    expect(document.activeElement).toBe(getSubmit());
    getCancel()!.click();
  });

  it.each(['1,234.50', '1.234,50'])('accepts complete locale format %s', async (value) => {
    const p = snapshotDialog(baseOpts());
    setField('snapd-acc-cash', value);
    setField('snapd-acc-broker', '0');
    await saveDraft();
    expect((await p)!.cash).toBe(1234.5);
  });

  it('keeps active held ETFs without strategic targets in the usual group', () => {
    snapshotDialog(
      baseOpts({
        configHoldings: configHoldings.map((h) => ({ ...h, targetPct: undefined })),
        prefill: {
          date: '2024-01',
          cash: 0,
          broker: 150,
          'position:broker:IE00B4L5Y983': 100,
          'position:broker:IE00B3F81R35': 50,
        },
      }),
    );
    const usual = document.querySelector('.snap-etf-group')!;
    expect(usual.textContent).toContain('World ETF');
    expect(document.querySelector('[data-other-etfs]')!.textContent).toContain('Legacy ETF');
    getCancel()!.click();
  });

  it('accepts configured ETFs without transactions and multiple untracked extra rows; rejects duplicates', async () => {
    const p = snapshotDialog(baseOpts({ holdings: {} }));
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '1000');
    setField('snapd-etf-broker-IE00B4L5Y983', '100');
    for (const isin of ['IE0000000001', 'IE0000000002']) {
      addHolding(isin);
      const row = document.querySelector(`[data-etf-isin="${isin}"]`)!.closest('.snap-etf-row')!;
      (row.querySelector('[data-etf-isin]') as HTMLInputElement).value = '100';
    }
    const isins = document.querySelectorAll<HTMLInputElement>(
      '[data-other-etfs] [data-extra-isin]',
    );
    isins[1].value = isins[0].value;
    getSubmit()!.click();
    expect(document.querySelector('#snapd-etf-broker-err')!.textContent).toContain('duplicates');
    isins[1].value = 'IE0000000002';
    await saveDraft();
    expect(await p).toMatchObject({
      'position:broker:IE0000000001': 100,
      'position:broker:IE0000000002': 100,
      'position:broker:IE00B4L5Y983': 100,
    });
  });

  it.each([
    ['unchanged', {}, true],
    ['changed balance', { broker: 901 }, false],
    ['changed ETF', { 'position:broker:IE00B4L5Y983': 451 }, false],
    ['omitted zero', { 'position:broker:IE00B3F81R35': undefined }, false],
    ['added zero', { 'position:broker:IE0000000001': 0 }, false],
    [
      'renamed zero',
      { 'position:broker:IE00B3F81R35': undefined, 'position:broker:IE0000000001': 0 },
      false,
    ],
    ['changed hidden balance', { retired: 124 }, false],
  ])('compares canonical numeric keys symmetrically: %s', async (_, changes, warning) => {
    const baseline: Snapshot = {
      date: '2024-06',
      notes: 'Source',
      cash: 0,
      broker: 900,
      retired: 123,
      'position:broker:IE00B4L5Y983': 450,
      'position:broker:IE00B3F81R35': 0,
    };
    const p = snapshotDialog(
      baseOpts({
        prefill: baseline,
        copiedFromMonth: '2024-05',
        onReview: async (draft) => {
          const snapshot: Snapshot = { ...draft, ...changes };
          for (const key of Object.keys(snapshot)) {
            if (snapshot[key] === undefined) delete snapshot[key];
          }
          return { snapshot };
        },
      }),
    );
    expect(document.querySelector('.dialog-fields')!.textContent).not.toContain('Copied from');
    setField('snapd-notes', 'New notes do not affect numeric equality');
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent!.includes('Copied from')).toBe(
      warning,
    );
    if (warning)
      expect(document.querySelector('.snapd-review [role="status"]')!.className).toBe(
        'snapd-review-warning',
      );
    getCancel()!.click();
    expect(await p).toBeNull();
  });

  it.each(['add', 'edit'] as const)(
    'never warns about copying in %s for the source month',
    async (mode) => {
      const baseline = {
        date: '2024-06',
        cash: 0,
        broker: 900,
        'position:broker:IE00B4L5Y983': 450,
      };
      snapshotDialog(
        baseOpts({
          prefill: baseline,
          existing: mode === 'edit' ? baseline : undefined,
          copiedFromMonth: '2024-06',
          mode,
        }),
      );
      await reviewDraft();
      expect(document.querySelector('.snapd-review')!.textContent).not.toContain('Copied from');
      if (mode === 'edit')
        expect(document.querySelector('.snapd-review')!.textContent).toContain('Replaces saved');
      getCancel()!.click();
    },
  );

  it.each([900, 901])('compares after FX normalization to EUR (%s)', async (canonical) => {
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 0, broker: 900 },
        copiedFromMonth: '2024-05',
        onFxPrefetchMonth: async () => fxPrefetchResult(),
        onReview: async (draft) => ({
          snapshot: { ...draft, broker: Number(draft.broker) * 0.9 },
          rates: { USD: 0.9 },
        }),
      }),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#snapd-fx-status')!.textContent).toContain('ready'),
    );
    (document.querySelector('#snapd-eur') as HTMLInputElement).click();
    setField('snapd-acc-broker', String(canonical / 0.9));
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent!.includes('Copied from')).toBe(
      canonical === 900,
    );
    getCancel()!.click();
  });

  it('shows overwrite only when an unchanged copied Add draft selects another existing month', async () => {
    snapshotDialog(
      baseOpts({
        mode: 'add',
        prefill: { date: '2024-06', cash: 0, broker: 900, 'position:broker:IE00B4L5Y983': 450 },
        copiedFromMonth: '2024-05',
        existingMonths: ['2024-04'],
      }),
    );
    setField('snapd-date', '2024-04');
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).toContain('Replaces saved');
    expect(document.querySelector('.snapd-review')!.textContent).not.toContain('Copied from');
    getCancel()!.click();
  });

  it('keeps configured and transaction-record identifiers fixed, including exited holdings', () => {
    snapshotDialog(
      baseOpts({
        holdings: {
          IE00B4L5Y983: { ...holdings.IE00B4L5Y983, shares: 0, exited: true },
          IE0000000004: { ...holdings.IE00B4L5Y983, isin: 'IE0000000004', shares: 0, exited: true },
        },
        configHoldings: [configHoldings[1]],
        existing: {
          date: '2024-06',
          cash: 0,
          broker: 900,
          'position:broker:IE00B4L5Y983': 150,
          'position:broker:IE0000000001': 0,
        },
      }),
    );
    for (const isin of ['IE00B4L5Y983']) {
      const row = document.querySelector(`[data-etf-isin="${isin}"]`)!.closest('.snap-etf-row')!;
      expect(row.querySelector('[data-extra-isin]')).toBeNull();
      expect(row.querySelector('.js-snapd-remove')).not.toBeNull();
      expect(row.closest('[data-other-etfs]')).not.toBeNull();
    }
    expect(document.querySelectorAll('.snap-etf-extra:has([data-extra-isin])')).toHaveLength(1);
    expect(document.querySelector('[data-etf-isin="IE00B3F81R35"]')).toBeNull();
    expect(document.querySelector('[data-etf-isin="IE0000000004"]')).toBeNull();
    expect(document.querySelector('[data-other-etfs] [data-extra-isin]')).not.toBeNull();
    expect((document.querySelector('[data-extra-isin]') as HTMLInputElement).value).toBe(
      'IE0000000001',
    );
    getCancel()!.click();
  });

  it.each(['existing', 'prefill'] as const)(
    'removes and renames persisted %s rows without resurrecting original keys',
    async (source) => {
      const baseline: Snapshot = {
        date: '2024-06',
        cash: 0,
        broker: 1000,
        retired: 123,
        historical_metadata: 321,
        'position:broker:IE0000000001': 100,
        'position:broker:IE0000000002': 200,
        'position:broker:IE00B4L5Y983': 300,
      };
      const p = snapshotDialog(baseOpts({ [source]: baseline }));
      (document.querySelector('.snap-etf-toggle') as HTMLElement).click();
      const rows = document.querySelectorAll('.snap-etf-extra:has([data-extra-isin])');
      (rows[0].querySelector('.js-snapd-remove') as HTMLElement).click();
      expect(document.activeElement).toBe(rows[1].querySelector('[data-extra-isin]'));
      expect(document.querySelector('.snap-etf-recon-alloc b')!.textContent).toContain('500');
      (rows[1].querySelector('[data-extra-isin]') as HTMLInputElement).value = 'IE0000000003';
      (rows[1].querySelector('[data-etf-isin]') as HTMLInputElement).value = '0';
      await reviewDraft();
      expect(document.querySelector('.snapd-review')!.textContent).not.toContain('IE0000000001');
      expect(document.querySelector('.snapd-review')!.textContent).not.toContain('IE0000000002');
      (document.querySelector('.js-snapd-back') as HTMLElement).click();
      expect(document.querySelectorAll('.snap-etf-extra:has([data-extra-isin])')).toHaveLength(1);
      expect((document.querySelector('[data-extra-isin]') as HTMLInputElement).value).toBe(
        'IE0000000003',
      );
      await saveDraft();
      expect(await p).toEqual({
        date: '2024-06',
        notes: '',
        cash: 0,
        broker: 1000,
        retired: 123,
        historical_metadata: 321,
        'position:broker:IE00B4L5Y983': 300,
        'position:broker:IE0000000003': 0,
      });
      expect(baseline['position:broker:IE0000000001']).toBe(100);
    },
  );

  it('validates persisted/manual duplicates, removes new rows, and cancels without mutation', async () => {
    const baseline = {
      date: '2024-06',
      cash: 0,
      broker: 1000,
      'position:broker:IE0000000001': 100,
    };
    const p = snapshotDialog(baseOpts({ existing: baseline }));
    (document.querySelector('.snap-etf-toggle') as HTMLElement).click();
    addHolding('IE0000000002');
    const rows = document.querySelectorAll('.snap-etf-extra');
    const isin = rows[1].querySelector('[data-extra-isin]') as HTMLInputElement;
    isin.value = 'IE0000000001';
    (rows[1].querySelector('[data-etf-isin]') as HTMLInputElement).value = '0';
    getSubmit()!.click();
    expect(isin.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('#snapd-etf-broker-err')!.textContent).toContain('duplicates');
    (rows[1].querySelector('.js-snapd-remove') as HTMLElement).click();
    expect(document.activeElement).toBe(rows[0].querySelector('[data-extra-isin]'));
    (rows[0].querySelector('.js-snapd-remove') as HTMLElement).click();
    expect(document.activeElement).toBe(document.querySelector('.js-snapd-extra'));
    expect((document.querySelector('.snap-etf-recon') as HTMLElement).style.display).toBe('');
    expect(document.querySelector('.snap-etf-recon-remain')!.textContent).toContain(fmtEur2(1000));
    getCancel()!.click();
    expect(await p).toBeNull();
    expect(baseline).toEqual({
      date: '2024-06',
      cash: 0,
      broker: 1000,
      'position:broker:IE0000000001': 100,
    });
  });

  it('compares Review with the previous month and folds closed accounts', async () => {
    snapshotDialog(
      baseOpts({
        accounts: [
          { id: 'cash', label: 'Cash', moneyType: 'cash', currency: 'EUR' },
          { id: 'fresh', label: 'Fresh', moneyType: 'savings', currency: 'EUR' },
          {
            id: 'old',
            label: 'Old',
            moneyType: 'savings',
            currency: 'EUR',
            closedPeriods: [{ closedFromMonth: '2023-01' }],
          },
        ],
        existing: { date: '2024-06', cash: 150, fresh: 20 },
        previousFor: () => ({ date: '2024-05', cash: 100 }),
      }),
    );
    await reviewDraft();
    const review = document.querySelector('.snapd-review')!.textContent;
    expect(review).toContain('vs May');
    expect(review).toContain('+50 €');
    expect(review).toContain('new');
    expect(review).toContain('saved as 0');
    getCancel()!.click();
  });

  it('sets aside closed accounts and accounts first saved after the edited month', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const p = snapshotDialog(
      baseOpts({
        accounts: [
          { id: 'cash', label: 'Cash', moneyType: 'cash', currency: 'EUR' },
          { id: 'later', label: 'Later', moneyType: 'savings', currency: 'EUR' },
          {
            id: 'old',
            label: 'Old',
            moneyType: 'savings',
            currency: 'EUR',
            closedPeriods: [{ closedFromMonth: '2023-01' }],
          },
        ],
        existing: { date: '2024-06', cash: 10 },
        firstMonths: { cash: '2024-01', later: '2025-01', old: '2020-01' },
        onSave,
      }),
    );
    const listOf = (id: string) =>
      document.querySelector(`#snapd-acc-${id}`)!.closest('[data-fold], [data-group]')!;
    expect(listOf('cash').getAttribute('data-group')).toBe('cash');
    expect(listOf('later').getAttribute('data-fold')).toBe('unopened');
    expect(listOf('old').getAttribute('data-fold')).toBe('closed');
    expect(document.querySelector('.snapd-live')!.textContent).toContain('1 of 1 reviewed');
    await saveDraft();
    await p;
    expect(onSave).toHaveBeenCalledWith({ date: '2024-06', notes: '', cash: 10, old: 0 });

    snapshotDialog(
      baseOpts({
        existing: { date: '2024-06', cash: 10 },
        firstMonths: { cash: '2024-01', broker: '2025-01' },
      }),
    );
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).not.toContain('have no value');
    getCancel()!.click();
  });

  it('steps months with the arrows, but not past the last completed month or with changes', () => {
    const onSwitchMonth = vi.fn();
    snapshotDialog(baseOpts({ prefill: { date: '2024-03' }, onSwitchMonth }));
    const next = document.querySelector<HTMLButtonElement>('[data-month-step="1"]')!;
    expect(next.disabled).toBe(false);
    document.querySelector<HTMLElement>('[data-month-step="-1"]')!.click();
    expect(onSwitchMonth).toHaveBeenCalledWith('2024-02');
    snapshotDialog(baseOpts());
    expect(document.querySelector<HTMLButtonElement>('[data-month-step="1"]')!.disabled).toBe(true);
    getCancel()!.click();

    onSwitchMonth.mockClear();
    snapshotDialog(baseOpts({ prefill: { date: '2024-03' }, onSwitchMonth }));
    document.querySelector<HTMLInputElement>('#snapd-eur')!.click();
    document.querySelector<HTMLElement>('[data-month-step="-1"]')!.click();
    expect(onSwitchMonth).toHaveBeenCalledWith('2024-02');
    getCancel()!.click();

    onSwitchMonth.mockClear();
    snapshotDialog(baseOpts({ prefill: { date: '2024-03' }, onSwitchMonth }));
    const month = document.querySelector<HTMLInputElement>('#snapd-date')!;
    month.type = 'text';
    const cash = document.querySelector<HTMLInputElement>('#snapd-acc-cash')!;
    cash.value = '5';
    cash.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector<HTMLElement>('[data-month-step="-1"]')!.click();
    expect(onSwitchMonth).not.toHaveBeenCalled();
    expect(month.value).toBe('2024-03');
    expect(document.querySelector('#snapd-date-err')!.textContent).toContain('Save or close');
    getCancel()!.click();
  });

  it('stays on its month after a holding is removed', () => {
    const onSwitchMonth = vi.fn();
    snapshotDialog(baseOpts({ prefill: { date: '2024-03' }, onSwitchMonth }));
    (document.querySelector('.snap-etf-toggle') as HTMLButtonElement).click();
    addHolding('US0378331005');
    const remove = document.querySelector<HTMLElement>('.js-snapd-remove')!;
    expect(remove).not.toBeNull();
    remove.click();
    document.querySelector<HTMLElement>('[data-month-step="-1"]')!.click();
    expect(onSwitchMonth).not.toHaveBeenCalled();
    getCancel()!.click();
  });

  it('rejects an incomplete ISIN in the holding search', () => {
    snapshotDialog(baseOpts());
    const rows = document.querySelectorAll('.snap-etf-extra').length;
    addHolding('IE00');
    expect(document.querySelector('.snapd-add-search .dialog-error')!.textContent).toContain(
      'full ISIN',
    );
    expect(document.querySelectorAll('.snap-etf-extra')).toHaveLength(rows);
    getCancel()!.click();
  });

  it('shows shared currency infoTip without toggling the checkbox and cleans up on cancel', () => {
    snapshotDialog(baseOpts());
    const tip = document.querySelector<HTMLElement>('.snapd-currency-help .info-tip')!;
    const checkbox = document.querySelector<HTMLInputElement>('#snapd-eur')!;
    expect(tip.dataset.tipBound).toBe('1');
    expect(tip.tabIndex).toBe(0);
    tip.click();
    expect(document.querySelector('.info-tip-pop')!.textContent).toContain('native currency');
    expect(checkbox.checked).toBe(false);
    getCancel()!.click();
    expect(document.querySelector('.info-tip-pop')).toBeNull();
    snapshotDialog(baseOpts({ accounts: accounts.map((a) => ({ ...a, currency: 'EUR' })) }));
    expect(document.querySelector('.snapd-currency-help')).toBeNull();
    getCancel()!.click();
  });

  it('dismisses currency infoTip when entering review and supports keyboard focus', async () => {
    snapshotDialog(baseOpts());
    setField('snapd-acc-cash', '0');
    setField('snapd-acc-broker', '0');
    const tip = document.querySelector<HTMLElement>('.snapd-currency-help .info-tip')!;
    tip.focus();
    expect(document.querySelector('.info-tip-pop')).not.toBeNull();
    tip.blur();
    expect(document.querySelector('.info-tip-pop')).toBeNull();
    tip.click();
    await reviewDraft();
    expect(document.querySelector('.info-tip-pop')).toBeNull();
    getCancel()!.click();
  });

  it('marks the arrow that leads to a missing month, and the missing month itself', () => {
    const month = (back: number) => shiftMonth(lastLoggableMonth(), -back);
    snapshotDialog(
      baseOpts({
        existingMonths: [month(3), month(1)],
        prefill: { date: month(0), cash: 0, broker: 900 },
      }),
    );
    const arrow = (by: number) => document.querySelector(`[data-month-step="${by}"]`)!;
    const picker = () => document.querySelector('.snapd-month')!;
    expect(arrow(-1).classList).toContain('has-missing');
    expect(arrow(1).classList).not.toContain('has-missing');
    expect(picker().classList).not.toContain('is-missing');

    setField('snapd-date', month(2));
    document.getElementById('snapd-date')!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(picker().classList).toContain('is-missing');
    expect(arrow(-1).classList).not.toContain('has-missing');
    getCancel()!.click();
  });

  it('names the copied balances that were never edited', async () => {
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 100, broker: 900 },
        copiedFromMonth: '2024-05',
      }),
    );
    setField('snapd-acc-cash', '250');
    await reviewDraft();
    const review = document.querySelector('.snapd-review')!.textContent!;
    expect(review).toContain('Still copied from May 2024: Broker.');
    getCancel()!.click();
  });

  it('does not name a copied balance that was typed again unchanged', async () => {
    snapshotDialog(
      baseOpts({
        prefill: { date: '2024-06', cash: 100, broker: 900 },
        copiedFromMonth: '2024-05',
      }),
    );
    setField('snapd-acc-cash', '250');
    setField('snapd-acc-broker', '900');
    await reviewDraft();
    expect(document.querySelector('.snapd-review')!.textContent).not.toContain('Still copied');
    getCancel()!.click();
  });
});
