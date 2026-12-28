// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { buildAnnualReport, renderAnnualReportHtml, REPORT_PALETTE } from './annualReport';
import tokensCss from '../styles/tokens.css?raw';
import type { Transaction, Snapshot, Holding, Account } from '../types';

const accounts: Account[] = [
  { id: 'acct-1', label: 'Investment Account', isPrimaryInvestment: true, moneyType: 'investment' },
  { id: 'acct-2', label: 'Savings Account', moneyType: 'savings' },
];

const holdings: Holding[] = [
  {
    isin: 'IE00B4L5Y983',
    name: 'iShares Core MSCI World',
    shortName: 'MSCI World',
    color: '#1e90ff',
    kind: 'fund',
    acc: true,
    active: true,
    assetClass: 'equity',
    region: 'global',
    foldInto: '',
    order: 0,
  },
  {
    isin: 'IE00BKX55T58',
    name: 'Vanguard FTSE All-World',
    shortName: 'FTSE AW',
    color: '#ff6a00',
    kind: 'fund',
    acc: false,
    active: true,
    assetClass: 'equity',
    region: 'global',
    foldInto: '',
    order: 1,
  },
];

const snapshots: Snapshot[] = [
  { date: '2023-12', 'acct-1': 80_000, 'acct-2': 15_000 },
  { date: '2024-06', 'acct-1': 90_000, 'acct-2': 16_000 },
  { date: '2024-12', 'acct-1': 100_000, 'acct-2': 17_000 },
  { date: '2025-06', 'acct-1': 110_000, 'acct-2': 18_000 },
];

const baseTxs: Transaction[] = [
  {
    id: 'buy-1',
    date: '2023-01-15',
    source: 'broker',
    type: 'BUY',
    name: 'iShares Core MSCI World',
    isin: 'IE00B4L5Y983',
    shares: 10,
    price: 70,
    amount: 700,
    fee: 0,
    tax: 0,
    currency: 'EUR',
    fxRate: 1,
  },
  {
    id: 'buy-2',
    date: '2023-06-01',
    source: 'broker',
    type: 'BUY',
    name: 'Vanguard FTSE All-World',
    isin: 'IE00BKX55T58',
    shares: 5,
    price: 100,
    amount: 500,
    fee: 0,
    tax: 0,
    currency: 'EUR',
    fxRate: 1,
  },
];

const build = (year: number, txs = baseTxs, snaps = snapshots, list = accounts) =>
  buildAnnualReport(year, txs, snaps, holdings, list);

const tx = (over: Partial<Transaction>): Transaction => ({
  ...baseTxs[0],
  id: `t-${over.type}-${over.date}`,
  name: '',
  isin: '',
  shares: 0,
  price: 0,
  amount: 0,
  ...over,
});

describe('annual report periods', () => {
  it('is final when a past year has a December month snapshot', () => {
    const report = build(2024);
    expect(report.status).toBe('Final');
    expect(report.asOf).toBe('2024-12');
    expect(report.openingTotal).toBe(95_000);
    expect(report.closingTotal).toBe(117_000);
  });

  it('says why a year is incomplete and keeps all its entries', () => {
    const late = tx({ type: 'INTEREST', date: '2025-11-30', amount: 5 });
    const report = build(2025, [...baseTxs, late]);
    expect(report.status).toBe('Incomplete');
    expect(report.issues).toContain('no December snapshot');
    expect(report.now.int.net).toBe(5);
  });

  it('shows missing balances as unavailable instead of an older or zero figure', () => {
    const report = build(2023, baseTxs, snapshots.slice(1));
    expect(report.closingTotal).toBeNull();
    expect(report.openingTotal).toBeNull();
    expect(report.change).toBeNull();
    expect(renderAnnualReportHtml(report, 'EUR')).toContain('no monthly snapshot in 2023');
  });
});

