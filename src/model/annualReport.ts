/** Pure functions that build and render the year-end report. */
import { shiftMonth } from './monthCalendar';
import { TxType } from '../types';
import type { Transaction, Snapshot, Holding, Account } from '../types';
import { computeCostBasis } from './costbasis';
import { toBase } from '../fx';
import { ACCOUNT_TYPES } from './accountTypes';
import { aggregatePositionValues } from './snapshotPositions';
import { allInvestmentAccountsValue } from './accounts';
import { buildInvestmentPerformanceData, monthsBetween, xirr } from './insights';
import { formatDay, formatMonth } from '../dateFormat';
import { esc } from '../utils';
import { lang, t } from '../i18n';

type Method = 'avgco' | 'fifo' | 'lifo' | 'hifo';

interface Income {
  gross: number;
  tax: number;
  net: number;
}

interface Sale {
  isin: string;
  proceeds: number;
  cost: number;
  fee: number;
  tax: number;
  gain: number;
}

/**
 * Figures for one calendar year. The running year stops at the month of its latest snapshot.
 * Entries up to the month `after` are left out of the sums, but not out of the cost basis.
 */
function yearFigures(
  year: number,
  transactions: Transaction[],
  snapshots: Snapshot[],
  method: Method,
  after = '',
) {
  const inYear = snapshots.filter((s) => s.date.startsWith(`${year}-`));
  const closing = inYear.at(-1) ?? null;
  const asOf = closing?.date.slice(0, 7) ?? `${year}-12`;
  const running = new Date().toISOString().slice(0, 4) === String(year);
  const cut = running ? asOf : `${year}-12`;
  const txs = transactions.filter(
    (x) => x.date >= `${year}-01` && x.date.slice(0, 7) > after && x.date.slice(0, 7) <= cut,
  );
  const base = (tx: Transaction, v: number) => toBase(v || 0, tx.currency, tx.fxRate);
  const missingRate = txs.filter((x) => (x.currency || 'EUR') !== 'EUR' && !x.fxRate);
  const usable = txs.filter((x) => !missingRate.includes(x));

  const income = (type: string, key: (tx: Transaction) => string) => {
    const out: Record<string, Income> = {};
    for (const tx of usable.filter((x) => x.type === type)) {
      const row = (out[key(tx)] ??= { gross: 0, tax: 0, net: 0 });
      const net = base(tx, tx.amount);
      const tax = -base(tx, tx.tax);
      row.net += net;
      row.tax += tax;
      row.gross += net + tax;
    }
    return out;
  };
  const dividends = income(TxType.DIVIDEND, (tx) => tx.isin);
  const interest = income(TxType.INTEREST, (tx) => tx.source || t.annualReport.unknownSource);
  const total = (rows: Record<string, Income>) =>
    Object.values(rows).reduce(
      (a, r) => ({ gross: a.gross + r.gross, tax: a.tax + r.tax, net: a.net + r.net }),
      { gross: 0, tax: 0, net: 0 },
    );

  // Stored cash-flow sign: negative = paid, positive = refunded. The report shows paid as positive.
  let otherTaxPaid = 0;
  let otherTaxRefund = 0;
  let tradeTax = 0;
  let tradeFees = 0;
  let otherFees = 0;
  let deposits = 0;
  let withdrawals = 0;
  for (const tx of usable) {
    if (tx.type === TxType.TAX) {
      const paid = -base(tx, tx.tax !== 0 ? tx.tax : tx.amount);
      if (paid > 0) otherTaxPaid += paid;
      else otherTaxRefund -= paid;
    } else if (tx.type === TxType.BUY || tx.type === TxType.SELL) {
      tradeTax += -base(tx, tx.tax);
      tradeFees += Math.abs(base(tx, tx.fee));
    } else if (tx.type === TxType.FEE) {
      otherFees += Math.abs(base(tx, tx.amount)) + Math.abs(base(tx, tx.fee));
    } else if (tx.type === TxType.DEPOSIT) deposits += Math.abs(base(tx, tx.amount));
    else if (tx.type === TxType.WITHDRAWAL) withdrawals += Math.abs(base(tx, tx.amount));
  }

  const through = transactions.filter((x) => x.date.slice(0, 7) <= cut);
  const basis = computeCostBasis(through, method);
  const before = computeCostBasis(
    transactions.filter((x) => x.date < `${year}-01`),
    method,
  );
  const sales: Sale[] = [];
  for (const [isin, cb] of Object.entries(basis)) {
    const sells = usable.filter((x) => x.type === TxType.SELL && x.isin === isin);
    if (!sells.length) continue;
    const proceeds = sells.reduce((a, x) => a + Math.abs(base(x, x.amount)), 0);
    const fee = sells.reduce((a, x) => a + Math.abs(base(x, x.fee)), 0);
    const tax = sells.reduce((a, x) => a - base(x, x.tax), 0);
    const gain = cb.realizedPnL - (before[isin]?.realizedPnL ?? 0);
    sales.push({ isin, proceeds, fee, tax, gain, cost: proceeds - fee - gain });
  }

  const div = total(dividends);
  const int = total(interest);
  return {
    closing,
    asOf,
    basis,
    sales,
    dividends,
    interest,
    div,
    int,
    otherTaxPaid,
    otherTaxRefund,
    tradeTax,
    otherFees,
    tradeFees,
    deposits,
    withdrawals,
    missingRate: missingRate.length,
    taxPaid: Math.max(div.tax, 0) + Math.max(int.tax, 0) + Math.max(tradeTax, 0) + otherTaxPaid,
    taxRefund:
      Math.max(-div.tax, 0) + Math.max(-int.tax, 0) + Math.max(-tradeTax, 0) + otherTaxRefund,
    realised: sales.reduce((a, x) => a + x.gain, 0),
  };
}

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export function buildAnnualReport(
  year: number,
  transactions: Transaction[],
  snapshots: Snapshot[],
  holdings: Holding[],
  accounts: Account[],
  method: Method = 'avgco',
  combinedAccount?: string,
) {
  const snaps = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const txs = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const now = yearFigures(year, txs, snaps, method);
  const prior = yearFigures(year - 1, txs, snaps, method);
  const closing = now.closing;
  // The value at the end of the previous December, else the first one inside the year, so the
  // change never includes anything from the year before.
  const december = `${year - 1}-12`;
  const first = snaps.find((s) => s.date.startsWith(`${year}-`));
  const opening =
    snaps.find((s) => s.date.startsWith(december)) ??
    (first && first.date.slice(0, 7) < now.asOf ? first : null);
  const openingMonth = opening?.date.slice(0, 7) ?? null;
  const startMonth = openingMonth ?? december;
  // Entries up to the start are already part of the opening value.
  const bridge = yearFigures(year, txs, snaps, method, startMonth);
  const value = (s: Snapshot | null, a: Account) => (s ? (s[a.id || ''] as number) || 0 : 0);
  const sum = (s: Snapshot | null) => accounts.reduce((n, a) => n + value(s, a), 0);

  const today = new Date().toISOString().slice(0, 7);
  const issues: string[] = [];
  if (!closing) issues.push(t.annualReport.noSnapshot(year));
  if (!opening) issues.push(t.annualReport.noOpening);
  else if (startMonth !== december)
    issues.push(t.annualReport.noDecemberValue(year - 1, formatMonth(startMonth)));
  const yearOver = today > `${year}-12`;
  if (closing && yearOver && now.asOf !== `${year}-12`) issues.push(t.annualReport.noDecember);
  if (now.missingRate) issues.push(t.annualReport.missingRate(now.missingRate));
  const { incomplete, final, yearToDate } = t.annualReport.status;
  const status = issues.length ? incomplete : yearOver ? final : yearToDate;

  const map = Object.fromEntries(holdings.map((h) => [h.isin, h]));
  const name = (isin: string) => map[isin]?.name || isin;
  const values = aggregatePositionValues(closing);
  const holdingRows = Object.entries(now.basis)
    .filter(([, cb]) => cb.shares > 0)
    .map(([isin, cb]) => ({
      isin,
      name: name(isin),
      shares: cb.shares,
      cost: cb.costBasis,
      value: values[isin] ?? null,
    }))
    .sort((a, b) => (b.value ?? b.cost) - (a.value ?? a.cost));

  const known = new Set(ACCOUNT_TYPES.map((type) => type.value));
  const typeOf = (a: Account) => {
    const type = (a.moneyType || '').toLowerCase();
    return known.has(type) ? type : 'cash';
  };
  const types = ACCOUNT_TYPES.map((type) => {
    const list = accounts.filter(
      (a) => typeOf(a) === type.value && (value(opening, a) !== 0 || value(closing, a) !== 0),
    );
    return {
      label: type.label,
      accounts: list.map((a) => ({
        label: a.label,
        opening: opening ? value(opening, a) : null,
        closing: closing ? value(closing, a) : null,
      })),
      opening: opening ? list.reduce((n, a) => n + value(opening, a), 0) : null,
      closing: closing ? list.reduce((n, a) => n + value(closing, a), 0) : null,
    };
  }).filter((g) => g.accounts.length);

  const openingTotal = opening ? sum(opening) : null;
  const closingTotal = closing ? sum(closing) : null;
  const change =
    openingTotal !== null && closingTotal !== null ? closingTotal - openingTotal : null;
  const income = bridge.div.net + bridge.int.net;
  const otherTax = bridge.otherTaxPaid - bridge.otherTaxRefund;

  const perf = buildInvestmentPerformanceData(snaps, txs, accounts, { combinedAccount });
  // Returns cover the same months as the change, or start later when investing did.
  const invested = snaps.find(
    (s) =>
      s.date.slice(0, 7) >= startMonth &&
      s.date.slice(0, 7) <= now.asOf &&
      (allInvestmentAccountsValue(s, accounts) ?? 0) > 0,
  );
  const countFrom = invested?.date.slice(0, 7) ?? startMonth;
  const months = perf.monthlyReturns.filter(
    (m) => m.months === 1 && m.date > countFrom && m.date <= now.asOf,
  );
  const complete =
    months.length > 0 &&
    months.length === monthsBetween(countFrom, now.asOf) &&
    perf.externalCashFlows.length > 0;
  const twr = complete ? months.reduce((g, m) => g * (1 + m.return), 1) - 1 : null;
  let mwr: number | null = null;
  if (complete) {
    const flows = perf.externalCashFlows.filter((f) => f.month > countFrom && f.month <= now.asOf);
    const rate = xirr([
      { date: monthEnd(countFrom), amount: -months[0].startValue },
      ...flows.map((f) => ({ date: f.date, amount: f.amount })),
      { date: monthEnd(now.asOf), amount: months.at(-1)!.endValue },
    ]);
    // Shown for the period, like the time-weighted figure, not annualised.
    const days = (Date.parse(monthEnd(now.asOf)) - Date.parse(monthEnd(countFrom))) / 86_400_000;
    mwr = rate === null ? null : Math.pow(1 + rate, days / 365) - 1;
  }

  // Only trades show what was put in, so only then is the remaining gain a price change.
  // Dividends paid inside those months have their own row.
  let priceChange: number | null = null;
  if (complete && months.every((m) => m.basis === 'trades')) {
    priceChange = 0;
    const lastMeasured = months.at(-1)!.date;
    for (const tx of txs) {
      const month = tx.date.slice(0, 7);
      if (tx.type !== TxType.DIVIDEND || month <= countFrom || month > lastMeasured) continue;
      priceChange -= toBase(tx.amount, tx.currency, tx.fxRate) || 0;
    }
    for (const m of months) priceChange += m.endValue - m.startValue - m.externalFlow;
  }
  const rest =
    change === null ? null : change - (priceChange ?? 0) - income + otherTax + bridge.otherFees;

  // Each month's change counts from the value recorded before it, named when months are missing.
  const monthly = snaps.flatMap((s, i) => {
    if (!s.date.startsWith(`${year}-`)) return [];
    const month = s.date.slice(0, 7);
    // The first month of the year only has a change against the previous December.
    const before = s === first && !opening?.date.startsWith(december) ? undefined : snaps[i - 1];
    const since = before?.date.slice(0, 7);
    return {
      month,
      total: sum(s),
      change: before ? sum(s) - sum(before) : null,
      since: since === shiftMonth(month, -1) ? undefined : since,
    };
  });

  return {
    year,
    generatedAt: new Date().toISOString(),
    method,
    status,
    issues,
    asOf: now.asOf,
    hasClosing: !!closing,
    openingMonth,
    returnsFrom: countFrom,
    bridge,
    openingTotal,
    closingTotal,
    change,
    priceChange,
    income,
    otherTax,
    rest,
    twr,
    mwr,
    types,
    holdings: holdingRows,
    monthly,
    now,
    prior,
    name,
  };
}

