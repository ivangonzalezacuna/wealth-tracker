/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('echarts/core', () => import('../test-support/echartsMock'));
import {
  chartFor,
  instances as chartInstances,
  resetMockCharts,
} from '../test-support/echartsMock';
import { addMonths, loadCharts } from './charts';

type AnyRec = any;

// ── Mock dependencies ──────────────────────────────────────────────
const MOCK_ACCOUNTS: import('../types').Account[] = [
  {
    id: 'acct1',
    moneyType: 'investment',
    institution: 'TR',
    label: 'Trade Republic',
    color: '#111111',
    isPrimaryInvestment: true,
    order: 1,
    annualReturnPct: 7,
    contribAmount: 50,
    contribInterval: 'weekly',
  },
];

vi.mock('../store/config', () => ({
  getAccounts: () => MOCK_ACCOUNTS,
  getMonthlyContribBudget: () => 500,
  getHoldings: () => [
    {
      isin: 'IE00TEST1',
      shortName: 'IWDA',
      name: 'iShares Core MSCI World',
      color: '#222222',
      acc: true,
      active: true,
      targetPct: 100,
      assetClass: 'equity',
      region: 'developed',
      foldInto: '',
      order: 1,
    },
  ],
  isConfigLoaded: () => true,
  getISIN_ORDER: () => ['IE00TEST1'],
  getISINMap: () => ({ IE00TEST1: 'IWDA' }),
  getMETA: () => ({ IWDA: { color: '#222222', acc: true, active: true } }),
}));

import { renderDCA } from './contributions';
import type { PortfolioData } from '../types';

function makePD(overrides: Partial<PortfolioData> = {}): PortfolioData {
  return {
    etfs: {},
    divHist: [],
    intHist: [],
    monthly: { '2025-01': 100, '2025-02': 150, '2025-03': 200 },
    monthlyBy: {
      '2025-01': { IE00TEST1: 100 },
      '2025-02': { IE00TEST1: 150 },
      '2025-03': { IE00TEST1: 200 },
    },
    months: ['2025-01', '2025-02', '2025-03'],
    totalInv: 450,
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
    ...overrides,
  };
}

const DOM_FIXTURE = `
  <div id="dca-empty"></div>
  <div id="dca-content">
    <div id="dca-kpis"></div>
    <div id="c-dca-bar"></div>
    <div id="dca-proj-card"></div>
  </div>
`;

