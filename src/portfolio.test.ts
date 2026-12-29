import { describe, it, expect, vi } from 'vitest';
import { TxType } from './types';
import type { Transaction } from './types';

vi.mock('./store/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./store/config')>()),
  getISINMap: () => ({
    IE00B4L5Y983: 'IWDA',
    IE00BKM4GZ66: 'EIMI',
  }),
  getMETA: () => ({
    IE00B4L5Y983: { color: '#4a90d9', acc: true, active: true },
    IE00BKM4GZ66: { color: '#e8a838', acc: true, active: true },
  }),
}));

const { computePD, throughLatestSnapshot } = await import('./portfolio');

function buyTx(isin: string, date: string, shares: number, amount: number, fee = 0): Transaction {
  return {
    id: '',
    source: '',
    type: TxType.BUY,
    date,
    isin,
    name: `ETF ${isin.slice(-4)}`,
    shares,
    price: 0,
    amount: -Math.abs(amount),
    fee,
    tax: 0,
    currency: 'EUR',
    fxRate: 0,
  };
}
function sellTx(isin: string, date: string, shares: number, amount: number, fee = 0): Transaction {
  return {
    id: '',
    source: '',
    type: TxType.SELL,
    date,
    isin,
    name: `ETF ${isin.slice(-4)}`,
    shares: -Math.abs(shares),
    price: 0,
    amount: Math.abs(amount),
    fee,
    tax: 0,
    currency: 'EUR',
    fxRate: 0,
  };
}
function divTx(isin: string, date: string, net: number, tax = 0): Transaction {
  return {
    id: '',
    source: '',
    type: TxType.DIVIDEND,
    date,
    isin,
    name: `ETF ${isin.slice(-4)}`,
    shares: 0,
    price: 0,
    amount: net,
    fee: 0,
    tax: -Math.abs(tax),
    currency: 'EUR',
    fxRate: 0,
  };
}
function interestTx(date: string, amount: number): Transaction {
  return {
    id: '',
    source: '',
    type: TxType.INTEREST,
    date,
    isin: '',
    name: 'Interest',
    shares: 0,
    price: 0,
    amount,
    fee: 0,
    tax: 0,
    currency: 'EUR',
    fxRate: 0,
  };
}

