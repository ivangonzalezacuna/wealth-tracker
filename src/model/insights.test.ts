import type { InvestmentReturnPoint } from './insights';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  findYoYSnapshot,
  normalizeExternalCashFlows,
  buildInvestmentPerformanceData,
  toMonthlySteps,
  lacksExternalFlows,
  mixedBasisNote,
  irrCashFlows,
  xirr,
  annualizedVolatility,
  annualizedVolatilityFromMonthlyReturns,
  maxDrawdown,
  drawdownFromMonthlyReturns,
  dividendMetrics,
  monthsBetween,
  annualizedReturnFromMonthlyReturns,
  annualReturnsFromMonthlyReturns,
  rollingAnnualizedReturnFromMonthlyReturns,
  ytdBaseline,
  unexplainedJumpNote,
} from './insights';
import type { Snapshot, Account, Transaction } from '../types';
import * as utils from '../utils';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('findYoYSnapshot', () => {
  it('returns null when fewer than 2 snapshots', () => {
    expect(findYoYSnapshot([])).toBeNull();
    expect(findYoYSnapshot([{ date: '2026-06' }])).toBeNull();
  });

  it('returns null when history span < 12 months', () => {
    const snaps: Snapshot[] = [{ date: '2026-01' }, { date: '2026-06' }];
    expect(findYoYSnapshot(snaps)).toBeNull();
  });

  it('picks the snapshot nearest 12 months prior', () => {
    const snaps: Snapshot[] = [
      { date: '2025-01', savings: 5000 },
      { date: '2025-06', savings: 6000 },
      { date: '2025-07', savings: 6500 },
      { date: '2026-06', savings: 10000 },
    ];
    const result = findYoYSnapshot(snaps);
    expect(result).not.toBeNull();
    expect(result!.snap.date).toBe('2025-06');
  });

  it('picks the closest when no exact match exists', () => {
    const snaps: Snapshot[] = [
      { date: '2025-01', savings: 5000 },
      { date: '2025-04', savings: 5500 },
      { date: '2025-08', savings: 6500 },
      { date: '2026-06', savings: 10000 },
    ];
    const result = findYoYSnapshot(snaps);
    expect(result).not.toBeNull();
    expect(['2025-04', '2025-08']).toContain(result!.snap.date);
  });

  it('works at year boundary (January latest)', () => {
    const snaps: Snapshot[] = [
      { date: '2024-12', savings: 8000 },
      { date: '2025-01', savings: 8200 },
      { date: '2025-06', savings: 9000 },
      { date: '2026-01', savings: 11000 },
    ];
    const result = findYoYSnapshot(snaps);
    expect(result).not.toBeNull();
    expect(result!.snap.date).toBe('2025-01');
  });
});

describe('dividendMetrics', () => {
  it('anchors trailing income windows to the latest imported transaction month', () => {
    const metrics = dividendMetrics(
      [
        { type: 'DIVIDEND', date: '2024-05-15', amount: 10 },
        { type: 'DIVIDEND', date: '2025-04-15', amount: 20 },
        { type: 'DIVIDEND', date: '2025-12-15', amount: 30 },
        { type: 'BUY', date: '2026-03-01', amount: 1000 },
      ],
      1000,
      800,
    );

    expect(metrics.asOfMonth).toBe('2026-03');
    expect(metrics.trailing12m).toBe(50);
    expect(metrics.yoyGrowth).toBeCloseTo(4);
  });

  it('uses current investment value for yield inputs without requiring wall-clock dates', () => {
    const metrics = dividendMetrics(
      [
        { type: 'DIVIDEND', date: '2025-04-15', amount: 12 },
        { type: 'DIVIDEND', date: '2026-03-15', amount: 108 },
      ],
      1000,
      1200,
    );

    expect(metrics.trailing12m).toBe(120);
    expect(metrics.yieldPct).toBeCloseTo(0.12);
    expect(metrics.yieldOnCost).toBeCloseTo(0.1);
  });
});

