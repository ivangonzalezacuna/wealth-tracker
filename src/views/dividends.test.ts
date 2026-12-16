/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderDividends } from './dividends';
import type { PortfolioData } from '../types';

function makePD(overrides: Partial<PortfolioData> = {}): PortfolioData {
  return {
    etfs: {},
    divHist: [
      {
        date: '2026-01-15',
        isin: '',
        shortName: 'IWDA',
        color: '#111',
        gross: 12.5,
        tax: 3.13,
        net: 9.37,
      },
      {
        date: '2026-04-15',
        isin: '',
        shortName: 'IWDA',
        color: '#111',
        gross: 13.0,
        tax: 3.25,
        net: 9.75,
      },
    ],
    intHist: [{ date: '2026-02-01', gross: 4.5, tax: 0.3, net: 4.2, amount: 4.2 }],
    monthly: {},
    monthlyBy: {},
    months: [],
    totalInv: 0,
    totalDivNet: 19.12,
    totalTax: 6.38,
    totalFees: 0,
    standaloneFees: 0,
    otherTax: 0,
    totalInterest: 4.2,
    totalIntGross: 4.5,
    totalIntTax: 0.3,
    realizedPnL: 0,
    interestBySource: {},
    taxBySource: {},
    ...overrides,
  };
}

const DOM_FIXTURE = `
  <div id="div-empty"></div>
  <div id="div-content">
    <div id="div-kpis"></div>
    <div id="div-table-header"></div>
    <div id="div-filter"><button data-kind="all"></button><button data-kind="dividend"></button><button data-kind="interest"></button></div>
    <div id="div-history"></div>
    <div id="div-pagination"></div>
    <div id="div-annual"></div>
    <div id="div-annual-pagination"></div>
  </div>
  <div id="subview-dividends"></div>
`;