describe('annual report money flows', () => {
  const txs = [
    ...baseTxs,
    tx({ type: 'DEPOSIT', date: '2024-02-01', amount: 1000 }),
    tx({ type: 'WITHDRAWAL', date: '2024-03-01', amount: -200 }),
    tx({ type: 'TAX', date: '2024-04-01', tax: -26, amount: -26 }),
    tx({ type: 'TAX', date: '2024-05-01', tax: 3, amount: 3 }),
    tx({ type: 'FEE', date: '2024-06-01', amount: -10 }),
    tx({
      type: 'DIVIDEND',
      date: '2024-07-01',
      isin: 'IE00BKX55T58',
      amount: 74,
      tax: -26,
    }),
    tx({
      type: 'SELL',
      date: '2024-08-01',
      isin: 'IE00B4L5Y983',
      shares: 5,
      amount: 500,
      fee: 1,
      tax: -20,
    }),
  ];
  const report = build(2024, txs);

  it('reads negative tax as paid and positive tax as refunded', () => {
    expect(report.now.otherTaxPaid).toBe(26);
    expect(report.now.otherTaxRefund).toBe(3);
    expect(report.now.div).toEqual({ gross: 100, tax: 26, net: 74 });
    expect(report.now.taxPaid).toBe(26 + 26 + 20);
  });

  it('includes tax and fees from sales and separate fee entries', () => {
    expect(report.now.tradeTax).toBe(20);
    expect(report.now.tradeFees).toBe(1);
    expect(report.now.otherFees).toBe(10);
    expect(report.now.sales[0]).toMatchObject({
      proceeds: 500,
      fee: 1,
      tax: 20,
      gain: 149,
      cost: 350,
    });
  });

  it('ignores a dividend after the last measured month in the price changes', () => {
    const isin = 'IE00B4L5Y983';
    const months = [
      '2023-12',
      ...Array.from({ length: 11 }, (_, m) => `2024-${String(m + 1).padStart(2, '0')}`),
    ];
    const snaps: Snapshot[] = months.map((date) => ({
      date,
      'acct-1': 700,
      [`position:acct-1:${isin}`]: 700,
    }));
    const txs = [
      tx({ type: 'BUY', date: '2023-12-01', isin, amount: -700 }),
      tx({ type: 'DIVIDEND', date: '2024-12-10', isin, amount: 50 }),
    ];
    expect(buildAnnualReport(2024, txs, snaps, holdings, accounts).priceChange).toBeCloseTo(0, 6);
  });

  it('bridges the opening balance to the closing balance', () => {
    const sum =
      report.openingTotal! +
      (report.priceChange ?? 0) +
      report.income -
      report.otherTax -
      report.now.otherFees +
      report.rest!;
    expect(sum).toBeCloseTo(report.closingTotal!);
  });

  it('leaves out foreign entries without a rate and says so', () => {
    const bad = tx({ type: 'INTEREST', date: '2024-09-01', currency: 'USD', fxRate: 0, amount: 9 });
    const flagged = build(2024, [...baseTxs, bad]);
    expect(flagged.now.int.net).toBe(0);
    expect(flagged.issues).toContain('1 entry without exchange rate is left out');
  });
});