describe('investment performance', () => {
  describe('investment performance foundation', () => {
    it('normalizes deposit and withdrawal signs into canonical external flows', () => {
      const txs: Transaction[] = [
        {
          id: 'dep',
          date: '2024-02-29',
          source: 'broker',
          type: 'DEPOSIT',
          name: 'Deposit',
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
          id: 'wd',
          date: '2024-03-31',
          source: 'broker',
          type: 'WITHDRAWAL',
          name: 'Withdrawal',
          isin: '',
          shares: 0,
          price: 0,
          amount: 50,
          fee: 0,
          tax: 0,
          currency: 'EUR',
          fxRate: 1,
        },
      ];

      const result = normalizeExternalCashFlows(txs);

      expect(result.monthlyExternalFlows).toEqual({
        '2024-02': 100,
        '2024-03': -50,
      });
      expect(result.externalCashFlows).toEqual([
        {
          date: '2024-02-29',
          month: '2024-02',
          amount: -100,
          portfolioFlow: 100,
          type: 'DEPOSIT',
        },
        {
          date: '2024-03-31',
          month: '2024-03',
          amount: 50,
          portfolioFlow: -50,
          type: 'WITHDRAWAL',
        },
      ]);
    });

    it('ignores internal transfer rows (including instant transfers) in external cash-flow normalization', () => {
      const txs: Transaction[] = [
        {
          id: 'dep',
          date: '2024-02-29',
          source: 'broker',
          type: 'DEPOSIT',
          name: 'Deposit',
          isin: '',
          shares: 0,
          price: 0,
          amount: 100,
          fee: 0,
          tax: 0,
          currency: 'EUR',
          fxRate: 1,
        },
        {
          id: 'tr-instant',
          date: '2024-02-10',
          source: 'broker',
          type: 'TRANSFER',
          name: 'TRANSFER_INSTANT_INBOUND',
          isin: '',
          shares: 0,
          price: 0,
          amount: 5000,
          fee: 0,
          tax: 0,
          currency: 'EUR',
          fxRate: 1,
        },
      ];

      const result = normalizeExternalCashFlows(txs);

      expect(result.monthlyExternalFlows).toEqual({ '2024-02': 100 });
      expect(result.externalCashFlows).toHaveLength(1);
      expect(result.externalCashFlows[0].type).toBe('DEPOSIT');
    });

    it('builds monthly investment returns from snapshots and external flows', () => {
      const accounts: Account[] = [{ id: 'broker', label: 'Broker', moneyType: 'investment' }];
      const snaps: Snapshot[] = [
        { date: '2024-01', broker: 1000 },
        { date: '2024-02', broker: 1200 },
        { date: '2024-03', broker: 1270 },
      ];
      const txs: Transaction[] = [
        {
          id: 'dep',
          date: '2024-02-29',
          source: 'broker',
          type: 'DEPOSIT',
          name: 'Deposit',
          isin: '',
          shares: 0,
          price: 0,
          amount: 100,
          fee: 0,
          tax: 0,
          currency: 'EUR',
          fxRate: 1,
        },
        {
          id: 'wd',
          date: '2024-03-31',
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

      const result = buildInvestmentPerformanceData(snaps, txs, accounts);

      expect(result.latestInvestmentValue).toBe(1270);
      expect(result.monthlyReturns).toHaveLength(2);
      expect(result.monthlyReturns[0]).toMatchObject({
        date: '2024-02',
        startValue: 1000,
        endValue: 1200,
        externalFlow: 100,
      });
      expect(result.monthlyReturns[0].return).toBeCloseTo(0.1, 6);
      expect(result.monthlyReturns[1].return).toBeCloseTo(0.1, 6);
    });

    it('bridges missing months and values, counting the deposits in between', () => {
      const accounts: Account[] = [{ id: 'broker', label: 'Broker', moneyType: 'investment' }];
      const snaps: Snapshot[] = [
        { date: '2024-01', broker: 1000 },
        { date: '2024-02', cash: 100 },
        { date: '2024-03', broker: 1310 },
      ];
      const txs = [{ date: '2024-02-29', type: 'DEPOSIT', amount: 100 }] as Transaction[];

      const { monthlyReturns } = buildInvestmentPerformanceData(snaps, txs, accounts);

      expect(monthlyReturns).toHaveLength(1);
      expect(monthlyReturns[0]).toMatchObject({ date: '2024-03', months: 2, externalFlow: 100 });
      expect(monthlyReturns[0].return).toBeCloseTo(210 / (1000 + (100 * 31) / 60), 6);

      const steps = toMonthlySteps(monthlyReturns);
      expect(steps.map((p) => [p.date, p.filled ?? false])).toEqual([
        ['2024-02', true],
        ['2024-03', false],
      ]);
      expect(steps[0].return).toBeCloseTo(Math.sqrt(1 + monthlyReturns[0].return) - 1, 6);
    });
  });

  describe('xirr', () => {
    it('handles simple one-year buy and terminal value', () => {
      const result = xirr([
        { date: '2025-01-01', amount: -1000 },
        { date: '2026-01-01', amount: 1100 },
      ]);
      expect(result).toBeCloseTo(0.1, 3);
    });

    it('returns null for insufficient data', () => {
      expect(xirr([{ date: '2025-01-01', amount: -1000 }])).toBeNull();
    });

    it('returns null when all flows have same sign', () => {
      expect(
        xirr([
          { date: '2025-01-01', amount: -1000 },
          { date: '2026-01-01', amount: -1100 },
        ]),
      ).toBeNull();
    });

    it('supports multi-cashflow scenario', () => {
      const result = xirr([
        { date: '2024-01-01', amount: -1000 },
        { date: '2024-07-01', amount: -1000 },
        { date: '2025-12-31', amount: 2400 },
      ]);
      expect(result).not.toBeNull();
    });

    it('finds a valid root when endpoint signs match and only interior bracketing succeeds', () => {
      const result = xirr([
        { date: '2021-06-26', amount: -1538.8816069638292 },
        { date: '2023-04-28', amount: -3467.266613584732 },
        { date: '2023-06-20', amount: -3814.477869854906 },
        { date: '2025-01-08', amount: 2508.1881211889868 },
        { date: '2025-07-04', amount: -613.6047990907709 },
      ]);
      expect(result).not.toBeNull();
      expect(result).toBeCloseTo(-0.9417, 3);
    });
  });
});

describe('annualizedVolatility', () => {
  it('returns annualized: null with fewer than 3 snapshots', () => {
    expect(annualizedVolatility([]).annualized).toBeNull();
    expect(annualizedVolatility([{ date: '2026-01' }]).annualized).toBeNull();
    expect(annualizedVolatility([{ date: '2026-01' }, { date: '2026-02' }]).annualized).toBeNull();
  });

  describe('investment return risk helpers', () => {
    const monthlyReturns = [
      { date: '2024-01', startValue: 1000, return: 0.1 },
      { date: '2024-02', startValue: 1100, return: -0.05 },
      { date: '2024-03', startValue: 1045, return: 0.02 },
    ];

    it('computes volatility from monthly investment returns', () => {
      const result = annualizedVolatilityFromMonthlyReturns(monthlyReturns);
      expect(result.annualized).not.toBeNull();
      expect(result.monthlyReturns).toEqual(monthlyReturns);
    });

    it('derives drawdown series from linked monthly returns', () => {
      const result = drawdownFromMonthlyReturns(monthlyReturns);
      expect(result.max).toBeLessThan(0);
      expect(result.series).toHaveLength(3);
      expect(result.series[1].drawdown).toBeLessThan(0);
    });

    it('builds annualized and annual return summaries from investment return series', () => {
      expect(annualizedReturnFromMonthlyReturns(monthlyReturns)).not.toBeNull();
      expect(annualReturnsFromMonthlyReturns(monthlyReturns)).toEqual([
        {
          year: 2024,
          return: (1 + 0.1) * (1 - 0.05) * (1 + 0.02) - 1,
          isPartial: true,
          monthsCount: 3,
        },
      ]);
      expect(rollingAnnualizedReturnFromMonthlyReturns(monthlyReturns, 3)).toHaveLength(1);
    });
  });

  it('returns annualized: null when a starting snapshot total is non-positive', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1050);
    const snaps: Snapshot[] = [{ date: '2026-01' }, { date: '2026-02' }, { date: '2026-03' }];
    expect(annualizedVolatility(snaps).annualized).toBeNull();
  });

  it('returns 0 for a flat series (no variance)', () => {
    vi.spyOn(utils, 'snapTotal').mockReturnValue(1000);
    const snaps: Snapshot[] = [{ date: '2026-01' }, { date: '2026-02' }, { date: '2026-03' }];
    expect(annualizedVolatility(snaps).annualized).toBeCloseTo(0, 10);
  });

  it('computes correct annualized volatility for known returns', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(10000)
      .mockReturnValueOnce(10500)
      .mockReturnValueOnce(10500)
      .mockReturnValueOnce(10185)
      .mockReturnValueOnce(10185)
      .mockReturnValueOnce(10388.7);
    const snaps: Snapshot[] = [
      { date: '2026-01' },
      { date: '2026-02' },
      { date: '2026-03' },
      { date: '2026-04' },
    ];
    const result = annualizedVolatility(snaps);
    expect(result.annualized).not.toBeNull();
    const returns = [0.05, -0.03, 0.02];
    const m = returns.reduce((s, r) => s + r, 0) / 3;
    const sv = returns.reduce((s, r) => s + (r - m) ** 2, 0) / 2;
    const expected = Math.sqrt(sv) * Math.sqrt(12);
    expect(result.annualized).toBeCloseTo(expected, 5);
    expect(result.monthlyReturns.length).toBe(3);
  });
});