type AnnualReport = ReturnType<typeof buildAnnualReport>;

const SHOWN_HOLDINGS = 5;

// HTML render

const amount = (v: number) =>
  (Math.abs(v) < 0.005 ? 0 : v).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const money = (v: number | null) => (v === null ? t.annualReport.notAvailable : amount(v));
const signed = (v: number | null) =>
  v === null ? t.annualReport.notAvailable : `${v > 0.005 ? '+' : ''}${amount(v)}`;
const pct = (v: number | null) =>
  v === null
    ? t.annualReport.notAvailable
    : `${v > 0 ? '+' : ''}${(v * 100).toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;

/** First column is text, the rest are figures. */
function table(headers: string[], rows: string[][], total?: string[], cls = ''): string {
  const row = (cells: string[], kind = '') =>
    `<tr${kind}>${cells.map((c, i) => `<td${i ? ` class="num" data-label="${esc(headers[i])}"` : ''}>${c}</td>`).join('')}</tr>`;
  return `<table class="${cls}"><thead><tr>${headers.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => row(r)).join('')}${total ? row(total, ' class="total"') : ''}</tbody></table>`;
}

const section = (title: string, body: string, note = '') =>
  `<section><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;

/** Light-theme colours for the standalone report; annualReport.test.ts keeps them equal to the light values in tokens.css. */
export const REPORT_PALETTE = {
  bg: '#f7f4ec',
  surface: '#fdfcf8',
  'surface-2': '#f1ede1',
  ink: '#1f2937',
  'ink-2': '#4b5563',
  'ink-3': '#646d7d',
  line: '#e3ddce',
  'line-2': '#cfc8b5',
  brand: '#0b2d4b',
  pos: '#0f6e56',
  neg: '#a32d2d',
} as const;