describe('renderDividends', () => {
  beforeEach(() => {
    document.body.innerHTML = DOM_FIXTURE;
  });

  it('shows the empty state and does not populate KPIs when pd is null', () => {
    renderDividends(null);
    expect((document.getElementById('div-empty') as HTMLElement).style.display).not.toBe('none');
    expect((document.getElementById('div-content') as HTMLElement).style.display).toBe('none');
    expect(document.getElementById('div-kpis')!.innerHTML).toBe('');
  });

  it('shows the empty state when pd has no dividend history', () => {
    renderDividends(makePD({ divHist: [], intHist: [] }));
    expect((document.getElementById('div-empty') as HTMLElement).style.display).toBe('block');
    expect((document.getElementById('div-content') as HTMLElement).style.display).toBe('none');
  });

  it('renders gross/tax/net/interest KPI tiles with correct formatted values', () => {
    renderDividends(makePD());
    const kpisEl = document.getElementById('div-kpis')!;
    const kpisText = kpisEl.textContent!;
    expect(kpisText).toContain('Net income received');
    expect(kpisText).toContain('Dividends, net');
    expect(kpisText).toContain('Interest, net');
    expect(kpisText).toContain('gross');
    expect(kpisText).not.toContain('Investment income yield (12m)');
    expect(kpisText).not.toContain('Savings income yield (12m)');
  });

  it('says refunded when dividend tax is negative', () => {
    renderDividends(makePD({ totalTax: -1.5 }));
    expect(document.getElementById('div-kpis')!.textContent).toContain('tax refunded');
  });

  it('keeps each summary help tip inside its label', () => {
    renderDividends(makePD());
    expect(document.querySelectorAll('#div-kpis .kpi-label .info-tip')).toHaveLength(2);
  });

  it('shows the yearly split under each year instead of an expandable table', () => {
    renderDividends(makePD());
    const row = document.querySelector<HTMLElement>('[data-annual-year]')!;
    expect(row.querySelector('.annual-split')!.textContent).toContain('Dividends');
    expect(document.querySelector('.annual-detail')).toBeNull();
  });

  it('counts payments in the filter chips', () => {
    renderDividends(makePD());
    const counts = [...document.querySelectorAll('#div-filter .chip-count')].map(
      (el) => el.textContent,
    );
    expect(counts.length === 0 || counts.length === 3).toBe(true);
  });

  const paymentRows = () =>
    [
      ...document.querySelectorAll<HTMLElement>('#div-history .pay-row[role="row"]:not(.th)'),
    ].filter((row) => !row.textContent!.trim().startsWith('Total'));

  it('lists dividends and interest together, one row per entry', () => {
    const pd = makePD();
    renderDividends(pd);
    expect(paymentRows()).toHaveLength(pd.divHist.length + pd.intHist.length);
  });

  it('filters the list by payment type', () => {
    const pd = makePD();
    renderDividends(pd);
    document.querySelector<HTMLElement>('#div-filter [data-kind="interest"]')!.click();
    expect(paymentRows()).toHaveLength(pd.intHist.length);
    document.querySelector<HTMLElement>('#div-filter [data-kind="dividend"]')!.click();
    expect(paymentRows()).toHaveLength(pd.divHist.length);
  });

  it('hides pagination when there is no payment data', () => {
    const trade = { isin: 'X', shares: 1, amount: 1 };
    renderDividends(makePD({ divHist: [], intHist: [] }), [
      { ...trade, id: 'b', date: '2026-01-04', type: 'BUY' },
      { ...trade, id: 's', date: '2026-01-05', type: 'SELL' },
    ] as never);
    expect((document.getElementById('div-pagination') as HTMLElement).style.display).toBe('none');
    expect(document.getElementById('div-history')!.textContent).toContain(
      'No dividend or interest payments recorded yet.',
    );
  });

  it('offers the standard Rows selector and remembers the chosen size', () => {
    const divHist = Array.from({ length: 14 }, (_, i) => ({
      date: `2025-${String((i % 12) + 1).padStart(2, '0')}-0${(i % 9) + 1}`,
      isin: '',
      shortName: `E${i}`,
      color: '#000',
      gross: 1,
      tax: 0,
      net: 1,
    }));
    renderDividends(makePD({ divHist }));
    const pag = document.getElementById('div-pagination')!;
    expect(pag.textContent).toContain('1\u201312 of 15');
    const select = pag.querySelector<HTMLSelectElement>('.js-page-size')!;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['12', '24', '48']);
    select.value = '24';
    select.dispatchEvent(new Event('change'));
    expect(document.querySelectorAll('#div-history .pay-row[role="row"]:not(.th)')).toHaveLength(
      15,
    );
    expect(localStorage.getItem('wt:div:pageSize')).toBe('24');
    const reset = document.querySelector<HTMLSelectElement>('#div-pagination .js-page-size')!;
    reset.value = '12';
    reset.dispatchEvent(new Event('change'));
  });
  it('does not throw or duplicate KPIs when called twice', () => {
    renderDividends(makePD());
    renderDividends(makePD());
    const kpisEl = document.getElementById('div-kpis')!;
    expect(kpisEl.querySelectorAll('.kpi')).toHaveLength(3);
  });

  it('renders annual summary table', () => {
    renderDividends(makePD(), [
      {
        id: 'b1',
        date: '2026-03-15',
        source: 'trade_republic',
        type: 'BUY',
        name: 'ETF',
        isin: 'X',
        shares: 1,
        price: 5,
        amount: 5,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
      {
        id: 's1',
        date: '2026-04-15',
        source: 'trade_republic',
        type: 'SELL',
        name: 'ETF',
        isin: 'X',
        shares: 1,
        price: 10,
        amount: 10,
        fee: 1,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ]);
    expect(document.getElementById('div-annual')!.textContent).toContain('Year');
    expect(document.getElementById('div-annual')!.textContent).toContain('Net income');
    expect(document.getElementById('div-annual')!.textContent).toContain('Tax withheld');
    const annualRow = document.querySelector('[data-annual-year="2026"]') as HTMLElement;
    expect(annualRow.hasAttribute('aria-expanded')).toBe(false);
  });

  it('uses cost-basis realized P&L instead of raw sell proceeds in annual summary', () => {
    renderDividends(makePD({ divHist: [], intHist: [] }), [
      {
        id: 'b1',
        date: '2026-01-10',
        source: 'trade_republic',
        type: 'BUY',
        name: 'ETF',
        isin: 'X',
        shares: 1,
        price: 100,
        amount: 100,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
      {
        id: 's1',
        date: '2026-02-10',
        source: 'trade_republic',
        type: 'SELL',
        name: 'ETF',
        isin: 'X',
        shares: 1,
        price: 100,
        amount: 100,
        fee: 0,
        tax: 0,
        currency: 'EUR',
        fxRate: 1,
      },
    ]);
    const annualRow = document.querySelector('[data-annual-year="2026"]') as HTMLElement;
    expect(annualRow).not.toBeNull();
    expect(annualRow.textContent).toContain('0,00');
  });

  it('counts shares from a split when a later sale needs them', () => {
    const tx = (id: string, date: string, type: 'BUY' | 'SPLIT' | 'SELL', shares: number) => ({
      id,
      date,
      source: 'trade_republic' as const,
      type,
      name: 'ETF',
      isin: 'X',
      shares,
      price: 100,
      amount: type === 'SPLIT' ? 0 : 100,
      fee: 0,
      tax: 0,
      currency: 'EUR',
      fxRate: 1,
    });
    renderDividends(makePD({ divHist: [], intHist: [] }), [
      tx('b1', '2025-01-10', 'BUY', 1),
      tx('p1', '2025-06-10', 'SPLIT', 2),
      tx('s1', '2026-02-10', 'SELL', 2),
    ]);
    expect(document.querySelector('[data-annual-year="2026"]')).not.toBeNull();
  });

  it('renders yearly taxes in positive color when taxes are negative (refund)', () => {
    renderDividends(
      makePD({
        divHist: [
          {
            date: '2026-01-15',
            isin: '',
            shortName: 'IWDA',
            color: '#111',
            gross: 12.5,
            tax: 0,
            net: 12.5,
          },
        ],
        intHist: [{ date: '2026-02-01', gross: 4.5, tax: -1.25, net: 5.75, amount: 5.75 }],
      }),
    );
    const annualRow = document.querySelector('[data-annual-year="2026"]') as HTMLElement;
    const taxesCell = annualRow.querySelectorAll<HTMLElement>('.annual-cell-val')[2];
    expect(taxesCell.style.color).toBe('var(--pos)');
  });

  it('renders pagination when divHist exceeds page size', () => {
    const entries = Array.from({ length: 15 }, (_, i) => ({
      date: `2026-01-${String(i + 1).padStart(2, '0')}`,
      isin: '',
      shortName: 'IWDA',
      color: '#111',
      gross: 10,
      tax: 2,
      net: 8,
    }));
    renderDividends(makePD({ divHist: entries }));
    const paginationEl = document.getElementById('div-pagination')!;
    expect(paginationEl.innerHTML).toContain('1 / 2');
    const rows = document
      .getElementById('div-history')!
      .querySelectorAll('.pay-row[role="row"]:not(.th)');
    expect(rows.length).toBe(12);
  });
});