describe('maxDrawdown', () => {
  it('returns max: null for fewer than 2 snapshots', () => {
    expect(maxDrawdown([]).max).toBeNull();
    expect(maxDrawdown([{ date: '2026-01' }]).max).toBeNull();
  });

  it('returns max: 0 for a monotonically increasing series', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1100)
      .mockReturnValueOnce(1200);
    const snaps: Snapshot[] = [{ date: '2026-01' }, { date: '2026-02' }, { date: '2026-03' }];
    expect(maxDrawdown(snaps).max).toBe(0);
  });

  it('computes the correct drawdown for a simple peak-trough sequence', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1200)
      .mockReturnValueOnce(900)
      .mockReturnValueOnce(1100);
    const snaps: Snapshot[] = [
      { date: '2026-01' },
      { date: '2026-02' },
      { date: '2026-03' },
      { date: '2026-04' },
    ];
    expect(maxDrawdown(snaps).max).toBeCloseTo(-0.25, 8);
  });

  it('picks the worst drawdown when there are multiple troughs', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1200)
      .mockReturnValueOnce(900)
      .mockReturnValueOnce(1400)
      .mockReturnValueOnce(1050);
    const snaps: Snapshot[] = [
      { date: '2026-01' },
      { date: '2026-02' },
      { date: '2026-03' },
      { date: '2026-04' },
      { date: '2026-05' },
    ];
    expect(maxDrawdown(snaps).max).toBeCloseTo(-0.25, 8);
  });

  it('handles a flat series with 0 drawdown', () => {
    vi.spyOn(utils, 'snapTotal').mockReturnValueOnce(5000).mockReturnValueOnce(5000);
    const snaps: Snapshot[] = [{ date: '2026-01' }, { date: '2026-02' }];
    expect(maxDrawdown(snaps).max).toBe(0);
  });
});

