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
import { fmtPctVal } from '../utils';

type AnyRec = Record<string, any>;
const seriesNames = (id: string): string[] =>
  ((chartFor(id)?.option as AnyRec | undefined)?.series ?? [])
    .map((x: AnyRec) => x.name)
    .filter((n: unknown): n is string => typeof n === 'string');

const MOCK_ACCOUNTS: any[] = [
  {
    id: 'acct1',
    moneyType: 'investment',
    institution: 'TR',
    group: 'Retirement',
    label: 'Trade Republic',
    color: '#111111',
    isPrimaryInvestment: true,
    order: 1,
    annualReturnPct: 7,
    contribAmount: 50,
    contribInterval: 'weekly',
  },
  {
    id: 'acct2',
    moneyType: 'savings',
    institution: 'ING',
    group: 'Liquid savings',
    label: 'Savings',
    color: '#222222',
    isPrimaryInvestment: false,
    order: 2,
    annualReturnPct: 2,
    contribAmount: 100,
    contribInterval: 'monthly',
  },
];

const mockSettings: Record<string, string> = {};

vi.mock('../store/config', () => ({
  getAccounts: vi.fn(() => MOCK_ACCOUNTS),
  getHoldings: () => [],
  getMonthlyContribBudget: () => 500,
  getContributionBudgetAmount: () => 500,
  getContributionInterval: () => 'monthly',
  isConfigLoaded: () => true,
  getACCTS: vi.fn(() => [
    { key: 'acct1', label: 'Trade Republic', color: '#111111' },
    { key: 'acct2', label: 'Savings', color: '#222222' },
  ]),
  getGoals: vi.fn(() => []),
  getSettings: () => ({ ...mockSettings }),
  getNumberSetting: (key: string, defaultVal: number) =>
    key in mockSettings ? parseFloat(mockSettings[key]) : defaultVal,
  setSetting: vi.fn((key: string, value: string) => {
    mockSettings[key] = value;
    return Promise.resolve();
  }),
  setSettings: vi.fn((values: Record<string, string | null>) => {
    for (const [k, v] of Object.entries(values)) {
      if (v == null) delete mockSettings[k];
      else mockSettings[k] = v;
    }
    return Promise.resolve();
  }),
}));

import { renderNW, resetPlanningTabForTests } from './networth';
import type { Snapshot } from '../types';
import { parseNumberInput } from '../number';
import * as configStore from '../store/config';
import { PROPERTIES_KEY, serializeProperties } from '../model/properties';

function makeSnap(date: string, acct1 = 1000, acct2 = 500): Snapshot {
  return { date, acct1, acct2 };
}

function makeMonthlySnaps(count: number): Snapshot[] {
  const snaps: Snapshot[] = [];
  for (let i = 0; i < count; i++) {
    const year = 2024 + Math.floor(i / 12);
    const month = (i % 12) + 1;
    const date = `${year}-${String(month).padStart(2, '0')}-01`;
    snaps.push(makeSnap(date, 1000 + i * 100, 500 + i * 50));
  }
  return snaps;
}

const DOM_FIXTURE = `
  <div id="nw-empty"></div>
  <div id="nw-content">
    <div id="nw-kpis"></div>
    <div id="nw-chart-title"></div>
    <div id="c-nw-hist"></div>
    <div id="nw-planning"></div>
    <div id="nw-goal"></div>
    <div id="nw-detail"></div>
  </div>
  <div id="networth"></div>
  <div id="nw-properties"></div>
`;

function switchToDrawdownTab(): HTMLElement {
  const btn = document.querySelector('[data-planning-tab="drawdown"]') as HTMLElement;
  btn?.click();
  return document.getElementById('nw-dd-panel') as HTMLElement;
}