describe('annual report html', () => {
  const many: Holding[] = Array.from({ length: 7 }, (_, i) => ({
    ...holdings[0],
    isin: `IE00000000${i}0`,
    name: `Fund ${i}`,
  }));
  const buys = many.map((h) =>
    tx({ type: 'BUY', date: '2024-02-01', isin: h.isin, shares: 1, amount: -10 }),
  );
  const html = renderAnnualReportHtml(
    buildAnnualReport(2024, buys, snapshots, many, accounts),
    'EUR',
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');

  it('shows five holdings and folds the rest', () => {
    expect(html).toContain('2 more holdings');
    expect(html).toContain('All 2 accounts');
    expect(doc.querySelectorAll('details .item').length).toBe(2);
  });

  it('prints folded lists', () => {
    expect(html).toContain('@page');
    expect(html).toContain('details::details-content');
    expect(html).toContain("addEventListener('beforeprint'");
  });

  it('escapes names from the user', () => {
    const list = [{ ...accounts[0], label: '<img src=x>' }, accounts[1]];
    const out = renderAnnualReportHtml(build(2024, baseTxs, snapshots, list), 'EUR');
    expect(out).not.toContain('<img src=x>');
    expect(out).toContain('&lt;img src=x&gt;');
  });
});

describe('net worth at month end', () => {
  it('counts each change from the value before it and names skipped months', () => {
    const report = build(2024);
    expect(report.monthly.map((m) => [m.month, m.change, m.since])).toEqual([
      ['2024-06', 11_000, '2023-12'],
      ['2024-12', 11_000, '2024-06'],
    ]);
    const html = renderAnnualReportHtml(report, 'EUR');
    expect(html).toContain('Start, end of Dec 2023');
    expect(html).toContain('Change in 2024');
    expect(html).toContain('since Jun 2024');
    expect(html).toContain('<div><span>Jan</span></div>');

    const older: Snapshot = { date: '2022-11', 'acct-1': 500 };
    const alone = build(2023, baseTxs, [older, snapshots[0]]);
    expect(alone.monthly[0].change).toBeNull();
    expect(renderAnnualReportHtml(alone, 'EUR')).not.toContain('Start, end of');
  });

  it('starts inside the year without a previous December value', () => {
    const snaps: Snapshot[] = [
      { date: '2023-11', 'acct-1': 900 },
      { date: '2024-01', 'acct-1': 1000 },
      { date: '2024-02', 'acct-1': 1200 },
    ];
    const txs = [
      tx({ type: 'DEPOSIT', date: '2024-02-29', amount: 100 }),
      tx({ type: 'INTEREST', date: '2024-01-15', amount: 7 }),
      tx({ type: 'INTEREST', date: '2024-02-15', amount: 5 }),
      baseTxs[0],
      tx({ type: 'SELL', date: '2024-02-10', isin: baseTxs[0].isin, shares: 1, amount: 70 }),
    ];
    const report = buildAnnualReport(2024, txs, snaps, holdings, accounts);
    expect([report.openingTotal, report.change, report.income, report.rest]).toEqual([
      1000, 200, 5, 195,
    ]);
    expect(report.monthly.map((m) => m.change)).toEqual([null, 200]);
    expect(report.twr).toBeCloseTo(0.1, 6);
    expect(report.mwr).toBeCloseTo(0.1, 6);
    expect(report.now.int.net).toBe(12);
    const html = renderAnnualReportHtml(report, 'EUR');
    expect(html).toContain('Change since end of Jan 2024');
    expect(html).toContain('Return, time-weighted, since end of Jan 2024');
    expect(html).toContain('Opening net worth, end of Jan 2024');
    expect(html).toContain('Opening, end of Jan 2024</th>');
  });

  it('measures returns from the month investing began', () => {
    const isin = baseTxs[0].isin;
    const list: Account[] = [{ ...accounts[0], id: 'acct1' }];
    const position = `position:acct1:${isin}`;
    const snaps: Snapshot[] = [
      { date: '2023-12', acct1: 0 },
      { date: '2024-10', acct1: 0 },
      { date: '2024-11', acct1: 1000, [position]: 1000 },
      { date: '2024-12', acct1: 1100, [position]: 1100 },
    ];
    const txs = [tx({ type: 'BUY', date: '2024-11-10', isin, shares: 10, amount: -1000 })];
    const report = buildAnnualReport(2024, txs, snaps, holdings, list);
    expect(report.twr).toBeCloseTo(0.1, 6);
    const html = renderAnnualReportHtml(report, 'EUR');
    expect(html).toContain('Return, time-weighted, since end of Nov 2024');
    expect(html).toContain('Investment price changes, since end of Nov 2024');
  });
});

describe('report palette', () => {
  it('matches the light values of the app tokens', () => {
    for (const [name, value] of Object.entries(REPORT_PALETTE)) {
      const m = new RegExp(`^ {2}--${name}:\\s*light-dark\\((#\\w+),`, 'm').exec(tokensCss);
      expect(m?.[1], name).toBe(value);
    }
  });

  it('counts a refunded interest tax as interest, not as other tax', () => {
    const rows = [
      tx({ type: 'INTEREST', date: '2025-01-01', source: 'trade_republic', amount: 9, tax: -3 }),
      tx({ type: 'TAX', date: '2025-01-12', source: 'trade_republic', amount: 3, tax: 3 }),
    ];
    const report = build(2025, [...baseTxs, ...rows]);
    expect(report.now.int).toMatchObject({ tax: 0, net: 12 });
    expect(report.now.otherTaxRefund).toBe(0);
  });
});