describe('dividendMetrics income growth per year', () => {
  const div = (date: string, amount: number) => ({ type: 'DIVIDEND', date, amount });

  it('compares full calendar years only', () => {
    const m = dividendMetrics(
      [div('2022-07-01', 5), div('2023-06-01', 100), div('2024-06-01', 121), div('2025-02-01', 1)],
      0,
      0,
    );
    expect(m.dividendCagrYears).toEqual({ from: 2023, to: 2024 });
    expect(m.dividendCagr).toBeCloseTo(0.21, 8);
  });

  it('is absent with fewer than two full years', () => {
    const m = dividendMetrics([div('2024-06-01', 100), div('2025-12-01', 200)], 0, 0);
    expect(m.dividendCagr).toBeNull();
    expect(m.dividendCagrYears).toBeNull();
  });
});

describe('monthsBetween', () => {
  it('returns 1 for consecutive months', () => {
    expect(monthsBetween('2026-01', '2026-02')).toBe(1);
    expect(monthsBetween('2025-12', '2026-01')).toBe(1);
  });

  it('returns 0 for the same month', () => {
    expect(monthsBetween('2026-03', '2026-03')).toBe(0);
  });

  it('returns correct distance across years', () => {
    expect(monthsBetween('2024-01', '2026-01')).toBe(24);
    expect(monthsBetween('2025-06', '2026-01')).toBe(7);
  });

  it('is symmetric', () => {
    expect(monthsBetween('2026-01', '2026-04')).toBe(monthsBetween('2026-04', '2026-01'));
  });

  it('returns 0 for unparseable dates', () => {
    expect(monthsBetween('', '2026-01')).toBe(0);
    expect(monthsBetween('2026-01', 'bad')).toBe(0);
  });
});