describe('computePD', () => {
  it('computes totals for buys only (avgco)', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-15', 10, 1000),
      buyTx('IE00B4L5Y983', '2024-02-15', 5, 600),
    ];
    const pd = computePD(txs, { method: 'avgco' });

    expect(pd.totalInv).toBeCloseTo(1600);
    expect(pd.totalFees).toBe(0);
    expect(pd.realizedPnL).toBe(0);
    expect(pd.etfs['IE00B4L5Y983'].shares).toBeCloseTo(15);
    expect(pd.etfs['IE00B4L5Y983'].cost).toBeCloseTo(1600);
    expect(pd.etfs['IE00B4L5Y983'].exited).toBe(false);
  });

  it('computes realized P&L for sells', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      sellTx('IE00B4L5Y983', '2024-02-01', 5, 600),
    ];
    const pd = computePD(txs, { method: 'avgco' });

    expect(pd.realizedPnL).toBeCloseTo(100);
    expect(pd.etfs['IE00B4L5Y983'].realizedPnL).toBeCloseTo(100);
    expect(pd.etfs['IE00B4L5Y983'].shares).toBeCloseTo(5);
  });

  it('counts tax on sales, and a refund as negative', () => {
    const buy = buyTx('X', '2025-01-01', 10, -100);
    const paid = { ...sellTx('X', '2025-02-01', 5, 80), tax: -7 };
    const refund = { ...sellTx('X', '2025-03-01', 5, 80), tax: 2 };
    expect(computePD([buy, paid, refund])!.otherTax).toBe(5);
  });

  it('keeps a dividend tax refund negative and counts separate tax entries', () => {
    const refund = { ...divTx('X', '2025-01-01', 10), tax: 2 };
    const entry = {
      ...interestTx('2025-02-01', 0),
      source: 'n26' as const,
      type: TxType.TAX,
      tax: 20,
    };
    const pd = computePD([refund, entry])!;
    expect([pd.totalTax, pd.otherTax]).toEqual([-2, 0]);
    // Booked by the bank on no holding, the entry is interest tax.
    expect([pd.totalInterest, pd.intHist[0].gross, pd.intHist[0].tax]).toEqual([20, 0, -20]);
  });

  it('accumulates dividends and tax', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      divTx('IE00B4L5Y983', '2024-06-01', 20, 5),
      divTx('IE00B4L5Y983', '2024-12-01', 25, 6),
    ];
    const pd = computePD(txs);

    expect(pd.totalDivNet).toBeCloseTo(45);
    expect(pd.totalTax).toBeCloseTo(11);
    expect(pd.divHist).toHaveLength(2);
  });

  it('accumulates interest', () => {
    const txs = [interestTx('2024-01-31', 3.5), interestTx('2024-02-28', 4.2)];
    const pd = computePD(txs);

    expect(pd.totalInterest).toBeCloseTo(7.7);
    expect(pd.intHist).toHaveLength(2);
  });

  it('accumulates fees across ISINs', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000, 5),
      buyTx('IE00BKM4GZ66', '2024-01-01', 20, 2000, 3),
    ];
    const pd = computePD(txs);

    expect(pd.totalFees).toBeCloseTo(8);
  });

  it('standalone FEE rows contribute to totalFees', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000, 5),
      {
        id: '',
        source: '',
        type: TxType.FEE,
        date: '2024-01-31',
        isin: '',
        name: 'Custody fee',
        shares: 0,
        price: 0,
        amount: -2,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 0,
      } as import('./types').Transaction,
      {
        id: '',
        source: '',
        type: TxType.FEE,
        date: '2024-02-28',
        isin: '',
        name: 'Account fee',
        shares: 0,
        price: 0,
        amount: 0,
        fee: 1.5,
        tax: 0,
        currency: 'EUR',
        fxRate: 0,
      } as import('./types').Transaction,
    ];
    const pd = computePD(txs);

    expect(pd.totalFees).toBeCloseTo(8.5);
  });

  it('standalone FEE rows with ISIN are attributed to that holding cost basis', () => {
    const txs: Transaction[] = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      {
        id: '',
        source: '',
        type: TxType.FEE,
        date: '2024-01-31',
        isin: 'IE00B4L5Y983',
        name: 'Custody fee',
        shares: 0,
        price: 0,
        amount: -2,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 0,
      },
      {
        id: '',
        source: '',
        type: TxType.FEE,
        date: '2024-02-28',
        isin: '',
        name: 'Account fee',
        shares: 0,
        price: 0,
        amount: -1,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 0,
      },
    ];
    const pd = computePD(txs);

    expect(pd.etfs['IE00B4L5Y983'].cost).toBeCloseTo(1002);
    expect(pd.totalInv).toBeCloseTo(1002);
    expect(pd.totalFees).toBeCloseTo(3);
  });

  it('attributes ISIN-tagged standalone FEE rows even after a full exit', () => {
    const txs: Transaction[] = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      sellTx('IE00B4L5Y983', '2024-02-01', 10, 1100),
      {
        id: '',
        source: '',
        type: TxType.FEE,
        date: '2024-02-15',
        isin: 'IE00B4L5Y983',
        name: 'Post-exit custody fee',
        shares: 0,
        price: 0,
        amount: -2,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 0,
      },
    ];
    const pd = computePD(txs);
    expect(pd.etfs['IE00B4L5Y983'].totalFees).toBeCloseTo(2);
    expect(pd.etfs['IE00B4L5Y983'].cost).toBeCloseTo(2);
    expect(pd.totalFees).toBeCloseTo(2);
  });

  it('DCA monthly only counts BUYs (excludes sells)', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-15', 10, 1000),
      buyTx('IE00B4L5Y983', '2024-01-20', 5, 500),
      sellTx('IE00B4L5Y983', '2024-01-25', 3, 360),
    ];
    const pd = computePD(txs);

    expect(pd.monthly['2024-01']).toBeCloseTo(1500);
    expect(pd.months).toEqual(['2024-01']);
  });

  it('DCA monthlyBy groups by ISIN (BUYs only)', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-03-01', 5, 500),
      buyTx('IE00BKM4GZ66', '2024-03-15', 10, 800),
      sellTx('IE00B4L5Y983', '2024-03-20', 2, 250),
    ];
    const pd = computePD(txs);

    expect(pd.monthlyBy['2024-03']['IE00B4L5Y983']).toBeCloseTo(500);
    expect(pd.monthlyBy['2024-03']['IE00BKM4GZ66']).toBeCloseTo(800);
  });

  it('marks fully-sold position as exited', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      sellTx('IE00B4L5Y983', '2024-02-01', 10, 1100),
    ];
    const pd = computePD(txs);

    expect(pd.etfs['IE00B4L5Y983'].exited).toBe(true);
    expect(pd.etfs['IE00B4L5Y983'].shares).toBe(0);
  });

  it('works with fifo method', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      buyTx('IE00B4L5Y983', '2024-02-01', 10, 1500),
      sellTx('IE00B4L5Y983', '2024-03-01', 10, 1400),
    ];
    const pd = computePD(txs, { method: 'fifo' });

    expect(pd.realizedPnL).toBeCloseTo(400);
    expect(pd.etfs['IE00B4L5Y983'].cost).toBeCloseTo(1500);
  });

  it('returns empty structures for empty input', () => {
    const pd = computePD([]);

    expect(pd.totalInv).toBe(0);
    expect(pd.totalDivNet).toBe(0);
    expect(pd.totalTax).toBe(0);
    expect(pd.totalFees).toBe(0);
    expect(pd.realizedPnL).toBe(0);
    expect(pd.months).toEqual([]);
    expect(pd.divHist).toEqual([]);
    expect(pd.intHist).toEqual([]);
  });

  it('DEPOSIT rows do not enter DCA monthly', () => {
    const txs: Transaction[] = [
      buyTx('IE00B4L5Y983', '2024-01-15', 10, 1000),
      {
        id: '',
        source: '',
        type: TxType.DEPOSIT,
        date: '2024-01-20',
        isin: '',
        name: 'Bank Transfer',
        shares: 0,
        price: 0,
        amount: 500,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 0,
      },
    ];
    const pd = computePD(txs);

    expect(pd.monthly['2024-01']).toBeCloseTo(1000);
    expect(pd.months).toEqual(['2024-01']);
  });

  it('DCA monthly includes BUY fees, matching totalInv', () => {
    const txs = [
      buyTx('IE00B4L5Y983', '2024-01-15', 10, 1000, 1),
      buyTx('IE00B4L5Y983', '2024-02-15', 5, 600, 1),
    ];
    const pd = computePD(txs, { method: 'avgco' });

    expect(pd.totalInv).toBeCloseTo(1602);
    const monthlySum = Object.values(pd.monthly).reduce((s, v) => s + v, 0);
    expect(monthlySum).toBeCloseTo(pd.totalInv);
  });

  it('TAX refund (positive tax) reduces net tax to zero', () => {
    const txs: Transaction[] = [
      buyTx('IE00B4L5Y983', '2024-01-01', 10, 1000),
      interestTx('2024-01-31', 100),
      {
        id: '',
        source: '',
        type: TxType.DIVIDEND,
        date: '2024-06-01',
        isin: 'IE00B4L5Y983',
        name: 'ETF',
        shares: 0,
        price: 0,
        amount: 10,
        fee: 0,
        tax: -3.44,
        currency: 'EUR',
        fxRate: 0,
      },
      {
        id: '',
        source: '',
        type: TxType.TAX,
        date: '2024-07-01',
        isin: '',
        name: 'Tax Refund',
        shares: 0,
        price: 0,
        amount: 3.44,
        fee: 0,
        tax: 3.44,
        currency: 'EUR',
        fxRate: 0,
      },
    ];
    const pd = computePD(txs);

    expect(pd.totalTax).toBeCloseTo(3.44);
  });

  it('TAX rows prefer canonical tax field over amount when both are present', () => {
    const txs: Transaction[] = [
      {
        id: '',
        source: 'trade_republic',
        type: TxType.TAX,
        date: '2024-01-01',
        isin: '',
        name: 'Tax optimization',
        shares: 0,
        price: 0,
        amount: 5,
        fee: 0,
        tax: 3.44,
        currency: 'EUR',
        fxRate: 0,
      },
    ];
    const pd = computePD(txs);
    expect(pd.taxBySource.trade_republic).toBeCloseTo(3.44);
  });

  it('same-day transactions preserve insertion order (stable sort)', () => {
    // Same-date order (rowid) matters for FIFO.
    const isin = 'IE00B4L5Y983';
    const txs = [
      buyTx(isin, '2024-03-01', 5, 500),
      buyTx(isin, '2024-03-01', 5, 600),
      sellTx(isin, '2024-03-01', 5, 700),
    ];
    const pd = computePD(txs, { method: 'fifo' });

    expect(pd.realizedPnL).toBeCloseTo(200);
    expect(pd.etfs[isin].cost).toBeCloseTo(600);
  });
});