/** Self-contained print-ready A4 HTML for a report, frozen to the light palette. */
export function renderAnnualReportHtml(report: AnnualReport, currency: string): string {
  const { year, now, prior } = report;
  const text = t.annualReport;
  const december = `${year - 1}-12`;
  const { openingMonth } = report;
  // Set only when the change starts inside the year.
  const lateStart = openingMonth && openingMonth !== december ? formatMonth(openingMonth) : '';
  const returnsSince =
    report.twr !== null && report.returnsFrom !== december ? formatMonth(report.returnsFrom) : '';
  const priceLabel = returnsSince ? text.priceChangesSince(returnsSince) : text.priceChanges;
  const asOf = formatMonth(report.asOf);
  const generated = formatDay(report.generatedAt.slice(0, 10));
  const period = report.hasClosing ? text.period(asOf) : `${year}`;
  const stat = (label: string, value: string, main = false) =>
    `<div class="stat${main ? ' main' : ''}"><span>${label}</span><b>${value}</b></div>`;

  const glance = `<div class="stats">
${stat(text.netWorthAt(report.hasClosing ? asOf : String(year)), money(report.closingTotal), true)}
${stat(lateStart ? text.changeSince(lateStart) : text.change, signed(report.change))}
${report.priceChange === null ? '' : stat(priceLabel, signed(report.priceChange))}
${stat(returnsSince ? text.twrSince(returnsSince) : text.twr, pct(report.twr))}
${stat(returnsSince ? text.mwrSince(returnsSince) : text.mwr, pct(report.mwr))}
</div>`;

  const bridge = table(
    [text.step, currency],
    [
      [
        lateStart ? text.openingNetWorthAt(lateStart) : text.openingNetWorth,
        money(report.openingTotal),
      ],
      ...(report.priceChange === null ? [] : [[priceLabel, signed(report.priceChange)]]),
      [text.dividendsNet, signed(report.bridge.div.net)],
      [text.interestNet, signed(report.bridge.int.net)],
      [text.taxEntries, signed(-report.otherTax)],
      [text.separateFees, signed(-report.bridge.otherFees)],
      [report.priceChange === null ? text.restWithPrices : text.rest, signed(report.rest)],
    ],
    [text.closingNetWorth, money(report.closingTotal)],
    'plain',
  );

  const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : b - a);
  const share = (v: number | null, total: number | null) =>
    v === null || !total
      ? text.notAvailable
      : `${((v / total) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;
  const held = report.holdings.reduce((n, h) => n + (h.value ?? 0), 0);
  const incomeRows = [
    ...Object.entries(now.dividends).map(([isin, d]) => [esc(report.name(isin)), d]),
    ...Object.entries(now.interest).map(([src, d]) => [text.interestFrom(esc(src)), d]),
  ] as [string, Income][];
  // Two-line rows: text on the left, figures on the right. Same data as the wide tables.
  const list = (rows: [string, string, string, string][]) =>
    `<div class="list">${rows.map(([a, b, c, d]) => `<div class="item"><div><b>${a}</b><span>${b}</span></div><div class="num"><b>${c}</b><span>${d}</span></div></div>`).join('')}</div>`;
  const more = (summary: string, body: string) =>
    `<details><summary>${summary}</summary>${body}</details>`;

  const accountCount = report.types.reduce((n, g) => n + g.accounts.length, 0);
  const typeRow = (g: (typeof report.types)[number]) => [
    `<b>${esc(g.label)}</b><span class="sub">${text.shareWas(share(g.closing, report.closingTotal), share(g.opening, report.openingTotal))}</span>`,
    money(g.opening),
    money(g.closing),
    signed(diff(g.opening, g.closing)),
  ];
  const accountHead = [
    text.account,
    lateStart ? text.openingAt(lateStart) : text.opening,
    text.closing,
    text.change,
  ];
  const allAccounts = table(
    accountHead,
    report.types.flatMap((g) => [
      typeRow(g),
      ...g.accounts.map((a) => [
        `<span class="indent">${esc(a.label)}</span>`,
        money(a.opening),
        money(a.closing),
        signed(diff(a.opening, a.closing)),
      ]),
    ]),
  );
  const accounts =
    table(accountHead, report.types.map(typeRow)) +
    more(text.allAccounts(accountCount), allAccounts);

  const holdingItem = (h: (typeof report.holdings)[number]): [string, string, string, string] => [
    esc(h.name),
    text.holdingLine(
      esc(h.isin),
      h.shares.toLocaleString('de-DE', { maximumFractionDigits: 4 }),
      money(h.cost),
    ),
    money(h.value),
    `${signed(h.value === null ? null : h.value - h.cost)} · ${share(h.value, held)}`,
  ];
  const holdingTotal = `<div class="item total"><div><b>${text.holdingCount(report.holdings.length)}</b><span>${text.cost(money(report.holdings.reduce((n, h) => n + h.cost, 0)))}</span></div><div class="num"><b>${money(held || null)}</b><span>${signed(held ? report.holdings.reduce((n, h) => n + (h.value === null ? 0 : h.value - h.cost), 0) : null)}</span></div></div>`;
  const shown = report.holdings.slice(0, SHOWN_HOLDINGS);
  const folded = report.holdings.slice(SHOWN_HOLDINGS);
  const holdings = report.holdings.length
    ? list(shown.map(holdingItem)) +
      (folded.length ? more(text.moreHoldings(folded.length), list(folded.map(holdingItem))) : '') +
      holdingTotal
    : `<p class="note">${text.noHoldings}</p>`;

  const sales = now.sales.length
    ? list(
        now.sales.map((x) => [
          esc(report.name(x.isin)),
          text.saleLine(esc(x.isin), money(x.proceeds), money(x.cost), money(x.fee), money(x.tax)),
          signed(x.gain),
          '',
        ]),
      )
    : `<p class="note">${text.noSales}</p>`;

  const incomeTotals = table(
    [text.totals, text.gross, text.tax, text.net, text.netYear(year - 1)],
    [
      [
        text.dividends,
        money(now.div.gross),
        money(now.div.tax),
        money(now.div.net),
        money(prior.div.net),
      ],
      [
        text.interest,
        money(now.int.gross),
        money(now.int.tax),
        money(now.int.net),
        money(prior.int.net),
      ],
      [text.realised, '', '', signed(now.realised), signed(prior.realised)],
    ],
  );
  const income =
    incomeTotals +
    (incomeRows.length
      ? more(
          text.bySource(incomeRows.length),
          table(
            [text.source, text.gross, text.tax, text.net],
            incomeRows.map(([label, d]) => [label, money(d.gross), money(d.tax), money(d.net)]),
          ),
        )
      : '');

  const costs = table(
    [text.item, text.paid, text.refunded],
    (
      [
        [text.taxOnDividends, Math.max(now.div.tax, 0), Math.max(-now.div.tax, 0)],
        [text.taxOnInterest, Math.max(now.int.tax, 0), Math.max(-now.int.tax, 0)],
        [text.taxOnTrades, Math.max(now.tradeTax, 0), Math.max(-now.tradeTax, 0)],
        [text.taxEntries, now.otherTaxPaid, now.otherTaxRefund],
        [text.feesOnTrades, now.tradeFees, 0],
        [text.separateFees, now.otherFees, 0],
      ] as [string, number, number][]
    )
      .filter(([, paid, back]) => paid || back)
      .map(([label, paid, back]) => [label, money(paid), money(back)]),
    [text.total, money(now.taxPaid + now.tradeFees + now.otherFees), money(now.taxRefund)],
  );
  const tone = (v: number) => (v > 0.005 ? 'pos' : v < -0.005 ? 'neg' : '');
  const summary =
    openingMonth && report.hasClosing
      ? `<div class="stats three">${stat(text.startAt(formatMonth(openingMonth)), money(report.openingTotal))}${stat(
          lateStart ? text.changeSince(lateStart) : text.changeIn(year),
          `<i class="${tone(report.change!)}">${signed(report.change)}</i>`,
        )}${stat(text.endAt(formatMonth(report.asOf)), money(report.closingTotal))}</div>`
      : '';
  // All twelve months, so a month without a recorded value shows as a gap.
  const tiles = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(`${year}-01`, i);
    const name = `<span>${formatMonth(key).split(' ')[0]}</span>`;
    const m = report.monthly.find((x) => x.month === key);
    if (!m) return `<div>${name}</div>`;
    const since = m.since ? `<span>${text.since(formatMonth(m.since))}</span>` : '';
    const change =
      m.change === null
        ? ''
        : `<span><i class="${tone(m.change)}">${signed(m.change)}</i>${since}</span>`;
    return `<div>${name}<b>${money(m.total)}</b>${change}</div>`;
  });
  const months = `${summary}<div class="months">${tiles.join('')}</div>`;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text.title(year)}</title>
<style>
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root {
${Object.entries(REPORT_PALETTE)
  .map(([k, v]) => `  --${k}: ${v};`)
  .join('\n')}
}
@page { size: A4 portrait; margin: 16mm 14mm; @bottom-right { content: counter(page) ' / ' counter(pages); font-size: 8pt; } }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 10pt; line-height: 1.45; color: var(--ink); }
header { border-bottom: 2px solid var(--ink); padding-bottom: .6rem; }
h1 { font-size: 18pt; letter-spacing: -.3px; }
.meta, .note, .sub { font-size: 8pt; color: var(--ink-3); }
.badge { display: inline-block; border: 1px solid var(--line-2); border-radius: 4px; padding: 0 6px; margin-right: 6px; color: var(--ink); font-weight: 600; }
section { margin-top: 1.4rem; }
h2 { font-size: 9.5pt; text-transform: uppercase; letter-spacing: .5px; color: var(--brand); border-bottom: 1px solid var(--line-2); padding-bottom: .3rem; margin-bottom: .6rem; break-after: avoid; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 1rem; }
.stats.three { grid-template-columns: repeat(3, 1fr); margin: 0 0 .8rem; }
.pos { color: var(--pos); }
.neg { color: var(--neg); }
i { font-style: normal; }
.stat { display: flex; flex-direction: column; justify-content: space-between; border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; }
.stat.main { grid-column: 1 / -1; }
.stat span { display: block; font-size: 8pt; color: var(--ink-3); }
.stat b { font-size: 12pt; font-variant-numeric: tabular-nums; }
.stat.main b { font-size: 22pt; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: .6rem; }
th { text-align: left; color: var(--ink-2); border-bottom: 1px solid var(--line-2); padding: 4px 6px; }
td { padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
tr { break-inside: avoid; }
tr.total td { font-weight: 700; border-top: 1px solid var(--ink-3); }
.sub { display: block; }
.indent { padding-left: 10px; }
footer { margin-top: 1.6rem; border-top: 1px solid var(--line); padding-top: .6rem; font-size: 7.5pt; color: var(--ink-3); }
.list { font-size: 8.5pt; }
.item { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; border-bottom: 1px solid var(--line); break-inside: avoid; }
.item div { min-width: 0; }
.item b { display: block; font-weight: 500; }
.item span, .months span { font-size: 7.5pt; color: var(--ink-3); }
.item .num { text-align: right; }
.item.total { border-top: 1px solid var(--ink-3); }
.item.total b { font-weight: 700; }
.months { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px 12px; font-size: 8.5pt; font-variant-numeric: tabular-nums; }
.months div { border-bottom: 1px solid var(--line); min-height: 4.6em; }
.months b, .months span { display: block; }
.months b { font-weight: 500; }
summary { cursor: pointer; color: var(--brand); font-weight: 600; font-size: 8.5pt; padding: 8px 0; }
@media print { details::details-content { content-visibility: visible; } }
@media screen {
  body { max-width: 210mm; margin: 0 auto; padding: 24px 28px; background: var(--surface); }
}
@media screen and (max-width: 600px) {
  body { padding: 16px; }
  .months { grid-template-columns: repeat(3, 1fr); }
  .stats { grid-template-columns: repeat(2, 1fr); }
  th, td { padding: 4px 3px; }
  table { font-size: 8pt; }
}
</style>
</head>
<body>
<header>
  <h1>${text.title(year)}</h1>
  <p class="meta"><span class="badge">${report.status}</span>${period} · ${text.amountsIn(currency)} · ${text.generated(generated)}</p>
  ${report.issues.length ? `<p class="meta">${esc(text.incompleteBecause(report.issues.join('; ')))}</p>` : ''}
</header>
${glance}
${section(text.bridgeSection, bridge)}
${section(text.accountsSection, accounts)}
${section(report.hasClosing ? text.holdingsSectionAt(asOf) : text.holdingsSection, holdings)}
${section(text.salesSection, sales)}
${section(text.incomeSection, income)}
${section(text.costSection, costs)}
${report.monthly.length ? section(text.monthSection, months) : ''}
<footer>${text.footerMethod(text.method[report.method])}${report.priceChange === null ? ` ${text.footerPrices}` : ''} ${text.footerDisclaimer}</footer>
<script>addEventListener('beforeprint',()=>document.querySelectorAll('details').forEach(d=>d.open=true));</script>
</body>
</html>`;
}