describe('annualizedVolatility, skipped month handling', () => {
  it('excludes multi-month gaps from the monthly return series', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(10000)
      .mockReturnValueOnce(10500)
      .mockReturnValueOnce(10500)
      .mockReturnValueOnce(10000)
      .mockReturnValueOnce(10100)
      .mockReturnValueOnce(10100);

    const snaps: Snapshot[] = [
      { date: '2026-01' },
      { date: '2026-02' },
      { date: '2026-04' },
      { date: '2026-05' },
    ];
    const result = annualizedVolatility(snaps);
    expect(result.monthlyReturns.length).toBe(2);
  });

  it('returns annualized: null when too few consecutive pairs survive after gap filtering', () => {
    vi.spyOn(utils, 'snapTotal')
      .mockReturnValueOnce(10000)
      .mockReturnValueOnce(10500)
      .mockReturnValue(10500);

    const snaps: Snapshot[] = [{ date: '2026-01' }, { date: '2026-02' }, { date: '2026-04' }];
    const result = annualizedVolatility(snaps);
    expect(result.annualized).toBeNull();
    expect(result.monthlyReturns.length).toBe(1);
  });
});

describe('lacksExternalFlows', () => {
  const accounts: Account[] = [{ id: 'broker', label: 'Broker', moneyType: 'investment' }];
  const snaps: Snapshot[] = [
    { date: '2024-01', broker: 1000 },
    { date: '2024-02', broker: 1200 },
  ];
  const tx = (type: string): Transaction =>
    ({
      id: type,
      date: '2024-02-05',
      source: 'broker',
      type,
      name: 'x',
      isin: '',
      shares: 1,
      price: 100,
      amount: -100,
      fee: 0,
      tax: 0,
      currency: 'EUR',
      fxRate: 1,
    }) as Transaction;

  it('is true for purchases without deposits or withdrawals', () => {
    const txs = [tx('BUY')];
    expect(lacksExternalFlows(buildInvestmentPerformanceData(snaps, txs, accounts), txs)).toBe(
      true,
    );
  });
  it('is false when a deposit exists, there are no purchases, or no returns exist', () => {
    const withDeposit = [tx('BUY'), tx('DEPOSIT')];
    expect(
      lacksExternalFlows(buildInvestmentPerformanceData(snaps, withDeposit, accounts), withDeposit),
    ).toBe(false);
    expect(lacksExternalFlows(buildInvestmentPerformanceData(snaps, [], accounts), [])).toBe(false);
    const one = [tx('BUY')];
    expect(
      lacksExternalFlows(buildInvestmentPerformanceData(snaps.slice(0, 1), one, accounts), one),
    ).toBe(false);
  });
});