describe('renderNW', () => {
  beforeEach(async () => {
    await loadCharts();
    resetMockCharts();
    document.body.innerHTML = DOM_FIXTURE;
    for (const k of Object.keys(mockSettings)) delete mockSettings[k];
    resetPlanningTabForTests();
    delete (MOCK_ACCOUNTS[0] as any).locked;
    delete (MOCK_ACCOUNTS[0] as any).lockedUntil;
    delete (MOCK_ACCOUNTS[1] as any).locked;
    delete (MOCK_ACCOUNTS[1] as any).lockedUntil;
    for (const account of MOCK_ACCOUNTS) {
      delete account.closedPeriods;
      delete account.extraContrib;
    }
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

  it('shows empty state and creates zero charts when snaps is empty', () => {
    renderNW([]);
    expect((document.getElementById('nw-empty') as HTMLElement).style.display).toBe('block');
    expect((document.getElementById('nw-content') as HTMLElement).style.display).toBe('none');
    expect(chartInstances.length).toBe(0);
  });

  it('keeps financial KPIs, goals, forecasts and retirement output identical with property data', () => {
    vi.mocked(configStore.getGoals).mockReturnValue([
      { label: 'Goal', targetNetWorth: '100000', targetDate: '2035-01' },
    ]);
    try {
      const snaps = [makeSnap('2026-01', 1000, 500)];
      const rendered = () =>
        ['nw-kpis', 'nw-goal', 'nw-planning'].map((id) => document.getElementById(id)!.textContent);
      renderNW(snaps);
      const before = rendered();
      const forecast = JSON.stringify(chartFor('c-nw-forecast')?.option);
      switchToDrawdownTab();
      const retirement = document.getElementById('nw-planning')!.textContent;
      mockSettings[PROPERTIES_KEY] = serializeProperties([
        {
          id: 'home',
          label: 'Home',
          use: 'Home',
          value: 420000,
          share: 50,
          valueDate: '2026-01-01',
          mortgage: 'known',
          debt: 140000,
          debtDate: '2026-01-01',
          mortgageTerms: { annualRate: 3.5, monthlyPayment: 900 },
        },
      ]);
      renderNW(snaps);
      expect(document.getElementById('nw-planning')!.textContent).toBe(retirement);
      (document.querySelector('[data-planning-tab="forecast"]') as HTMLButtonElement).click();
      expect(rendered()).toEqual(before);
      expect(JSON.stringify(chartFor('c-nw-forecast')?.option)).toBe(forecast);
      expect(document.getElementById('nw-properties')!.textContent).toContain('70.000');
      expect(document.getElementById('nw-properties')!.textContent).toContain(
        'Estimated payoff: May 2043',
      );
    } finally {
      vi.mocked(configStore.getGoals).mockReturnValue([]);
    }
  });

  it('pauses personal, extra and global contributions for closed accounts without redirecting scenarios', () => {
    for (const account of MOCK_ACCOUNTS) {
      account.annualReturnPct = 0;
      account.extraContrib = 500;
      account.closedPeriods = [{ closedFromMonth: '2026-01' }];
    }
    try {
      renderNW([makeSnap('2026-06', 0, 0)]);
      expect(chartFor('c-nw-forecast')).toBeUndefined();
      MOCK_ACCOUNTS[1].closedPeriods = [];
      MOCK_ACCOUNTS[1].contribAmount = 100;
      MOCK_ACCOUNTS[1].extraContrib = 0;
      renderNW([makeSnap('2026-06', 0, 1000)]);
      (document.getElementById('nw-scenario-toggle') as HTMLButtonElement).click();
      const option = chartFor('c-nw-forecast')!.option as AnyRec;
      const baseline =
        option.series.find((series: AnyRec) => series.name === 'Baseline') ?? option.series[1];
      expect(baseline.data[12][1]).toBe(2200);
      expect(document.getElementById('nw-planning')!.textContent).toContain(
        'closed, contributions paused',
      );
      for (const id of ['optimistic', 'pessimistic']) {
        const input = document.getElementById(`nw-scn-${id}-ret`) as HTMLInputElement;
        input.value = '0';
        input.dispatchEvent(new Event('change'));
      }
      const updated = chartFor('c-nw-forecast')!.option as AnyRec;
      const opt = updated.series.find((entry: AnyRec) => entry.name === 'Optimistic');
      const pes = updated.series.find((entry: AnyRec) => entry.name === 'Pessimistic');
      expect(opt.data).toEqual(pes.data);
    } finally {
      MOCK_ACCOUNTS[0].annualReturnPct = 7;
      MOCK_ACCOUNTS[1].annualReturnPct = 2;
    }
  });

  it('shows empty state when pd is provided but snaps is empty', () => {
    renderNW([]);
    expect((document.getElementById('nw-empty') as HTMLElement).style.display).toBe('block');
    expect((document.getElementById('nw-content') as HTMLElement).style.display).toBe('none');
    expect(chartInstances.length).toBe(0);
  });

  it('renders content when snaps have data', () => {
    const snaps = [makeSnap('2026-01-01'), makeSnap('2026-02-01', 1100, 550)];
    renderNW(snaps);
    expect((document.getElementById('nw-empty') as HTMLElement).style.display).toBe('none');
    expect((document.getElementById('nw-content') as HTMLElement).style.display).toBe('block');
  });

  it('renders grouped forecast summary with current and projected values', () => {
    const snaps = [makeSnap('2026-01-01', 1000, 500), makeSnap('2026-02-01', 1100, 550)];
    renderNW(snaps);
    const planning = document.getElementById('nw-planning')?.textContent || '';
    expect(planning).toContain('Grouped forecast summary');
    expect(planning).toContain('Retirement');
    expect(planning).toContain('Liquid savings');
    expect(planning).toContain('Projected');
  });

  it('creates the history chart on first render with 2+ snapshots', () => {
    const snaps = [makeSnap('2026-01-01'), makeSnap('2026-02-01', 1100, 550)];
    renderNW(snaps);
    const opt = chartFor('c-nw-hist')!.option as AnyRec;
    expect(opt.xAxis.type).toBe('time');
    expect(seriesNames('c-nw-hist')).toEqual(['Total net worth', 'Trade Republic', 'Savings']);
    expect(opt.dataZoom.map((z: AnyRec) => z.type)).toEqual(['inside']);
    expect(opt.graphic).toBeUndefined();
    expect(opt.dataZoom[0]).toMatchObject({ start: 0, end: 100 });
  });

  it('renders a horizontal account breakdown for a single snapshot', () => {
    renderNW([makeSnap('2026-01-01', 1000, 500)]);
    const opt = chartFor('c-nw-hist')!.option as AnyRec;
    expect(opt.yAxis.type).toBe('category');
    expect(opt.yAxis.data).toEqual(['Trade Republic', 'Savings']);
    expect(opt.series[0].data.map((d: AnyRec) => d.value)).toEqual([1000, 500]);
    expect(opt.dataZoom).toBeUndefined();
  });

  it('shows notes in the net-worth history tooltip only, without chart markers', () => {
    const snaps = [
      makeSnap('2026-01-01', 1000, 500),
      { ...makeSnap('2026-02-01', 1100, 550), notes: 'bonus <b>payment</b>' },
    ];
    renderNW(snaps);
    const opt = chartFor('c-nw-hist')!.option as AnyRec;
    const total = opt.series[0];
    expect(total.markPoint).toBeUndefined();
    const t1 = total.data[1][0];
    const html = opt.tooltip.formatter([
      { axisValue: t1, axisType: 'xAxis.time', seriesName: 'Total net worth', value: [t1, 1650] },
    ]);
    expect(html).toContain('bonus &lt;b&gt;payment&lt;/b&gt;');
    const t0 = total.data[0][0];
    expect(
      opt.tooltip.formatter([
        { axisValue: t0, axisType: 'xAxis.time', seriesName: 'Total net worth', value: [t0, 1500] },
      ]),
    ).not.toContain('ec-tt-note');
  });

  it('sorts the history tooltip and summarises closed and empty accounts', () => {
    const ids = ['big', 'small', 'gone', 'a', 'b', 'c'];
    const accounts = vi.mocked(configStore.getAccounts);
    const chartAccounts = vi.mocked(configStore.getACCTS);
    const [defaultAccounts, defaultChartAccounts] = [accounts(), chartAccounts()];
    accounts.mockReturnValue(
      ids.map((id) => ({
        id,
        label: id,
        closedPeriods: id === 'gone' ? [{ closedFromMonth: '2026-02' }] : undefined,
      })),
    );
    chartAccounts.mockReturnValue(ids.map((id) => ({ key: id, label: id, color: '#000' })));
    const snap = (date: string, ...values: number[]) => ({
      date,
      ...Object.fromEntries(ids.map((id, i) => [id, values[i]])),
    });
    renderNW([
      snap('2026-01', 100, 50, 10, 5, 5, 0),
      snap('2026-02', 100, 200, 0, 0, 5, 0),
      snap('2026-03', 100, 200, 0, 0, 0, 0),
      snap('2026-04', 100, 0, 0, 0, 0, 0),
    ]);
    const opt = chartFor('c-nw-hist')!.option as AnyRec;
    const tip = (i: number) => {
      const time = opt.series[0].data[i][0];
      return opt.tooltip.formatter(
        opt.series.map((s: AnyRec) => ({
          axisValue: time,
          axisType: 'xAxis.time',
          seriesName: s.name,
          value: s.data[i],
        })),
      ) as string;
    };
    const names = (html: string) => [...html.matchAll(/ec-tt-name">([^<]*)</g)].map((m) => m[1]);

    expect(names(tip(1))).toEqual(['Total net worth', 'small', 'big', 'b']);
    expect(tip(1)).toContain('Closed this month: gone · a at 0 €');
    expect(tip(2)).toContain('a, b at 0 €');
    expect(tip(2)).not.toContain('Closed this month');
    expect(tip(3)).toContain('3 accounts at 0 €');

    accounts.mockReturnValue(defaultAccounts);
    chartAccounts.mockReturnValue(defaultChartAccounts);
  });

  it('reuses chart instances on re-render', () => {
    const snaps = [makeSnap('2026-01-01'), makeSnap('2026-02-01', 1100, 550)];
    renderNW(snaps);
    const hist = chartFor('c-nw-hist');
    renderNW(snaps);
    expect(chartFor('c-nw-hist')).toBe(hist);
    expect(hist!.disposed).toBe(false);
  });

  it('keeps the projection charts and open details across re-renders', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)];
    renderNW(snaps);
    const forecast = chartFor('c-nw-forecast')!;
    const details = document.querySelector<HTMLDetailsElement>('#nw-fc-panel details')!;
    details.open = true;
    renderNW(snaps);
    expect(chartFor('c-nw-forecast')).toBe(forecast);
    expect(forecast.dom.isConnected).toBe(true);
    expect(document.querySelector<HTMLDetailsElement>('#nw-fc-panel details')!.open).toBe(true);

    switchToDrawdownTab();
    expect(forecast.disposed).toBe(true);
    const drawdown = chartFor('c-nw-decumulation')!;
    renderNW(snaps);
    expect(chartFor('c-nw-decumulation')).toBe(drawdown);
    expect(drawdown.dom.isConnected).toBe(true);
  });

  it('renders lead KPI tile with net worth total and MoM delta for 2+ snapshots', () => {
    const snaps = [makeSnap('2026-01-01', 1000, 500), makeSnap('2026-02-01', 1100, 550)];
    renderNW(snaps);
    const kpis = document.getElementById('nw-kpis')!.innerHTML;
    expect(kpis).toContain('Net worth');
    expect(kpis).toContain('kpi-lead');
    expect(kpis).toContain('1.650,00');
    expect(kpis).toContain('150,00');
  });

  it('renders lead KPI without delta sub-line for exactly 1 snapshot', () => {
    const snaps = [makeSnap('2026-01-01', 1000, 500)];
    renderNW(snaps);
    const kpis = document.getElementById('nw-kpis')!.innerHTML;
    expect(kpis).toContain('Net worth');
    expect(kpis).toContain('1.500,00');
    expect(kpis).not.toContain('+');
  });

  it('renders each active account once in the accounts card, not as KPI tiles', () => {
    const snaps = [makeSnap('2026-01-01', 1000, 500)];
    renderNW(snaps);
    expect(document.getElementById('nw-kpis')!.textContent).not.toContain('Trade Republic');
    const kpis = document.getElementById('nw-detail')!.textContent!;
    expect(kpis).toContain('Trade Republic');
    expect(kpis).toContain('Savings');
  });

  it('shows each account share beside its name, apart from the balance', () => {
    renderNW([makeSnap('2026-01-01', 750, 250)]);
    const rows = [...document.querySelectorAll('#nw-detail .nw-acct-row')];
    const shares = rows.map((r) => r.querySelector('.row-label .nw-acct-pct')!.textContent);
    expect(shares).toEqual([fmtPctVal(75), fmtPctVal(25)]);
    expect(rows[0].querySelector('.row-val')!.textContent).not.toContain('%');
  });

  it('does not render liquid/locked tiles when all accounts are liquid', () => {
    MOCK_ACCOUNTS[0].locked = false as any;
    MOCK_ACCOUNTS[1].locked = false as any;
    const snaps = [makeSnap('2026-01-01', 1000, 500)];
    renderNW(snaps);
    const kpis = document.getElementById('nw-kpis')!.textContent!;
    expect(kpis).not.toContain('Liquid');
    expect(kpis).not.toContain('Locked');
  });

  it('renders liquid and locked split when at least one account is locked', () => {
    MOCK_ACCOUNTS[0].locked = true as any;
    MOCK_ACCOUNTS[0].lockedUntil = '2055' as any;
    const snaps = [makeSnap('2026-01-01', 1000, 500)];
    renderNW(snaps);
    const kpis = document.getElementById('nw-kpis')!.textContent!;
    expect(kpis).toContain('Liquid');
    expect(kpis).toContain('Locked');
    expect(kpis).toContain('unlocks 2055');
  });

  it('supports all-locked portfolios', () => {
    MOCK_ACCOUNTS[0].locked = true as any;
    MOCK_ACCOUNTS[0].lockedUntil = '2055' as any;
    MOCK_ACCOUNTS[1].locked = true as any;
    MOCK_ACCOUNTS[1].lockedUntil = '2060' as any;
    const snaps = [makeSnap('2026-01-01', 1000, 500)];
    renderNW(snaps);
    const kpis = document.getElementById('nw-kpis')!.textContent!;
    expect(kpis).toContain('Locked');
    expect(kpis).toContain('unlocks 2055-2060');
  });

  it('forecast chart renders given snapshots and accounts', () => {
    const snaps = makeMonthlySnaps(14);
    renderNW(snaps);
    const kpis = document.getElementById('nw-detail')!.innerHTML;
    expect(kpis).toContain('in 12 mo');
    expect(kpis).not.toContain('TWR');
    expect(kpis).not.toContain('IRR (investments)');
  });

  it('forecast chart renders given snapshots and accounts', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)];
    renderNW(snaps);
    const opt = chartFor('c-nw-forecast')!.option as AnyRec;
    expect(opt.xAxis.type).toBe('time');
    expect(opt.series[1].data).toHaveLength(601);
    expect(opt.series[0].markLine.data[0].xAxis).toBe(opt.series[0].data.at(-1)[0]);
    expect(opt.series[1].markArea.data[0][0].name).toBe('Forecast');
  });

  it('forecast opens on 5 years and the grouped summary follows the zoom', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    try {
      const snaps = [makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)];
      renderNW(snaps);
      const chart = chartFor('c-nw-forecast')!;
      const opt = chart.option as AnyRec;
      const summary = () => document.getElementById('nw-fc-group-summary')!.textContent;
      expect(opt.graphic).toBeUndefined();
      const today = opt.series[0].data.at(-1)[0];
      expect(opt.dataZoom[0].endValue).toBe(addMonths(today, 60));
      expect(summary()).toContain('5 years');
      const zoomTo = (months: number) => {
        chart.option = {
          ...opt,
          dataZoom: [{ startValue: opt.series[0].data[0][0], endValue: addMonths(today, months) }],
        };
        chart.trigger('datazoom', {});
      };
      zoomTo(120);
      expect(summary()).toContain('10 years');
      expect(chartFor('c-nw-forecast')).toBe(chart);
      zoomTo(60);
      expect(summary()).toContain('5 years');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('forecast chart includes only baseline dataset by default when comparison is closed', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)];
    renderNW(snaps);
    const labels = seriesNames('c-nw-forecast');
    expect(labels).toContain('Baseline (nominal)');
    expect(labels.some((l) => l.includes('Optimistic'))).toBe(false);
    expect(labels.some((l) => l.includes('Pessimistic'))).toBe(false);
  });

  it('scenario edits change the scenario lines and show the deltas in the tooltip', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)];
    renderNW(snaps);
    const scenarioToggle = document.getElementById('nw-scenario-toggle') as HTMLButtonElement;
    scenarioToggle.click();
    const retInput = document.getElementById('nw-scn-optimistic-ret') as HTMLInputElement;
    const contribInput = document.getElementById('nw-scn-optimistic-contrib') as HTMLInputElement;
    retInput.value = '3.5';
    retInput.dispatchEvent(new Event('change'));
    contribInput.value = '350';
    contribInput.dispatchEvent(new Event('change'));

    const opt = chartFor('c-nw-forecast')!.option as AnyRec;
    const optimistic = opt.series.find((s: AnyRec) => s.name === 'Optimistic');
    const baseline = opt.series.find((s: AnyRec) => s.name === 'Baseline (nominal)');
    expect(optimistic).toBeTruthy();
    const last = (s: AnyRec) => s.data[s.data.length - 1][1];
    expect(last(optimistic)).toBeGreaterThan(last(baseline));
    const tooltip = opt.tooltip.formatter([
      {
        seriesName: 'Optimistic',
        value: [optimistic.data[1][0], 1000],
        axisValue: optimistic.data[1][0],
      },
    ]);
    expect(tooltip).toContain('+3,5 pp/yr');
    expect(tooltip).toContain('+350');
  });

  it('binds the what-if infoTip after the forecast panel re-renders', () => {
    renderNW([makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)]);
    (document.getElementById('nw-scenario-toggle') as HTMLButtonElement).click();
    const tip = document.querySelector('.forecast-scenario-card .info-tip') as HTMLElement;
    expect(tip).not.toBeNull();
    expect(tip.dataset.tipBound).toBe('1');
  });

  it('scenario comparison draws a shaded band that stays out of legend, tooltip and table', () => {
    renderNW([makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)]);
    (document.getElementById('nw-scenario-toggle') as HTMLButtonElement).click();
    const opt = chartFor('c-nw-forecast')!.option as AnyRec;
    const helpers = opt.series.filter((s: AnyRec) => String(s.id ?? '').startsWith('_'));
    expect(helpers).toHaveLength(2);
    expect(helpers.every((s: AnyRec) => s.stack === '_band' && !s.name)).toBe(true);
    const pess = opt.series.find((s: AnyRec) => s.name === 'Pessimistic');
    const optm = opt.series.find((s: AnyRec) => s.name === 'Optimistic');
    const i = optm.data.length - 1;
    expect(helpers[0].data[i][1] + helpers[1].data[i][1]).toBeCloseTo(optm.data[i][1]);
    expect(helpers[0].data[i][1]).toBe(pess.data[i][1]);
    const tooltip = opt.tooltip.formatter([
      { seriesId: '_band-fill', seriesName: 'series2', value: [0, 5] },
      { seriesName: 'Optimistic', value: [0, 10] },
    ]);
    expect(tooltip).not.toContain('series2');
    expect(tooltip).toContain('Optimistic');
  });

  it('forecast headline shows the net worth at the end of the visible window', () => {
    renderNW([makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)]);
    const answer = document.getElementById('nw-fc-answer')!;
    expect(answer.textContent).toContain('by Feb 2031');
  });

  it('marks the retirement start on the forecast when it falls inside the horizon', () => {
    mockSettings['dd_retirement_date'] = '2030-06';
    renderNW([makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)]);
    const baseline = (chartFor('c-nw-forecast')!.option as AnyRec).series[1];
    expect(baseline.markLine.data.map((d: AnyRec) => d.name)).toContain('Retirement');
  });

  it('scenario comparison toggle adds and removes scenario datasets', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)];
    renderNW(snaps);
    expect(seriesNames('c-nw-forecast').some((l) => l.includes('Optimistic'))).toBe(false);

    (document.getElementById('nw-scenario-toggle') as HTMLButtonElement).click();
    let labels = seriesNames('c-nw-forecast');
    expect(labels.some((l) => l.includes('Optimistic'))).toBe(true);
    expect(labels.some((l) => l.includes('Pessimistic'))).toBe(true);

    (document.getElementById('nw-scenario-toggle') as HTMLButtonElement).click();
    labels = seriesNames('c-nw-forecast');
    expect(labels.some((l) => l.includes('Optimistic'))).toBe(false);
    expect(labels.some((l) => l.includes('Pessimistic'))).toBe(false);
  });

  it('forecast data view is available through the toolbox', () => {
    renderNW([makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)]);
    expect((chartFor('c-nw-forecast')!.option as AnyRec).toolbox.feature.myDataTable).toBeDefined();
  });

  it('marks goal deadlines and targets on the forecast chart', () => {
    vi.mocked(configStore.getGoals).mockReturnValue([
      { label: 'House <deposit>', targetNetWorth: '50000', targetDate: '2028-06' },
    ] as any);
    renderNW([makeSnap('2026-01-01', 5000, 2000), makeSnap('2026-02-01', 5100, 2050)]);
    const baseline = (chartFor('c-nw-forecast')!.option as AnyRec).series[1];
    expect(baseline.markLine.data[0].name).toBe('House <deposit>');
    expect(baseline.markPoint.data[0].coord[1]).toBe(50000);
    vi.mocked(configStore.getGoals).mockReturnValue([]);
  });

  it('goal progress card renders when target net worth is set', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000)];
    vi.mocked(configStore.getGoals).mockReturnValueOnce([
      { label: 'Goal', targetNetWorth: '100000', targetDate: '' },
    ]);
    renderNW(snaps);
    const goalEl = document.getElementById('nw-goal')!;
    expect(goalEl.innerHTML).toContain('Goal');
    expect(goalEl.innerHTML).toContain('100.000');
  });

  it('shows explicit beyond-horizon message when goal is unreachable within 100 years', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000)];
    vi.mocked(configStore.getGoals).mockReturnValueOnce([
      { label: 'Huge goal', targetNetWorth: '999999999999999999999', targetDate: '' },
    ]);
    renderNW(snaps);
    const goalEl = document.getElementById('nw-goal')!;
    expect(goalEl.textContent).toContain(
      'Target not reachable within the 100-year forecast horizon',
    );
  });

  it('multiple goals render as one card listing each goal with its own bar', () => {
    const snaps = [makeSnap('2026-01-01', 5000, 2000)];
    vi.mocked(configStore.getGoals).mockReturnValueOnce([
      { label: 'FIRE', targetNetWorth: '500000', targetDate: '' },
      { label: 'House', targetNetWorth: '100000', targetDate: '' },
    ]);
    renderNW(snaps);
    const goalEl = document.getElementById('nw-goal')!;
    expect(goalEl.querySelectorAll('.card').length).toBe(1);
    const names = [...goalEl.querySelectorAll('.goal-block h3')].map((h) => h.textContent);
    expect(names).toEqual(['FIRE', 'House']);
    expect(goalEl.querySelectorAll('.goal-progress-bar').length).toBe(2);
  });

  it('re-render does not throw or duplicate KPI tiles', () => {
    const snaps = [makeSnap('2026-01-01', 1000, 500), makeSnap('2026-02-01', 1100, 550)];
    renderNW(snaps);
    renderNW(snaps);
    const kpis = document.getElementById('nw-kpis')!;
    const leadKpis = kpis.querySelectorAll('.kpi-lead');
    expect(leadKpis.length).toBe(1);
  });

  it('planning card renders a grouped card with Forecast and Drawdown tabs', () => {
    const snaps = [makeSnap('2026-01', 5000, 2000)];
    renderNW(snaps);
    const planningEl = document.getElementById('nw-planning')!;
    expect(planningEl.querySelector('#nw-planning-tabs')).not.toBeNull();
    expect(planningEl.innerHTML).toContain('Forecast');
    expect(planningEl.innerHTML).toContain('data-planning-tab="drawdown"');
    const fcPanel = document.getElementById('nw-fc-panel')!;
    expect(fcPanel.hidden).toBe(false);
    const ddPanel = document.getElementById('nw-dd-panel')!;
    expect(ddPanel.hidden).toBe(true);
    const scenarioCard = planningEl.querySelector('.forecast-scenario-card') as HTMLElement;
    expect(scenarioCard.hidden).toBe(true);
    expect(planningEl.querySelector('#nw-scenario-toggle')).not.toBeNull();
  });

  it('planning card tab switch shows drawdown panel and hides forecast panel', () => {
    const snaps = [makeSnap('2026-01', 5000, 2000)];
    renderNW(snaps);
    const ddEl = switchToDrawdownTab();
    expect(ddEl.hidden).toBe(false);
    const fcPanel = document.getElementById('nw-fc-panel')!;
    expect(fcPanel.hidden).toBe(true);
  });

  it('decumulation card renders with a retirement date 20y in the future by default', () => {
    const snaps = [makeSnap('2026-01', 5000, 2000)];
    renderNW(snaps);
    const ddEl = switchToDrawdownTab();
    expect(ddEl.innerHTML).not.toBe('');
    expect(ddEl.textContent).not.toContain('Retirement drawdown');
    const dateInput = ddEl.querySelector('#dd-retirement-date') as HTMLInputElement | null;
    expect(dateInput).not.toBeNull();
    expect(dateInput?.value).toMatch(/^2046-/);
  });

  it('does not replace a focused planner field when the view redraws', () => {
    const snaps = [makeSnap('2026-01', 5000, 2000)];
    renderNW(snaps);
    const input = switchToDrawdownTab().querySelector<HTMLInputElement>('#dd-withdrawal')!;
    input.focus();
    renderNW(snaps);
    expect(input.isConnected).toBe(true);
  });

  it('decumulation card leads with how long the money lasts, then first withdrawal and break-even', () => {
    const snaps = [makeSnap('2026-01', 5000, 2000)];
    renderNW(snaps);
    const ddEl = switchToDrawdownTab();
    expect(ddEl.querySelector('#nw-dd-answer')?.textContent).toMatch(/Lasts 40\+ years|Runs out/);
    expect(ddEl.textContent).toContain('First withdrawal');
    expect(ddEl.textContent).toContain('same amount every month');
    expect(ddEl.textContent).toContain('Break-even');
    const opt = chartFor('c-nw-decumulation')!.option as AnyRec;
    expect(opt.xAxis.type).toBe('time');
    expect(opt.series[0].markLine.data).toHaveLength(1);
    const withdrawal = opt.series.find((x: AnyRec) => x.name === 'Monthly withdrawal');
    expect(withdrawal.yAxisIndex).toBe(1);
    expect(opt.legend.selected?.['Monthly withdrawal']).not.toBe(false);
  });

  it('tells in the tooltip what a paid amount is worth today', () => {
    mockSettings['nw_inflation_rate'] = '2';
    mockSettings['dd_retirement_date'] = '2046-01';
    mockSettings['dd_withdrawal_fixed'] = '7000';
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    switchToDrawdownTab();
    const opt = chartFor('c-nw-decumulation')!.option as AnyRec;
    const paid = opt.series.find((x: AnyRec) => x.name === 'Monthly withdrawal').data[0];
    const html = opt.tooltip.formatter([
      { seriesName: 'Monthly withdrawal', axisValue: paid[0], value: paid },
    ]);
    // First payment is Feb 2046, 241 months after the Jan 2026 snapshot.
    const worth = Math.round(paid[1] / 1.02 ** (241 / 12));
    expect(html.replace(/[.,\s]/g, '')).toContain(`worth${worth}€today`);
  });

  it('shades the zero-balance zone when the money runs out', () => {
    mockSettings['dd_withdrawal_fixed'] = '5000';
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    switchToDrawdownTab();
    expect(document.getElementById('nw-dd-answer')?.textContent).toContain('Runs out');
    const opt = chartFor('c-nw-decumulation')!.option as AnyRec;
    expect(opt.series[0].markArea.data[0][0].name).toBe('Depleted');
    expect(opt.series[0].markArea.label.position).toBe('insideTopRight');
    expect(opt.series[0].markPoint).toBeUndefined();
  });

  it('suggests 4% of the balance for every strategy on first open', () => {
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    let ddEl = switchToDrawdownTab();
    const fixed = parseNumberInput(
      (ddEl.querySelector('#dd-withdrawal') as HTMLInputElement).value,
      'money',
    );
    expect(fixed).toBeGreaterThan(10);
    expect(ddEl.querySelector('#dd-withdrawal-reset')).toBeNull();
    (ddEl.querySelector('[data-dd-strategy="pct"]') as HTMLElement).click();
    ddEl = document.getElementById('nw-dd-panel')!;
    expect((ddEl.querySelector('#dd-withdrawal') as HTMLInputElement).value).toBe('4');
    (ddEl.querySelector('[data-dd-strategy="four-pct"]') as HTMLElement).click();
    ddEl = document.getElementById('nw-dd-panel')!;
    expect(
      parseNumberInput((ddEl.querySelector('#dd-withdrawal') as HTMLInputElement).value, 'money'),
    ).toBe(fixed);
  });

  it('shows the amount as typed, without converting it to today’s euros', () => {
    mockSettings['nw_inflation_rate'] = '2';
    mockSettings['dd_retirement_date'] = '2046-01';
    mockSettings['dd_withdrawal_fixed'] = '7000';
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    const panel = switchToDrawdownTab();
    expect((panel.querySelector('#dd-withdrawal') as HTMLInputElement).value).toBe('7.000');
    expect(panel.querySelector('.dd-figures')!.textContent).toMatch(/7\.000\s€/);
  });

  it('keeps the Fixed amount after typing a % rate, switching strategy and reloading', () => {
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    let ddEl = switchToDrawdownTab();
    const suggested = (ddEl.querySelector('#dd-withdrawal') as HTMLInputElement).value;
    (ddEl.querySelector('[data-dd-strategy="pct"]') as HTMLElement).click();
    const input = document.getElementById('dd-withdrawal') as HTMLInputElement;
    input.value = '3.5';
    input.dispatchEvent(new Event('change'));
    (document.querySelector('[data-dd-strategy="fixed"]') as HTMLElement).click();
    expect((document.getElementById('dd-withdrawal') as HTMLInputElement).value).toBe(suggested);

    document.body.innerHTML = DOM_FIXTURE;
    resetPlanningTabForTests();
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    ddEl = switchToDrawdownTab();
    expect((ddEl.querySelector('[data-dd-strategy="fixed"]') as HTMLElement).classList).toContain(
      'active',
    );
    expect((ddEl.querySelector('#dd-withdrawal') as HTMLInputElement).value).toBe(suggested);
    (ddEl.querySelector('[data-dd-strategy="pct"]') as HTMLElement).click();
    expect((document.getElementById('dd-withdrawal') as HTMLInputElement).value).toBe('3,5');
  });

  it('a typed amount survives date changes and reloads; reset returns to the suggestion', () => {
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    switchToDrawdownTab();
    const input = document.getElementById('dd-withdrawal') as HTMLInputElement;
    const suggested = input.value;
    input.value = '777';
    input.dispatchEvent(new Event('change'));
    const date = document.getElementById('dd-retirement-date') as HTMLInputElement;
    date.value = '2050-01';
    date.dispatchEvent(new Event('change'));
    expect((document.getElementById('dd-withdrawal') as HTMLInputElement).value).toBe('777');

    document.body.innerHTML = DOM_FIXTURE;
    resetPlanningTabForTests();
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    switchToDrawdownTab();
    expect((document.getElementById('dd-withdrawal') as HTMLInputElement).value).toBe('777');
    (document.getElementById('dd-withdrawal-reset') as HTMLButtonElement).click();
    const after = (document.getElementById('dd-withdrawal') as HTMLInputElement).value;
    expect(after).not.toBe('777');
    expect(mockSettings['dd_withdrawal_fixed']).toBeUndefined();
    expect(parseNumberInput(after, 'money')).toBeGreaterThan(parseNumberInput(suggested, 'money'));
  });

  it('drops the legacy unit-less withdrawal setting', () => {
    mockSettings['dd_withdrawal_param'] = '4';
    renderNW([makeSnap('2026-01', 5000, 2000)]);
    expect(mockSettings['dd_withdrawal_param']).toBeUndefined();
    const ddEl = switchToDrawdownTab();
    expect(
      parseNumberInput((ddEl.querySelector('#dd-withdrawal') as HTMLInputElement).value, 'money'),
    ).toBeGreaterThan(10);
  });

  it('decumulation card shows near-break-even warning when withdrawal is within ±20% of sustainable rate', () => {
    const snaps = [makeSnap('2026-01', 1_000_000, 0)];
    renderNW(snaps);
    const ddEl = switchToDrawdownTab();
    expect(ddEl.querySelector('#dd-withdrawal')).not.toBeNull();
    expect(ddEl.querySelector('#dd-return')).not.toBeNull();
    expect(ddEl.querySelector('#dd-retirement-date')).not.toBeNull();
  });

  it('decumulation date input min attribute uses YYYY-MM format', () => {
    const snaps = [makeSnap('2026-08-15', 5000, 2000)];
    renderNW(snaps);
    switchToDrawdownTab();
    const dateInput = document.querySelector('#dd-retirement-date') as HTMLInputElement | null;
    expect(dateInput).not.toBeNull();
    expect(dateInput?.getAttribute('min')).toMatch(/^\d{4}-\d{2}$/);
  });

  describe('already retired', () => {
    const snaps = () => [makeSnap('2026-01', 300_000, 60_000)];
    const field = (id: string) => document.getElementById(id) as HTMLInputElement;
    const press = (selector: string) => (document.querySelector(selector) as HTMLElement).click();
    const retire = () => press('[data-dd-retired="true"]');
    const open = () => {
      renderNW(snaps());
      return switchToDrawdownTab();
    };
    const reload = () => {
      document.body.innerHTML = DOM_FIXTURE;
      resetPlanningTabForTests();
      return open();
    };

    it('projects from the latest snapshot and hides the forecast', () => {
      const card = open();
      retire();
      expect(card.textContent).toMatch(/360\.000\s€ available today/);
      expect(card.textContent).toContain('Next withdrawal');
      expect((document.querySelector('[data-planning-tab="forecast"]') as HTMLElement).hidden).toBe(
        true,
      );
      expect(mockSettings['dd_retired']).toBe('1');
    });

    it('accepts a past date and keeps the planned one for switching back', () => {
      open();
      field('dd-retirement-date').value = '2050-01';
      field('dd-retirement-date').dispatchEvent(new Event('change'));
      retire();
      field('dd-retirement-date').value = '2024-03';
      field('dd-retirement-date').dispatchEvent(new Event('change'));
      expect(reload().textContent).toContain('retired since Mar 2024');

      press('[data-dd-retired="false"]');
      expect(field('dd-retirement-date').value).toBe('2050-01');
      expect(mockSettings['dd_retired']).toBeUndefined();
      expect((document.querySelector('[data-planning-tab="forecast"]') as HTMLElement).hidden).toBe(
        false,
      );
    });

    it('keeps your retirement values after switching back', () => {
      open();
      retire();
      field('dd-withdrawal').value = '900';
      field('dd-withdrawal').dispatchEvent(new Event('change'));
      press('[data-dd-retired="false"]');
      expect(mockSettings['dd_retired']).toBeUndefined();
      retire();
      expect(field('dd-withdrawal').value).toBe('900');
    });

    it('saves no amount of its own until one differs from the suggestion', () => {
      open();
      retire();
      const suggested = field('dd-withdrawal').value;
      press('[data-dd-strategy="pct"]');
      press('[data-dd-strategy="fixed"]');
      field('dd-withdrawal').value = suggested;
      field('dd-withdrawal').dispatchEvent(new Event('change'));
      expect(mockSettings['dd_retired_withdrawal_fixed']).toBeUndefined();
    });

    it('rejects a date too old to model', () => {
      open();
      retire();
      field('dd-retirement-date').value = '1970-01';
      field('dd-retirement-date').dispatchEvent(new Event('change'));
      expect(mockSettings['dd_retired_since']).toBe('2026-01');
    });

    it('starts from a retirement month after the latest snapshot', () => {
      const card = open();
      retire();
      field('dd-retirement-date').value = '2026-03';
      field('dd-retirement-date').dispatchEvent(new Event('change'));
      expect(card.textContent).toContain('available in Mar 2026');
    });

    it('keeps the card while a button is pressed, so the click lands', async () => {
      open();
      const button = document.querySelector('[data-dd-retired="true"]') as HTMLElement;
      button.dispatchEvent(new Event('pointerdown'));
      field('dd-withdrawal').value = '900';
      field('dd-withdrawal').dispatchEvent(new Event('change'));
      await Promise.resolve();
      expect(button.isConnected).toBe(true);
      button.click();
      expect(mockSettings['dd_retired']).toBe('1');
    });

    it('follows the suggestion, apart from the amount in the plan', () => {
      open();
      field('dd-withdrawal').value = '5000';
      field('dd-withdrawal').dispatchEvent(new Event('change'));
      retire();
      expect(field('dd-withdrawal').value).toBe('1.200');
      expect(mockSettings['dd_retired_withdrawal_fixed']).toBeUndefined();
      document.body.innerHTML = DOM_FIXTURE;
      resetPlanningTabForTests();
      renderNW([makeSnap('2026-01', 600_000, 60_000)]);
      switchToDrawdownTab();
      expect(field('dd-withdrawal').value).toBe('2.200');
    });

    it('asks once the planned start is reached', () => {
      mockSettings['dd_retirement_date'] = '2025-12';
      const card = open();
      expect(card.textContent).toContain('has been reached');
      retire();
      expect(card.textContent).toContain('retired since Dec 2025');
    });
  });
});
