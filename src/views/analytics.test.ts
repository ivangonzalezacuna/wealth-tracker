/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('echarts/core', () => import('../test-support/echartsMock'));
import { chartFor } from '../test-support/echartsMock';

const MOCK_ACCOUNTS = [
  {
    id: 'acct_inv',
    moneyType: 'investment',
    institution: 'Broker',
    country: 'Germany',
    group: 'Retirement',
    label: 'Broker',
    color: '#111111',
    isPrimaryInvestment: true,
    order: 1,
  },
  {
    id: 'acct_cash',
    moneyType: 'savings',
    institution: 'Bank',
    country: 'Spain',
    group: 'Liquid',
    label: 'Cash',
    color: '#222222',
    isPrimaryInvestment: false,
    order: 2,
  },
];

const MOCK_HOLDINGS: Record<string, unknown>[] = [];

vi.mock('../store/config', () => ({
  getAccounts: () => MOCK_ACCOUNTS,
  getHoldings: () => MOCK_HOLDINGS,
  getSettings: () => ({ riskFreeRate: '2' }),
  getNumberSetting: (_key: string, defaultVal: number) => defaultVal,
  isConfigLoaded: () => true,
  getACCTS: () => [
    { key: 'acct_inv', label: 'Broker', color: '#111111' },
    { key: 'acct_cash', label: 'Cash', color: '#222222' },
  ],
  getISINMap: () => ({}),
  getMETA: () => ({}),
  getISIN_ORDER: () => [],
}));

import { renderAnalytics } from './analytics';
import { appTemplate } from '../template';
import type { PortfolioData, Snapshot, Transaction } from '../types';

function makeSnap(date: string, investment: number, cash = 0): Snapshot {
  return { date, acct_inv: investment, acct_cash: cash };
}

function monthlySnaps(startYear: number, startMonth: number, count: number): Snapshot[] {
  const snaps: Snapshot[] = [];
  for (let i = 0; i < count; i++) {
    const m = startMonth - 1 + i;
    const year = startYear + Math.floor(m / 12);
    const month = (m % 12) + 1;
    snaps.push(makeSnap(`${year}-${String(month).padStart(2, '0')}`, 1000 + i * 10, 0));
  }
  return snaps;
}

function makePd(): PortfolioData {
  return {
    etfs: {},
    divHist: [],
    intHist: [],
    monthly: {},
    monthlyBy: {},
    months: [],
    totalInv: 1200,
    totalDivNet: 0,
    totalTax: 0,
    totalFees: 0,
    standaloneFees: 0,
    otherTax: 0,
    totalInterest: 0,
    totalIntGross: 0,
    totalIntTax: 0,
    realizedPnL: 0,
    interestBySource: {},
    taxBySource: {},
  };
}