describe('ytdBaseline', () => {
  it('is the prior December when there is one', () => {
    const snaps = [
      { date: '2025-11' },
      { date: '2025-12' },
      { date: '2026-01' },
      { date: '2026-03' },
    ];
    expect(ytdBaseline(snaps)!.date).toBe('2025-12');
  });
});

describe('irrCashFlows', () => {
  it('counts the first balance as the opening investment', () => {
    const accounts = [{ id: 'a', label: 'A', moneyType: 'investment' }] as unknown as Account[];
    const snaps = [
      { date: '2025-01', a: 1000 },
      { date: '2026-01', a: 1100 },
    ] as Snapshot[];
    const perf = buildInvestmentPerformanceData(snaps, [], accounts);
    expect(irrCashFlows(perf)).toEqual([
      { date: '2025-01-31', amount: -1000 },
      { date: '2026-01-31', amount: 1100 },
    ]);
  });
});

describe('unexplainedJumpNote', () => {
  const step = (date: string, ret: number, months = 1) =>
    ({ date, return: ret, months }) as InvestmentReturnPoint;

  it('warns only about a single month that grew more than 20%', () => {
    expect(unexplainedJumpNote([step('2026-01', 0.19), step('2026-04', 0.5, 3)])).toBe('');
    expect(unexplainedJumpNote([step('2026-01', 0.3), step('2026-02', 0.4)])).toContain(
      'Feb 2026 (and 1 more)',
    );
  });
});