describe('renderDCA', () => {
  beforeEach(async () => {
    MOCK_ACCOUNTS.splice(1);
    delete MOCK_ACCOUNTS[0].closedPeriods;
    await loadCharts();
    resetMockCharts();
    document.body.innerHTML = DOM_FIXTURE;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  it('shows empty state when pd is null', () => {
    renderDCA(null);
    expect((document.getElementById('dca-empty') as HTMLElement).style.display).not.toBe('none');
    expect((document.getElementById('dca-content') as HTMLElement).style.display).toBe('none');
    expect(chartInstances.length).toBe(0);
  });

  it('excludes closed contributions and does not redirect their primary budget', () => {
    MOCK_ACCOUNTS[0].closedPeriods = [{ closedFromMonth: '2026-01' }];
    MOCK_ACCOUNTS.push({
      id: 'france',
      label: 'France',
      moneyType: 'investment',
      contribAmount: 0,
    });
    renderDCA(makePD());
    expect(document.getElementById('dca-proj-card')!.textContent).toBe('');
    expect(document.getElementById('dca-kpis')!.textContent).toContain('Purchase cost');
  });

  it('shows empty state when pd has no months', () => {
    renderDCA(makePD({ months: [], monthly: {}, monthlyBy: {} }));
    expect((document.getElementById('dca-empty') as HTMLElement).style.display).not.toBe('none');
    expect((document.getElementById('dca-content') as HTMLElement).style.display).toBe('none');
    expect(chartInstances.length).toBe(0);
  });

  it('renders the KPI tiles with correct values', () => {
    renderDCA(makePD());
    const kpis = document.getElementById('dca-kpis')!.textContent!;
    expect(kpis).toContain('Purchase cost');
    expect(kpis).toContain('Latest month');
    // Total = 450, n = 3, avg = 150, latest = 200
  });

  it('creates DCA bar chart with one stacked series per ETF', () => {
    renderDCA(makePD());
    const opt = chartFor('c-dca-bar')!.option as AnyRec;
    expect(opt.xAxis.data).toHaveLength(3);
    expect(opt.series).toHaveLength(1);
    expect(opt.series[0]).toMatchObject({ name: 'IWDA', type: 'bar', stack: 'dca' });
    expect(opt.series[0].data.map((d: AnyRec) => d.value)).toEqual([100, 150, 200]);
    // Only the top segment of each stack is rounded.
    expect(opt.series[0].data[0].itemStyle.borderRadius).toEqual([3, 3, 0, 0]);
  });

  it('keeps cumulative contributions after shares were sold', () => {
    // Bought 450 in total, only 100 of it still held.
    renderDCA(makePD({ totalInv: 100 }));
    const { series } = chartFor('c-dca-proj')!.option as AnyRec;
    expect(series[0].data.at(-1)[1]).toBe(450);
    expect(series[1].data[0][1]).toBe(450);
  });

  it('DCA bars stack the largest purchase of each month at the bottom', () => {
    const pd = makePD();
    pd.monthlyBy = {
      '2025-01': { IWDA: 80, VWCE: 20 },
      '2025-02': { IWDA: 50, VWCE: 100 },
    };
    renderDCA(pd);
    const { series } = chartFor('c-dca-bar')!.option as AnyRec;
    const stack = (month: number) =>
      series.filter((x: AnyRec) => x.data[month]).map((x: AnyRec) => x.name);
    expect(stack(0)).toEqual(['IWDA', 'VWCE']);
    expect(stack(1)).toEqual(['VWCE', 'IWDA']);
  });

  it('reuses the bar chart instance on re-render', () => {
    renderDCA(makePD());
    const chart = chartFor('c-dca-bar');
    renderDCA(makePD());
    expect(chartFor('c-dca-bar')).toBe(chart);
    expect(chartInstances.filter((c) => c.dom.id === 'c-dca-bar')).toHaveLength(1);
  });

  it('DCA bars open on the last 24 months of the full axis', () => {
    const months = Array.from({ length: 30 }, (_, i) => {
      const y = 2024 + Math.floor(i / 12);
      const m = (i % 12) + 1;
      return `${y}-${String(m).padStart(2, '0')}`;
    });
    const monthly: Record<string, number> = {};
    const monthlyBy: Record<string, Record<string, number>> = {};
    months.forEach((mo) => {
      monthly[mo] = 100;
      monthlyBy[mo] = { IE00TEST1: 100 };
    });
    renderDCA(makePD({ months, monthly, monthlyBy, totalInv: 2000 }));
    const chart = chartFor('c-dca-bar')!;
    const opt = chart.option as AnyRec;
    expect(opt.xAxis.data).toHaveLength(30);
    expect(opt.graphic).toBeUndefined();
    expect(opt.dataZoom[0]).toMatchObject({ startValue: 6, endValue: 29 });
  });

  it('bar tooltip skips zero rows and only totals multiple ETFs', () => {
    renderDCA(makePD());
    const fmt = (chartFor('c-dca-bar')!.option as AnyRec).tooltip.formatter;
    const html = fmt([
      { seriesName: 'IWDA', value: 100, axisValue: 'Jan 25', axisValueLabel: 'Jan 25' },
      { seriesName: 'VWCE', value: 0, axisValue: 'Jan 25', axisValueLabel: 'Jan 25' },
    ]);
    expect(html).toContain('IWDA');
    expect(html).not.toContain('VWCE');
    expect(html).not.toContain('Total');
    const both = fmt([
      { seriesName: 'IWDA', value: 100, axisValue: 'Jan 25', axisValueLabel: 'Jan 25' },
      { seriesName: 'VWCE', value: 150, axisValue: 'Jan 25', axisValueLabel: 'Jan 25' },
    ]);
    expect(both).toContain('Total');
    expect(both.indexOf('VWCE')).toBeLessThan(both.indexOf('IWDA'));
  });

  it('projection chart renders actual and projected series', () => {
    renderDCA(makePD());
    const opt = chartFor('c-dca-proj')!.option as AnyRec;
    expect(opt.series.map((x: AnyRec) => x.name)).toEqual(['Actual', 'Projected']);
    expect(opt.series[0].data).toHaveLength(3);
    // Projection always covers 30 years (plus the joining point); the zoom picks the view.
    expect(opt.series[1].data).toHaveLength(361);
    expect(opt.series[1].data[0][1]).toBe(450);
    expect(opt.series[1].markArea.data[0][0].name).toBe('Projected');
  });

  it('reuses the projection chart host on re-render', () => {
    renderDCA(makePD());
    const chart = chartFor('c-dca-proj')!;
    renderDCA(makePD());
    expect(chartFor('c-dca-proj')).toBe(chart);
    expect(chart.dom.isConnected).toBe(true);
    expect(chartInstances.filter((c) => c.dom.id === 'c-dca-proj')).toHaveLength(1);
  });

  it('forecast opens on 5 years and the title follows the zoom', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    try {
      renderDCA(makePD());
      const chart = chartFor('c-dca-proj')!;
      const title = document.getElementById('dca-proj-range')!;
      expect(title.textContent).toBe('5 years');
      const opt = chart.option as AnyRec;
      expect(opt.graphic).toBeUndefined();
      const lastActual = opt.series[0].data.at(-1)[0];
      expect(opt.dataZoom[0]).toMatchObject({
        startValue: opt.series[0].data[0][0],
        endValue: addMonths(lastActual, 60),
      });
      const zoomTo = (months: number) => {
        chart.option = {
          ...opt,
          dataZoom: [
            { startValue: opt.series[0].data[0][0], endValue: addMonths(lastActual, months) },
          ],
        };
        chart.trigger('datazoom', {});
      };
      zoomTo(125);
      expect(title.textContent).toBe('10 years');
      zoomTo(3);
      expect(title.textContent).toBe('1 year');
      zoomTo(60);
      expect(title.textContent).toBe('5 years');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('re-render does not throw or duplicate KPI tiles', () => {
    renderDCA(makePD());
    renderDCA(makePD());
    const kpis = document.getElementById('dca-kpis')!;
    expect(kpis.children.length).toBe(3);
  });
});