describe('renderAnalytics', () => {
  beforeEach(async () => {
    await (await import('./charts')).loadCharts();
    document.body.innerHTML = appTemplate();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });

  it('uses investment account value for dividend yield and anchors income windows to imported data', () => {
    const snaps = [makeSnap('2025-03', 900, 9000), makeSnap('2026-03', 1000, 9000)];
    const txs: Transaction[] = [
      {
        id: 'd-old',
        date: '2025-01-15',
        source: 'broker',
        type: 'DIVIDEND',
        name: 'ETF',
        isin: 'X',
        shares: 0,
        price: 0,
        amount: 20,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
      {
        id: 'd-new',
        date: '2025-12-15',
        source: 'broker',
        type: 'DIVIDEND',
        name: 'ETF',
        isin: 'X',
        shares: 0,
        price: 0,
        amount: 100,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
      {
        id: 'buy-anchor',
        date: '2026-03-01',
        source: 'broker',
        type: 'BUY',
        name: 'ETF',
        isin: 'X',
        shares: 1,
        price: 1000,
        amount: 1000,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ];

    renderAnalytics(makePd(), snaps, txs);

    const incomeTiles = Array.from(document.querySelectorAll('#an-kpis-income .kpi-group-row'));
    const trailingTile = incomeTiles.find((el) => el.textContent?.includes('Trailing 12M Income'));
    const yoyTile = incomeTiles.find((el) => el.textContent?.includes('Income Growth (YoY)'));

    expect(trailingTile?.querySelector('.kpi-group-sub')?.textContent).toContain(
      'through Mar 2026 · 10% of account value',
    );
    expect(yoyTile?.querySelector('.kpi-group-sub')?.textContent).toBe(
      'Mar 2026 vs Mar 2025 (12M windows)',
    );
    expect(document.querySelector('#an-kpis-l1 .kpi-group-result')).toBeNull();

    renderAnalytics(
      makePd(),
      snaps,
      txs.map((tx) => ({ ...tx, amount: tx.amount * 2 })),
    );
    const income = chartFor('c-an-income')!.option as Record<string, any>;
    expect(income.series[0].data).toContain(200);
    expect(income.series[0].data).not.toContain(100);
    expect(income.series[0].itemStyle.borderRadius).toEqual([3, 3, 0, 0]);
  });

  it('gates risk metrics until 24 months of history while keeping income analytics visible', () => {
    const snaps = [makeSnap('2025-01', 900, 9000), makeSnap('2026-03', 1000, 9000)];
    const txs: Transaction[] = [
      {
        id: 'div-1',
        date: '2026-03-15',
        source: 'broker',
        type: 'DIVIDEND',
        name: 'ETF',
        isin: 'X',
        shares: 0,
        price: 0,
        amount: 12,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ];

    renderAnalytics(makePd(), snaps, txs);

    expect(document.querySelector('#an-advanced .card-title')?.textContent).toContain(
      'How risky was it',
    );
    expect(document.querySelector('#an-advanced .card-title')?.textContent).not.toContain(
      '/24 months',
    );
    expect(document.getElementById('an-risk-metrics-note')?.textContent).toContain(
      'Risk figures need 24 recorded months',
    );
    expect(
      (document.getElementById('an-risk-metrics-note-card') as HTMLElement).style.display,
    ).toBe('');
    expect(document.getElementById('an-kpis-risk')?.textContent).toBe('');
    expect((document.getElementById('an-drawdown-card') as HTMLElement).style.display).toBe('none');
    expect((document.getElementById('an-income') as HTMLElement).style.display).toBe('');
  });

  it('keeps flow ranges on the latest rendered data', () => {
    renderAnalytics(makePd(), [makeSnap('2025-01', 900), makeSnap('2025-02', 950)], []);
    renderAnalytics(makePd(), [makeSnap('2026-01', 2000), makeSnap('2026-02', 2200)], []);
    const contrib = chartFor('c-an-contrib')!.option as Record<string, any>;
    expect(contrib.series[1].data.map((d: { value: number }) => d.value)).toEqual([200]);
  });

  const yearRows = () => [...document.querySelectorAll<HTMLElement>('.ret-year')];

  it('shows the latest ten years and pages through longer histories', () => {
    renderAnalytics(makePd(), monthlySnaps(1986, 1, 40 * 12), []);
    expect(yearRows().map((r) => r.dataset.year)[0]).toBe('2025');
    expect(yearRows()).toHaveLength(10);
    document.querySelector<HTMLElement>('#an-returns-pagination .js-page-next')!.click();
    expect(yearRows()[0].dataset.year).toBe('2015');
  });

  it('keeps the returns heatmap locked below 24 months', () => {
    renderAnalytics(makePd(), monthlySnaps(2024, 1, 14), []);
    expect(yearRows()).toHaveLength(0);
    expect(document.getElementById('an-returns')!.textContent).toContain('unlocks after 24');
  });

  it('marks partial years and says how many months they cover', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-01') });
    renderAnalytics(makePd(), monthlySnaps(2024, 1, 30), []);
    vi.useRealTimers();
    const [latest] = yearRows();
    expect(latest.querySelector('.ret-coverage')!.textContent).toBe('6 mo');
    expect(latest.getAttribute('aria-label')).toContain('6 of 12 months');
  });

  it('shows annual return, market gain and net contributions per year', () => {
    const snaps = monthlySnaps(2023, 1, 40);
    const withDeposit = snaps.map((s) =>
      s.date >= '2024-03' ? { ...s, acct_inv: Number(s.acct_inv) + 500 } : s,
    );
    const deposit: Transaction = {
      id: 'dep-1',
      date: '2024-03-05',
      source: 'broker',
      type: 'DEPOSIT',
      name: 'Funding',
      isin: '',
      shares: 0,
      price: 0,
      amount: -500,
      fee: 0,
      tax: 0,
      currency: 'EUR',
      fxRate: 1,
    };
    renderAnalytics(makePd(), withDeposit, [deposit]);
    expect(yearRows().map((r) => r.dataset.year)).toEqual(['2026', '2025', '2024', '2023']);
    yearRows()[2].click();
    const stats = [...document.querySelectorAll('.ret-stat-value')];
    expect(stats[0].textContent).toMatch(/^\+\d+,\d%$/);
    expect((stats[0] as HTMLElement).dataset.tone).toBe('pos');
    expect(stats[1].textContent).toContain('120');
    expect(stats[2].textContent).toContain('500');
    expect(document.querySelectorAll('.ret-tile')).toHaveLength(12);
    document.querySelector<HTMLButtonElement>('.js-ret-next')!.click();
    expect(document.getElementById('returns-dialog-title')!.textContent).toBe('2025');
    document.querySelector<HTMLButtonElement>('.js-ret-close')!.click();
    expect(document.querySelector('.returns-dialog-overlay')).toBeNull();
  });

  it('keeps risk readiness separate from the heatmap count gate', () => {
    renderAnalytics(makePd(), monthlySnaps(2023, 1, 24), []);
    expect(document.getElementById('an-kpis-risk')!.style.display).toBe('none');
    renderAnalytics(makePd(), monthlySnaps(2023, 1, 25), []);
    expect(document.querySelectorAll('#an-kpis-risk .kpi-group-row')).toHaveLength(7);
    const withGap = monthlySnaps(2023, 1, 40).filter((_, index) => index !== 10);
    renderAnalytics(makePd(), withGap, []);
    expect(document.getElementById('an-kpis-risk')!.style.display).toBe('');
    expect(document.querySelector('.ret-year')).not.toBeNull();
    expect(document.getElementById('an-gap-warn')!.textContent).toContain(
      '1 month has no snapshot',
    );
  });

  it('notes missing deposits only when purchases exist without any deposit or withdrawal', () => {
    const snaps = [makeSnap('2024-01', 1000), makeSnap('2024-02', 1500)];
    const tx = (type: string, id: string) =>
      ({
        id,
        date: '2024-02-05',
        source: 'broker',
        type,
        name: 'x',
        isin: 'IE00B4L5Y983',
        shares: 1,
        price: 100,
        amount: -100,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      }) as Transaction;
    const note = () => document.getElementById('an-deposits-note') as HTMLElement;

    renderAnalytics(makePd(), snaps, []);
    expect(note().hidden).toBe(true);
    renderAnalytics(makePd(), snaps, [tx('BUY', 'b1')]);
    expect(note().hidden).toBe(false);
    expect(note().textContent).toContain('Log data');
    expect(note().querySelector('a')).toBeNull();
    renderAnalytics(makePd(), snaps, [tx('BUY', 'b1'), tx('DEPOSIT', 'd1')]);
    expect(note().hidden).toBe(true);
  });

  it('shows balance changes in euros and no percentage-point annual differences', () => {
    renderAnalytics(makePd(), [makeSnap('2025-01', 1000), makeSnap('2026-01', 1200)], []);
    expect(document.querySelector('#an-kpis-l1 .kpi-val')!.textContent).toBe('200,00 €');
    expect(document.querySelector('#an-kpis-l2 .row-val')!.textContent).toMatch(/^\+200,00\s€$/);
    renderAnalytics(makePd(), monthlySnaps(2023, 1, 40), []);
    expect(document.getElementById('an-returns')!.textContent).not.toContain(' pp');
  });

  it('renders drawdown with a zero ceiling, distinct percent ticks and a trough marker', () => {
    renderAnalytics(makePd(), monthlySnaps(2023, 1, 36), []);
    const flat = chartFor('c-an-drawdown')!.option as Record<string, any>;
    expect(flat.yAxis.min).toBe(-1);
    expect(flat.series[0].markPoint).toBeUndefined();

    const dipped = monthlySnaps(2023, 1, 36).map((s, i) =>
      i === 20 ? { ...s, acct_inv: Number(s.acct_inv) * 0.8 } : s,
    );
    renderAnalytics(makePd(), dipped, []);
    const drawdown = chartFor('c-an-drawdown')!.option as Record<string, any>;
    expect(drawdown.yAxis.max).toBe(0);
    expect(drawdown.yAxis.min).toBeUndefined();
    expect(drawdown.series[0].markPoint.data[0]).toMatchObject({ type: 'min' });
    const format = drawdown.yAxis.axisLabel.formatter as (value: number) => string;
    for (const values of [
      [0, -0.5, -1, -1.5, -2],
      [0, -20, -40, -60],
    ]) {
      const labels = values.map(format);
      expect(new Set(labels).size).toBe(values.length);
    }
    expect(format(-1.5)).toBe('\u22121,5%');
  });

  it('renders contribution and allocation charts with native legends and data view', () => {
    const snaps = [
      makeSnap('2025-01', 900, 100),
      makeSnap('2025-02', 950, 110),
      makeSnap('2025-03', 980, 120),
    ];
    renderAnalytics(makePd(), snaps, []);

    const contrib = chartFor('c-an-contrib')!.option as Record<string, any>;
    expect(contrib.legend.data).toEqual(['Contributed', 'Market movement']);
    expect(contrib.series.map((s: { stack: string }) => s.stack)).toEqual(['contrib', 'contrib']);
    expect(contrib.toolbox.feature.myDataTable).toBeDefined();

    const alloc = chartFor('c-an-alloc-acct')!.option as Record<string, any>;
    expect(alloc.series[0]).toMatchObject({ type: 'bar', stack: 'share' });
    expect(alloc.legend.orient).toBe('vertical');
    expect(alloc.toolbox.feature.myDataTable).toBeDefined();
  });

  it('holdings panel picks the first dimension with a real split, switches, and filters inactive', () => {
    const holding = (isin: string, shortName: string, active: boolean) => ({
      isin,
      name: `${shortName} ETF`,
      shortName,
      color: '#333333',
      acc: true,
      active,
      assetClass: 'equity',
      region: isin === 'B' ? 'europe' : 'global',
      foldInto: '',
      order: 1,
    });
    MOCK_HOLDINGS.splice(
      0,
      MOCK_HOLDINGS.length,
      holding('A', 'World', true),
      holding('B', 'Europe', true),
      holding('C', 'Old', false),
    );
    const pd = makePd();
    pd.etfs = {
      A: { cost: 600 },
      B: { cost: 300 },
      C: { cost: 100 },
    } as unknown as PortfolioData['etfs'];
    const snaps = [makeSnap('2025-01', 1000, 500), makeSnap('2025-02', 1200, 550)];
    try {
      renderAnalytics(pd, snaps, []);
      const names = () =>
        (chartFor('c-an-alloc-hold')!.option as Record<string, any>).series.map(
          (d: { name: string }) => d.name,
        );
      expect(document.querySelector('[data-hold-dim="region"]')?.getAttribute('aria-pressed')).toBe(
        'true',
      );
      expect(names()).toEqual(['Global', 'Europe']);

      (document.querySelector('[data-hold-dim="holding"]') as HTMLElement).click();
      expect(names()).toEqual(['World', 'Europe']);

      const inactive = document.getElementById('an-alloc-hold-inactive') as HTMLButtonElement;
      expect(inactive.hidden).toBe(false);
      expect(inactive.textContent).toBe('Show inactive');
      inactive.click();
      expect(names()).toEqual(['World', 'Europe', 'Old']);
      expect(inactive.textContent).toBe('Hide inactive');
      expect(inactive.getAttribute('aria-pressed')).toBe('true');
      inactive.click();
      expect(names()).toEqual(['World', 'Europe']);
      expect(inactive.textContent).toBe('Show inactive');
    } finally {
      MOCK_HOLDINGS.splice(0, MOCK_HOLDINGS.length);
    }
  });

  it('holdings panel shows an empty note instead of a blank chart without purchases', () => {
    renderAnalytics(makePd(), [makeSnap('2025-01', 1000, 500), makeSnap('2025-02', 1200, 550)], []);
    expect(document.getElementById('an-alloc-hold-empty')?.hidden).toBe(false);
    expect(
      (document.getElementById('c-an-alloc-hold')!.closest('.chart-wrap') as HTMLElement).hidden,
    ).toBe(true);
  });

  it('renders allocation by country accessible via account donut group toggle', () => {
    const snaps = [makeSnap('2025-01', 1000, 500), makeSnap('2025-02', 1200, 550)];
    renderAnalytics(makePd(), snaps, []);

    const toggleWrap = document.getElementById('an-alloc-acct-toggle-wrap');
    expect(toggleWrap).not.toBeNull();
    const countryBtn = toggleWrap?.querySelector(
      '[data-acct-group="country"]',
    ) as HTMLElement | null;
    expect(countryBtn).not.toBeNull();

    countryBtn?.click();
    const legend = (chartFor('c-an-alloc-acct')!.option as Record<string, any>).series
      .map((d: { name: string }) => d.name)
      .join(' ');
    expect(legend).toContain('Germany');
    expect(legend).toContain('Spain');
  });

  it('renders allocation by group accessible via account donut group toggle', () => {
    const snaps = [makeSnap('2025-01', 1000, 500), makeSnap('2025-02', 1200, 550)];
    renderAnalytics(makePd(), snaps, []);

    const toggleWrap = document.getElementById('an-alloc-acct-toggle-wrap');
    expect(toggleWrap).not.toBeNull();
    const groupBtn = toggleWrap?.querySelector('[data-acct-group="group"]') as HTMLElement | null;
    expect(groupBtn).not.toBeNull();

    groupBtn?.click();
    const legend = (chartFor('c-an-alloc-acct')!.option as Record<string, any>).series
      .map((d: { name: string }) => d.name)
      .join(' ');
    expect(legend).toContain('Retirement');
    expect(legend).toContain('Liquid');
  });

  it('uses external deposit and withdrawal flows for TWR', () => {
    const snaps = [
      makeSnap('2024-01', 1000, 0),
      makeSnap('2024-02', 1200, 0),
      makeSnap('2024-03', 1270, 0),
    ];
    const txs: Transaction[] = [
      {
        id: 'dep-1',
        date: '2024-02-05',
        source: 'broker',
        type: 'DEPOSIT',
        name: 'Funding',
        isin: '',
        shares: 0,
        price: 0,
        amount: -100,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
      {
        id: 'wd-1',
        date: '2024-03-10',
        source: 'broker',
        type: 'WITHDRAWAL',
        name: 'Withdrawal',
        isin: '',
        shares: 0,
        price: 0,
        amount: -50,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ];

    renderAnalytics(makePd(), snaps, txs);

    const perfTiles = Array.from(document.querySelectorAll('#an-kpis-l1 .kpi'));
    const twrTile = perfTiles.find((el) => el.textContent?.includes('Investment return (TWR)'));

    expect(twrTile?.querySelector('.kpi-val')?.textContent).toBe('20,2%');
  });

  it('uses normalized external cash flows for IRR', () => {
    const snaps = [makeSnap('2024-01', 1000, 0), makeSnap('2025-01', 1100, 0)];
    const txs: Transaction[] = [
      {
        id: 'dep-1',
        date: '2024-01-05',
        source: 'broker',
        type: 'DEPOSIT',
        name: 'Funding',
        isin: '',
        shares: 0,
        price: 0,
        amount: -1000,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ];

    renderAnalytics(makePd(), snaps, txs);

    const perfTiles = Array.from(document.querySelectorAll('#an-kpis-l1 .kpi'));
    const irrTile = perfTiles.find((el) => el.textContent?.includes('Your yearly return (IRR)'));

    expect(irrTile?.querySelector('.kpi-val')?.textContent).not.toBe('-');
    expect(irrTile?.querySelector('.kpi-sub')?.textContent).toContain('XIRR, annualized');
  });

  it('shows no yearly rate before 12 months', () => {
    const snaps = [makeSnap('2024-01', 1000, 0), makeSnap('2024-02', 1100, 0)];
    const txs: Transaction[] = [
      {
        id: 'dep-1',
        date: '2024-01-05',
        source: 'broker',
        type: 'DEPOSIT',
        name: 'Funding',
        isin: '',
        shares: 0,
        price: 0,
        amount: -1000,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ];

    renderAnalytics(makePd(), snaps, txs);

    const perfTiles = Array.from(document.querySelectorAll('#an-kpis-l1 .kpi'));
    const irrTile = perfTiles.find((el) => el.textContent?.includes('Your yearly return (IRR)'));

    expect(irrTile?.querySelector('.kpi-val')?.textContent).toBe('-');
    expect(irrTile?.querySelector('.kpi-sub')?.textContent).toBe('1/12 months recorded');
  });

  it('shows no returns when no money in is recorded', () => {
    const snaps = [makeSnap('2024-01', 1000, 0), makeSnap('2025-01', 1100, 0)];
    const txs: Transaction[] = [
      {
        id: 'dep-1',
        date: '2024-01-05',
        source: 'broker',
        type: 'BUY',
        name: 'Funding',
        isin: 'IE00B4L5Y983',
        shares: 0,
        price: 0,
        amount: -1000,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ];

    renderAnalytics(makePd(), snaps, txs);

    const perfTiles = Array.from(document.querySelectorAll('#an-kpis-l1 .kpi'));

    for (const tile of perfTiles.slice(1, 3)) {
      expect(tile.querySelector('.kpi-val')?.textContent).toBe('-');
      expect(tile.querySelector('.kpi-sub')?.textContent).toBe('needs deposits or holding values');
    }
  });

  it('keeps heatmap locked before 24 months and shows long-horizon guidance', () => {
    const snaps = monthlySnaps(2024, 1, 14);
    renderAnalytics(makePd(), snaps, []);
    expect(document.getElementById('an-returns')?.textContent).toContain(
      'Heatmap unlocks after 24 recorded months',
    );
    expect(document.querySelector('.ret-year')).toBeNull();
  });

  it('hides the level-2 section (including annual table card) when fewer than 2 snapshots exist', () => {
    const snaps = [makeSnap('2025-06', 1000, 0)];
    renderAnalytics(makePd(), snaps, []);
    const level2 = document.getElementById('an-level2') as HTMLElement;
    expect(level2.style.display).toBe('none');
  });
});