describe('money flows from trades', () => {
  const accounts: Account[] = [
    { id: 'etfs', label: 'ETFs', moneyType: 'investment' },
    { id: 'bank', label: 'Bank', moneyType: 'savings' },
  ];
  const tx = (type: string, date: string, amount: number, extra: Partial<Transaction> = {}) =>
    ({
      type,
      date,
      amount,
      isin: 'IE00B4L5Y983',
      fee: 0,
      tax: 0,
      currency: 'EUR',
      source: 'trade_republic',
      ...extra,
    }) as Transaction;
  const snap = (date: string, held: number, cash = 0): Snapshot => ({
    date,
    etfs: held + cash,
    ...(held ? { 'position:etfs:IE00B4L5Y983': held } : {}),
  });
  const opening = tx('BUY', '2024-01-02', -1000);
  const returns = (snaps: Snapshot[], txs: Transaction[], combinedAccount?: string) =>
    buildInvestmentPerformanceData(snaps, [opening, ...txs], accounts, { combinedAccount })
      .monthlyReturns;

  it('counts money when it buys, not when it was paid in', () => {
    const [feb, mar] = returns(
      [snap('2024-01', 1000), snap('2024-02', 1000), snap('2024-03', 1500)],
      [tx('DEPOSIT', '2024-02-29', 500), tx('BUY', '2024-03-01', -500)],
    );
    expect(feb.return).toBeCloseTo(0, 6);
    expect(mar.return).toBeCloseTo(0, 6);
  });

  it('ignores cash that is not part of the investment value', () => {
    const [feb] = returns(
      [snap('2024-01', 1000), snap('2024-02', 1000)],
      [tx('DEPOSIT', '2024-02-15', 10000, { source: 'n26' })],
    );
    expect(feb.return).toBeCloseTo(0, 6);
  });

  it('counts a dividend paid out and a sale as money that stayed earned', () => {
    const [feb] = returns(
      [snap('2024-01', 1000), snap('2024-02', 540)],
      [
        tx('DIVIDEND', '2024-02-29', 40, { tax: -10 }),
        tx('SELL', '2024-02-29', 500, { tax: -20, fee: -1 }),
      ],
    );
    expect(feb.externalFlow).toBe(-519);
    expect(feb.return).toBeCloseTo(0.059, 6);
  });

  it('cancels a reinvested dividend out of the money added', () => {
    const [feb] = returns(
      [snap('2024-01', 1000), snap('2024-02', 1010)],
      [tx('DIVIDEND', '2024-02-18', 10), tx('BUY', '2024-02-18', -10)],
    );
    expect(feb.externalFlow).toBe(0);
    expect(feb.return).toBeCloseTo(0.01, 6);
  });

  it('weighs a purchase by the part of the month it was invested', () => {
    const [feb] = returns(
      [snap('2024-01', 1000), snap('2024-02', 2100)],
      [tx('BUY', '2024-02-14', -1000)],
    );
    expect(feb.return).toBeCloseTo(100 / (1000 + (1000 * 15) / 29), 6);
  });

  it('leaves cash in the account out once every holding has a value', () => {
    const snaps = [snap('2024-01', 1000, 200), snap('2024-02', 1000, 700)];
    for (const combined of [undefined, 'etfs']) {
      const [feb] = returns(snaps, [tx('DEPOSIT', '2024-02-29', 500)], combined);
      expect(feb).toMatchObject({ basis: 'trades', startValue: 1000, endValue: 1000 });
      expect(feb.return).toBeCloseTo(0, 6);
    }
  });

  it('leaves out an account without holding values and names it', () => {
    const two: Account[] = [
      ...accounts,
      { id: 'us', label: 'US broker', moneyType: 'investment' } as Account,
    ];
    const snaps = [
      { ...snap('2024-01', 1000), us: 500 },
      { ...snap('2024-02', 1100), us: 9000 },
    ];
    const perf = buildInvestmentPerformanceData(snaps, [opening], two);
    expect(perf.leftOut).toEqual(['US broker']);
    expect(perf.monthlyReturns[0].return).toBeCloseTo(0.1, 6);
  });

  it('falls back when one account misses its values for a month', () => {
    const two: Account[] = [
      ...accounts,
      { id: 'b', label: 'B', moneyType: 'investment' } as Account,
    ];
    const both = { b: 500, 'position:b:IE00B4L5Y983': 500 };
    const perf = buildInvestmentPerformanceData(
      [
        { ...snap('2024-01', 500), ...both },
        { ...snap('2024-02', 500), b: 500 },
      ],
      [{ ...opening, shares: 10 }],
      two,
    );
    expect(perf.monthlyReturns[0].basis).toBe('deposits');
  });

  it('falls back when the values cover far fewer shares than were bought', () => {
    const two: Account[] = [
      ...accounts,
      { id: 'b', label: 'B', moneyType: 'investment' } as Account,
    ];
    const perf = buildInvestmentPerformanceData(
      [
        { ...snap('2024-01', 500), b: 500 },
        { ...snap('2024-02', 500), b: 500 },
      ],
      [{ ...opening, shares: 10 }],
      two,
    );
    expect(perf.monthlyReturns[0].basis).toBe('deposits');
  });

  it('keeps trades through a price fall and after an account was emptied', () => {
    const two: Account[] = [
      ...accounts,
      { id: 'b', label: 'B', moneyType: 'investment' } as Account,
    ];
    const held = { b: 100, 'position:b:IE00B4L5Y983': 100 };
    const perf = buildInvestmentPerformanceData(
      [
        { ...snap('2024-01', 900), ...held },
        { ...snap('2024-02', 1000), b: 100 },
        { ...snap('2024-03', 500), b: 100 },
      ],
      [{ ...opening, shares: 10 }, tx('SELL', '2024-02-10', 100, { shares: 1 })],
      two,
    );
    expect(perf.monthlyReturns.map((r) => r.basis)).toEqual(['trades', 'trades']);
  });

  it('shows returns for holdings bought once and held', () => {
    const txs = [{ ...opening, shares: 10 }];
    const perf = buildInvestmentPerformanceData(
      [snap('2024-01', 1000), snap('2024-02', 1100)],
      txs,
      accounts,
    );
    expect(lacksExternalFlows(perf, txs)).toBe(false);
  });

  it('uses deposits when something owned has no value that month', () => {
    const other = tx('BUY', '2024-01-02', -300, { isin: 'IE00BK5BQT80', shares: 3 });
    const [feb] = returns(
      [snap('2024-01', 1000, 300), snap('2024-02', 1000, 300)],
      [{ ...opening, shares: 10 }, other],
    );
    expect(feb.basis).toBe('deposits');
  });

  it('counts a change of measure as money moved, not as return', () => {
    const snaps = [
      snap('2024-01', 1000, 500),
      snap('2024-02', 1000, 500),
      { date: '2024-03', etfs: 1500 },
    ];
    const perf = buildInvestmentPerformanceData(snaps, [{ ...opening, shares: 10 }], accounts);
    expect(perf.monthlyReturns.map((r) => r.basis)).toEqual(['trades', 'deposits']);
    expect(xirr(irrCashFlows(perf))).toBeCloseTo(0, 6);
  });

  it('uses deposits for a holding without recorded purchases', () => {
    const [feb] = returns(
      [snap('2024-01', 1000), { date: '2024-02', etfs: 1500, 'position:etfs:IE00BK5BQT80': 1500 }],
      [tx('DEPOSIT', '2024-02-29', 500)],
    );
    expect(feb).toMatchObject({ basis: 'deposits', externalFlow: 500 });
  });

  it('counts the repurchase after everything was sold', () => {
    const snaps = [snap('2024-01', 1000), snap('2024-02', 0), snap('2024-03', 1000)];
    const txs = [tx('SELL', '2024-02-10', 1000), tx('BUY', '2024-03-10', -1000)];
    const perf = buildInvestmentPerformanceData(snaps, [opening, ...txs], accounts);
    expect(perf.monthlyExternalFlows['2024-03']).toBe(1000);
    expect(xirr(irrCashFlows(perf))).toBeCloseTo(0, 6);
  });

  it('keeps a large early sale from inflating the month', () => {
    const [feb] = returns(
      [snap('2024-01', 10000), snap('2024-02', 300)],
      [tx('SELL', '2024-02-01', 10000)],
    );
    expect(feb.return).toBeCloseTo(0.03, 6);
  });

  it('measures a large late purchase against the money added', () => {
    const [feb] = returns(
      [snap('2024-01', 100), snap('2024-02', 10200)],
      [tx('BUY', '2024-02-29', -10000)],
    );
    expect(feb.return).toBeCloseTo(0.01, 6);
  });

  it('names the months that fell back to deposits', () => {
    const all = returns(
      [snap('2024-01', 1000), snap('2024-02', 1000), { date: '2024-03', etfs: 1000 }],
      [],
    );
    expect(mixedBasisNote(all, [opening])).toMatch(/^Returns for Mar 2024 use deposits/);
    expect(mixedBasisNote([...all, all[1], all[1]], [opening])).toContain('and 2 more months use');
    expect(mixedBasisNote(all.slice(1), [opening])).toMatch(/^Returns use deposits/);
    expect(mixedBasisNote(all.slice(0, 1), [opening])).toBe('');
    expect(mixedBasisNote(all, [])).toBe('');
  });

  it('adds no money when a sale is reinvested days later', () => {
    const [feb] = returns(
      [snap('2024-01', 1000), snap('2024-02', 1100)],
      [tx('SELL', '2024-02-02', 1000), tx('BUY', '2024-02-03', -1000)],
    );
    expect(feb.externalFlow).toBe(0);
    expect(feb.return).toBeCloseTo(0.1, 6);
  });
});