describe('computePD: mixed-currency FX normalization', () => {
  const ISIN = 'IE00B4L5Y983';

  function buyFx(
    isin: string,
    date: string,
    shares: number,
    amount: number,
    currency: string,
    fxRate: number,
    fee = 0,
  ): Transaction {
    return {
      id: '',
      source: '',
      type: TxType.BUY,
      date,
      isin,
      name: 'ETF',
      shares,
      price: 0,
      amount: -Math.abs(amount),
      fee,
      tax: 0,
      currency,
      fxRate,
    };
  }

  function sellFx(
    isin: string,
    date: string,
    shares: number,
    amount: number,
    currency: string,
    fxRate: number,
    fee = 0,
  ): Transaction {
    return {
      id: '',
      source: '',
      type: TxType.SELL,
      date,
      isin,
      name: 'ETF',
      shares: -Math.abs(shares),
      price: 0,
      amount: Math.abs(amount),
      fee,
      tax: 0,
      currency,
      fxRate,
    };
  }

  function divFx(
    isin: string,
    date: string,
    net: number,
    currency: string,
    fxRate: number,
    tax = 0,
  ): Transaction {
    return {
      id: '',
      source: '',
      type: TxType.DIVIDEND,
      date,
      isin,
      name: 'ETF',
      shares: 0,
      price: 0,
      amount: net,
      fee: 0,
      tax: -Math.abs(tax),
      currency,
      fxRate,
    };
  }

  function interestFx(date: string, amount: number, currency: string, fxRate: number): Transaction {
    return {
      id: '',
      source: '',
      type: TxType.INTEREST,
      date,
      isin: '',
      name: 'Interest',
      shares: 0,
      price: 0,
      amount,
      fee: 0,
      tax: 0,
      currency,
      fxRate,
    };
  }

  it('USD BUY: totalInv and DCA monthly converted to EUR', () => {
    const txs = [buyFx(ISIN, '2024-01-15', 10, 1000, 'USD', 0.9)];
    const pd = computePD(txs);

    expect(pd.totalInv).toBeCloseTo(900);
    expect(pd.monthly['2024-01']).toBeCloseTo(900);
    expect(pd.etfs[ISIN].cost).toBeCloseTo(900);
  });

  it('USD BUY fee is converted to EUR in totalFees', () => {
    const txs = [buyFx(ISIN, '2024-01-15', 10, 1000, 'USD', 0.9, 5)];
    const pd = computePD(txs);

    expect(pd.totalFees).toBeCloseTo(4.5);
    expect(pd.totalInv).toBeCloseTo(904.5);
  });

  it('USD BUY + USD SELL: realizedPnL computed in EUR', () => {
    const txs = [
      buyFx(ISIN, '2024-01-01', 10, 1000, 'USD', 0.9),
      sellFx(ISIN, '2024-02-01', 10, 1200, 'USD', 0.85),
    ];
    const pd = computePD(txs);

    expect(pd.realizedPnL).toBeCloseTo(120);
  });

  it('USD DIVIDEND: divNet and divHist converted to EUR', () => {
    const txs = [
      buyFx(ISIN, '2024-01-01', 10, 1000, 'EUR', 1),
      divFx(ISIN, '2024-06-01', 50, 'USD', 0.9, 5),
    ];
    const pd = computePD(txs);

    expect(pd.totalDivNet).toBeCloseTo(45);
    expect(pd.totalTax).toBeCloseTo(4.5);
    expect(pd.divHist[0].net).toBeCloseTo(45);
    expect(pd.divHist[0].gross).toBeCloseTo(49.5);
    expect(pd.divHist[0].tax).toBeCloseTo(4.5);
  });

  it('USD INTEREST: totalInterest converted to EUR', () => {
    const txs = [interestFx('2024-01-31', 20, 'USD', 0.9)];
    const pd = computePD(txs);

    expect(pd.totalInterest).toBeCloseTo(18);
    expect(pd.intHist[0].net).toBeCloseTo(18);
  });

  it('standalone USD FEE: converted to EUR in totalFees', () => {
    const txs: Transaction[] = [
      {
        id: '',
        source: '',
        type: TxType.FEE,
        date: '2024-01-31',
        isin: '',
        name: 'Custody fee',
        shares: 0,
        price: 0,
        amount: -10,
        fee: 0,
        tax: 0,
        currency: 'USD',
        fxRate: 0.9,
      },
    ];
    const pd = computePD(txs);
    expect(pd.totalFees).toBeCloseTo(9);
  });

  it('invalid non-base fxRate propagates NaN instead of silently using raw values', () => {
    const txs = [buyFx(ISIN, '2024-01-15', 10, 1000, 'USD', 0)];
    const pd = computePD(txs);
    expect(Number.isNaN(pd.totalInv)).toBe(true);
  });

  it('DCA monthlyBy sums USD BUYs in EUR', () => {
    const txs = [
      buyFx(ISIN, '2024-03-01', 5, 500, 'USD', 0.9),
      buyFx('IE00BKM4GZ66', '2024-03-15', 10, 800, 'USD', 0.9),
    ];
    const pd = computePD(txs);

    expect(pd.monthlyBy['2024-03'][ISIN]).toBeCloseTo(450);
    expect(pd.monthlyBy['2024-03']['IE00BKM4GZ66']).toBeCloseTo(720);
    expect(pd.monthly['2024-03']).toBeCloseTo(1170);
  });
});

describe('throughLatestSnapshot', () => {
  const tx = (date: string, type: string) => ({ date, type }) as never;
  const txs = [tx('2026-11-30', 'BUY'), tx('2026-12-02', 'BUY'), tx('2026-12-03', 'DEPOSIT')];

  it('leaves out what happened after the latest snapshot month', () => {
    const result = throughLatestSnapshot(txs, [{ date: '2026-11' }]);
    expect(result.through).toEqual([txs[0]]);
    expect(result.later).toBe(1);
  });

  it('keeps everything without a snapshot', () => {
    expect(throughLatestSnapshot(txs, []).through).toBe(txs);
  });
});
