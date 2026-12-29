import { interestTaxEntries } from './interestTax';
import { t } from '../i18n';
import type { Snapshot, Account, Transaction } from '../types';
import { TxType } from '../types';
import { fmtMon, snapTotal } from '../utils';
import { allInvestmentAccountsValue, sumSnapshotValues } from './accounts';
import { accountPositionValues } from './snapshotPositions';
import { toBase } from '../fx';
import { shiftMonth } from './monthCalendar';

interface XirrCashFlow {
  date: string;
  amount: number;
}

export function twrFromMonthlyReturns(monthlyReturns: MonthlyReturnPoint[]): number | null {
  if (monthlyReturns.length === 0) return null;
  return monthlyReturns.reduce((growth, point) => growth * (1 + point.return), 1) - 1;
}

export function findYoYSnapshot(snaps: Snapshot[]): { snap: Snapshot; total: number } | null {
  if (snaps.length < 2) return null;

  const latest = snaps[snaps.length - 1];
  const latestIdx = _yearMonthToIndex(latest.date);
  if (latestIdx === null) return null;

  const targetVal = latestIdx - 12;

  const firstIdx = _yearMonthToIndex(snaps[0].date);
  if (firstIdx === null) return null;
  const span = latestIdx - firstIdx;
  if (span < 12) return null;

  let bestSnap: Snapshot | null = null;
  let bestDist = Infinity;
  for (const sn of snaps) {
    if (sn === latest) continue;
    const val = _yearMonthToIndex(sn.date);
    if (val === null) continue;
    const dist = Math.abs(val - targetVal);
    if (dist < bestDist) {
      bestDist = dist;
      bestSnap = sn;
    }
  }

  if (!bestSnap) return null;
  return { snap: bestSnap, total: snapTotal(bestSnap) };
}

export interface MonthlyGrowthPoint {
  month: string;
  contributed: number;
  market: number;
  total: number;
  months: number;
}

interface MonthlyReturnPoint {
  date: string;
  startValue: number;
  return: number;
}

export interface InvestmentReturnPoint extends MonthlyReturnPoint {
  endValue: number;
  externalFlow: number;
  months: number;
  basis: FlowBasis;
}

export interface MonthlyStep extends MonthlyReturnPoint {
  filled?: boolean;
}

interface NormalizedExternalCashFlow extends XirrCashFlow {
  month: string;
  portfolioFlow: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
}

interface InvestmentPerformanceData {
  monthlyExternalFlows: Record<string, number>;
  externalCashFlows: NormalizedExternalCashFlow[];
  monthlyReturns: InvestmentReturnPoint[];
  latestInvestmentValue: number | null;
  /** Value of the measured assets at the start and end of each period. */
  periods: MeasuredPeriod[];
  /** Accounts with a balance but no holding values, so trade-based months skip them. */
  leftOut: string[];
}

interface MeasuredPeriod {
  startMonth: string;
  endMonth: string;
  startValue: number;
  endValue: number;
  leftOut: string[];
}

function monthKey(date: string): string | null {
  if (!date || date.length < 7) return null;
  const month = date.slice(0, 7);
  return parseYearMonth(month) ? month : null;
}

export function monthEndDate(date: string): string | null {
  const month = monthKey(date);
  if (!month) return null;
  const parsed = parseYearMonth(month);
  if (!parsed) return null;
  const d = new Date(Date.UTC(parsed.year, parsed.month, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

type FlowBasis = 'trades' | 'deposits' | 'deposits-and-transfers';

interface FlowOptions {
  combinedAccount?: string;
}

function investmentFlow(tx: Transaction, basis: FlowBasis): number {
  const inBase = (value: number) => toBase(value || 0, tx.currency, tx.fxRate);
  if (basis === 'trades') {
    if (tx.type === TxType.BUY) return Math.abs(inBase(tx.amount)) + Math.abs(inBase(tx.fee));
    if (tx.type === TxType.SELL)
      return -(Math.abs(inBase(tx.amount)) - Math.abs(inBase(tx.fee)) + inBase(tx.tax));
    return tx.type === TxType.DIVIDEND ? -inBase(tx.amount) : 0;
  }
  if (tx.type === TxType.DEPOSIT) return Math.abs(inBase(tx.amount));
  if (tx.type === TxType.WITHDRAWAL) return -Math.abs(inBase(tx.amount));
  const ownMoney = tx.type === TxType.TRANSFER && tx.source === 'trade_republic';
  return basis === 'deposits-and-transfers' && ownMoney ? inBase(tx.amount) : 0;
}

export function normalizeExternalCashFlows(
  txs: Transaction[],
  basisFor: (month: string) => FlowBasis = () => 'deposits',
): {
  monthlyExternalFlows: Record<string, number>;
  externalCashFlows: NormalizedExternalCashFlow[];
} {
  const monthlyExternalFlows: Record<string, number> = {};
  const externalCashFlows: NormalizedExternalCashFlow[] = [];

  for (const tx of txs) {
    const month = monthKey(tx.date);
    if (!month) continue;
    const portfolioFlow = investmentFlow(tx, basisFor(month));
    if (!isFinite(portfolioFlow) || portfolioFlow === 0) continue;
    monthlyExternalFlows[month] = (monthlyExternalFlows[month] || 0) + portfolioFlow;
    externalCashFlows.push({
      date: tx.date.length >= 10 ? tx.date.slice(0, 10) : monthEndDate(month)!,
      month,
      amount: -portfolioFlow,
      portfolioFlow,
      type: portfolioFlow > 0 ? 'DEPOSIT' : 'WITHDRAWAL',
    });
  }

  externalCashFlows.sort((a, b) => a.date.localeCompare(b.date));
  return { monthlyExternalFlows, externalCashFlows };
}

/** Shares per ISIN after all trades up to and including `month`. */
function sharesHeld(txs: Transaction[], month: string): Map<string, number> {
  const held = new Map<string, number>();
  const trades = txs
    .filter((tx) => tx.isin && tx.date.slice(0, 7) <= month)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const tx of trades) {
    const shares = held.get(tx.isin!) ?? 0;
    if (tx.type === TxType.BUY) held.set(tx.isin!, shares + Math.abs(tx.shares || 0));
    else if (tx.type === TxType.SELL) held.set(tx.isin!, shares - Math.abs(tx.shares || 0));
    else if (tx.type === TxType.SPLIT && tx.shares > 0) held.set(tx.isin!, shares * tx.shares);
  }
  return held;
}

/** Latest traded price of each ISIN traded in `month`. */
function lastPrices(txs: Transaction[], month: string): Map<string, number> {
  const prices = new Map<string, number>();
  const traded = new Set<string>();
  for (const tx of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!tx.isin || tx.date.slice(0, 7) > month) continue;
    if (tx.date.startsWith(month) && (tx.type === TxType.BUY || tx.type === TxType.SELL))
      traded.add(tx.isin);
    if (tx.type === TxType.SPLIT && tx.shares > 0) {
      const price = prices.get(tx.isin);
      if (price) prices.set(tx.isin, price / tx.shares);
    } else if ((tx.type === TxType.BUY || tx.type === TxType.SELL) && tx.shares) {
      const price = Math.abs(toBase(tx.amount || 0, tx.currency, tx.fxRate) / tx.shares);
      if (price > 0) prices.set(tx.isin, price);
    }
  }
  return new Map([...prices].filter(([isin]) => traded.has(isin)));
}

/**
 * The month-end value of the holdings, when trades can explain it: everything owned has a
 * value and nothing valued lacks a purchase. Cash and accounts without holding values are
 * outside it. `null` means the month has to be measured by deposits.
 */
function tradedValue(
  snap: Snapshot,
  month: string,
  accounts: Account[],
  txs: Transaction[],
  bought: Set<string>,
  lastValued: Map<string, { month: string; isins: string[] }>,
): { value: number; leftOut: string[] } | null {
  const valued = new Map<string, number>();
  const leftOut: string[] = [];
  let value = 0;
  for (const account of accounts) {
    if ((account.moneyType || '').toLowerCase() !== 'investment') continue;
    const id = account.id || account.key!;
    const positions = Object.entries(accountPositionValues(snap, id));
    if (positions.length === 0) {
      if (sumSnapshotValues(snap, [account])) {
        // Values that come back later, or vanish with no sale, are a gap in the data.
        const last = lastValued.get(id);
        const sold = (isin: string) =>
          txs.some((tx) => {
            const m = tx.date.slice(0, 7);
            return tx.type === TxType.SELL && tx.isin === isin && m > last!.month && m <= month;
          });
        if (last && (last.month > month || !last.isins.every(sold))) return null;
        leftOut.push(account.label);
      }
      continue;
    }
    for (const [isin, v] of positions) {
      if (v !== 0 && !bought.has(isin)) return null;
      valued.set(isin, (valued.get(isin) ?? 0) + v);
      value += v;
    }
  }
  if (valued.size === 0 && leftOut.length > 0) return null;
  const prices = leftOut.length ? lastPrices(txs, month) : null;
  for (const [isin, shares] of sharesHeld(txs, month)) {
    // Smaller leftovers are rounding, not a holding.
    if (shares <= 0.001) continue;
    if (!valued.has(isin)) return null;
    // Values far below the shares held mean some sit in an account that was left out.
    // Only checked in trade months, where the price is current and money moves.
    const price = prices?.get(isin);
    if (price && valued.get(isin)! < 0.6 * shares * price) return null;
  }
  return { value, leftOut };
}

/** Without deposits, purchases count as performance and overstate TWR/IRR. */
export function lacksExternalFlows(perf: InvestmentPerformanceData, txs: Transaction[]): boolean {
  return (
    perf.monthlyReturns.length > 0 &&
    perf.externalCashFlows.length === 0 &&
    // Holdings bought once and simply held need no further money in.
    perf.monthlyReturns.some((r) => r.basis !== 'trades') &&
    txs.some((tx) => tx.type === TxType.BUY)
  );
}

export function buildInvestmentPerformanceData(
  snaps: Snapshot[],
  txs: Transaction[],
  accounts: Account[],
  { combinedAccount }: FlowOptions = {},
): InvestmentPerformanceData {
  const bought = new Set(txs.filter((tx) => tx.type === TxType.BUY).map((tx) => tx.isin));
  const cashBasis: FlowBasis = accounts.some((a) => (a.id || a.key) === combinedAccount)
    ? 'deposits-and-transfers'
    : 'deposits';
  type Point = { month: string; value: number; traded: ReturnType<typeof tradedValue> };
  const pairs: Array<{ start: Point; end: Point }> = [];
  const lastValued = new Map<string, { month: string; isins: string[] }>();
  for (const snap of snaps)
    for (const { id, key } of accounts) {
      const isins = Object.keys(accountPositionValues(snap, id || key!));
      if (isins.length) lastValued.set(id || key!, { month: snap.date.slice(0, 7), isins });
    }
  let prev: Point | null = null;

  for (const snap of snaps) {
    const month = monthKey(snap.date);
    const value = allInvestmentAccountsValue(snap, accounts);
    if (!month || value === null) continue;
    const measured = tradedValue(snap, month, accounts, txs, bought, lastValued);
    // Holdings worth nothing beside a cash balance leave the balance as the measure.
    const traded = measured && measured.value === 0 && value > 0 ? null : measured;
    const point = { month, value, traded };
    if (prev && monthsBetween(prev.month, month) > 0) pairs.push({ start: prev, end: point });
    prev = point;
  }

  const leftOut = new Set<string>();
  const periods = pairs.map(({ start, end }) => {
    const trades = start.traded && end.traded;
    const skipped = trades ? [...new Set([...start.traded!.leftOut, ...end.traded!.leftOut])] : [];
    skipped.forEach((a) => leftOut.add(a));
    return {
      basis: (trades ? 'trades' : cashBasis) as FlowBasis,
      startMonth: start.month,
      endMonth: end.month,
      startValue: trades ? start.traded!.value : start.value,
      endValue: trades ? end.traded!.value : end.value,
      leftOut: skipped,
    };
  });

  const basisByMonth = new Map<string, FlowBasis>();
  for (const { basis, startMonth, endMonth } of periods) {
    for (let back = monthsBetween(startMonth, endMonth) - 1; back >= 0; back--)
      basisByMonth.set(shiftMonth(endMonth, -back), basis);
  }
  const { monthlyExternalFlows, externalCashFlows } = normalizeExternalCashFlows(
    txs,
    (month) => basisByMonth.get(month) ?? cashBasis,
  );

  const measured = periods.filter(({ startValue }) => startValue > 0);
  const monthlyReturns = measured.map((period): InvestmentReturnPoint => {
    const { startMonth, endMonth, startValue, endValue } = period;
    const from = Date.parse(monthEndDate(startMonth)!);
    const to = Date.parse(monthEndDate(endMonth)!);
    // Netted per day, so reinvested dividends add nothing.
    const byDate = new Map<string, number>();
    for (const flow of externalCashFlows) {
      if (flow.month <= startMonth || flow.month > endMonth) continue;
      byDate.set(flow.date, (byDate.get(flow.date) || 0) + flow.portfolioFlow);
    }
    // Reusing sale proceeds adds no new money.
    let added = 0;
    let takenOut = 0;
    let addedForTime = 0;
    for (const [date, amount] of byDate) {
      const reused = amount > 0 ? Math.min(takenOut, amount) : 0;
      if (amount < 0) takenOut -= amount;
      else {
        takenOut -= reused;
        added += amount - reused;
        addedForTime += ((amount - reused) * (to - Date.parse(date))) / (to - from);
      }
    }
    // Modified Dietz, weighted so large sales or late buys cannot distort the base.
    const invested = startValue + Math.max(addedForTime, added - startValue);
    const externalFlow = added - takenOut;
    const gain = endValue - startValue - externalFlow;
    return {
      date: endMonth,
      startValue,
      endValue,
      externalFlow,
      return: gain / invested,
      months: monthsBetween(startMonth, endMonth),
      basis: period.basis,
    };
  });

  const latestInvestmentValue =
    snaps.length > 0 ? allInvestmentAccountsValue(snaps[snaps.length - 1], accounts) : null;

  return {
    monthlyExternalFlows,
    externalCashFlows,
    monthlyReturns,
    latestInvestmentValue,
    periods,
    leftOut: [...leftOut],
  };
}

/**
 * Where one period ends on a different value than the next starts on (the measure changed),
 * the difference counts as money moved in or out, not as performance.
 */
export function measureShifts(
  periods: Array<{ endMonth: string; startValue: number; endValue: number }>,
): XirrCashFlow[] {
  return periods.slice(1).flatMap((next, i) => {
    const amount = periods[i].endValue - next.startValue;
    const date = monthEndDate(periods[i].endMonth)!;
    return Math.abs(amount) < 0.005 ? [] : [{ date, amount }];
  });
}

export function irrCashFlows(perf: InvestmentPerformanceData): XirrCashFlow[] {
  const from = perf.periods.findIndex((p) => p.startValue > 0);
  if (from < 0 || perf.latestInvestmentValue === null) return [];
  const periods = perf.periods.slice(from);
  const first = periods[0];
  const last = periods.at(-1)!;
  return [
    { date: monthEndDate(first.startMonth)!, amount: -first.startValue },
    ...perf.externalCashFlows
      .filter((flow) => flow.month > first.startMonth && flow.month <= last.endMonth)
      .map(({ date, amount }) => ({ date, amount })),
    ...measureShifts(periods),
    { date: monthEndDate(last.endMonth)!, amount: last.endValue },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export function mixedBasisNote(returns: InvestmentReturnPoint[], txs: Transaction[]): string {
  const other = returns.filter((r) => r.basis !== 'trades');
  const last = other.at(-1);
  if (!last || !txs.some((tx) => tx.type === TxType.BUY)) return '';
  return other.length === returns.length
    ? t.analytics.mixedBasisAll
    : t.analytics.mixedBasis(fmtMon(last.date), other.length - 1);
}

export function unexplainedJumpNote(returns: InvestmentReturnPoint[]): string {
  const jumps = returns.filter((r) => r.months === 1 && r.return > 0.2);
  const last = jumps.at(-1);
  if (!last) return '';
  return t.analytics.jump(fmtMon(last.date), jumps.length - 1);
}

export function toMonthlySteps(points: InvestmentReturnPoint[]): MonthlyStep[] {
  return points.flatMap(({ date, startValue, return: total, months }) => {
    const even = total > -1 ? Math.pow(1 + total, 1 / months) - 1 : null;
    return Array.from({ length: months }, (_, i) => ({
      date: shiftMonth(date, i + 1 - months),
      startValue,
      return: even ?? (i === months - 1 ? total : 0),
      ...(i < months - 1 && { filled: true }),
    }));
  });
}

interface VolatilityResult {
  annualized: number | null;
  monthlyReturns: MonthlyReturnPoint[];
}

export function annualizedVolatility(snaps: Snapshot[]): VolatilityResult {
  const empty: VolatilityResult = { annualized: null, monthlyReturns: [] };
  if (snaps.length < 3) return empty;
  const monthlyReturns: MonthlyReturnPoint[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const prev = snapTotal(snaps[i - 1]);
    if (prev <= 0) return { annualized: null, monthlyReturns };
    // Multi-month returns would distort volatility.
    if (monthsBetween(snaps[i - 1].date, snaps[i].date) > 1) continue;
    monthlyReturns.push({
      date: snaps[i].date,
      startValue: prev,
      return: snapTotal(snaps[i]) / prev - 1,
    });
  }
  if (monthlyReturns.length < 2) return { annualized: null, monthlyReturns };
  const returns = monthlyReturns.map((m) => m.return);
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
  return { annualized: Math.sqrt(variance) * Math.sqrt(12), monthlyReturns };
}

export function annualizedVolatilityFromMonthlyReturns(
  monthlyReturns: MonthlyReturnPoint[],
): VolatilityResult {
  if (monthlyReturns.length < 2) return { annualized: null, monthlyReturns };
  const returns = monthlyReturns.map((m) => m.return);
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
  return { annualized: Math.sqrt(variance) * Math.sqrt(12), monthlyReturns };
}

interface DrawdownPoint {
  date: string;
  drawdown: number;
}

interface DrawdownResult {
  max: number | null;
  series: DrawdownPoint[];
}

export function maxDrawdown(snaps: Snapshot[]): DrawdownResult {
  if (snaps.length < 2) return { max: null, series: [] };
  let peak = snapTotal(snaps[0]);
  let maxDD = 0;
  const series: DrawdownPoint[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const val = snapTotal(snaps[i]);
    if (val > peak) peak = val;
    const dd = peak > 0 ? (val - peak) / peak : 0;
    series.push({ date: snaps[i].date, drawdown: dd });
    if (dd < maxDD) maxDD = dd;
  }
  return { max: maxDD, series };
}

export function drawdownFromMonthlyReturns(monthlyReturns: MonthlyReturnPoint[]): DrawdownResult {
  if (monthlyReturns.length === 0) return { max: null, series: [] };
  let wealth = 1;
  let peak = 1;
  let maxDD = 0;
  const series: DrawdownPoint[] = [];
  for (const point of monthlyReturns) {
    wealth *= 1 + point.return;
    if (wealth > peak) peak = wealth;
    const drawdown = peak > 0 ? wealth / peak - 1 : 0;
    series.push({ date: point.date, drawdown });
    if (drawdown < maxDD) maxDD = drawdown;
  }
  return { max: maxDD, series };
}

export function annualizedReturnFromMonthlyReturns(
  monthlyReturns: MonthlyReturnPoint[],
): number | null {
  if (monthlyReturns.length === 0) return null;
  const growth = monthlyReturns.reduce((acc, point) => acc * (1 + point.return), 1);
  if (!isFinite(growth) || growth < 0) return null;
  return Math.pow(growth, 12 / monthlyReturns.length) - 1;
}

export function annualReturnsFromMonthlyReturns(
  monthlyReturns: (MonthlyReturnPoint & { months?: number })[],
): { year: number; return: number; isPartial: boolean; monthsCount: number }[] {
  if (monthlyReturns.length === 0) return [];
  const byYear = new Map<number, typeof monthlyReturns>();
  for (const point of monthlyReturns) {
    const parsed = parseYearMonth(point.date);
    if (!parsed) continue;
    if (!byYear.has(parsed.year)) byYear.set(parsed.year, []);
    byYear.get(parsed.year)!.push(point);
  }
  return Array.from(byYear.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, points]) => {
      const monthsCount = points.reduce(
        (sum, p) => sum + Math.min(p.months ?? 1, parseYearMonth(p.date)!.month),
        0,
      );
      return {
        year,
        return: points.reduce((acc, point) => acc * (1 + point.return), 1) - 1,
        isPartial: monthsCount < 12,
        monthsCount,
      };
    });
}

export function rollingAnnualizedReturnFromMonthlyReturns(
  monthlyReturns: MonthlyReturnPoint[],
  windowMonths: number,
): { month: string; cagr: number }[] {
  if (monthlyReturns.length < windowMonths) return [];
  const result: { month: string; cagr: number }[] = [];
  for (let i = windowMonths - 1; i < monthlyReturns.length; i++) {
    const window = monthlyReturns.slice(i - windowMonths + 1, i + 1);
    const annualized = annualizedReturnFromMonthlyReturns(window);
    if (annualized !== null) {
      result.push({ month: monthlyReturns[i].date, cagr: annualized });
    }
  }
  return result;
}

export function ytdBaseline(snaps: Snapshot[]): Snapshot | null {
  if (snaps.length < 2) return null;
  const latest = snaps[snaps.length - 1];
  const latestIdx = _yearMonthToIndex(latest.date);
  if (latestIdx === null) return null;
  const currentYear = parseInt(latest.date.substring(0, 4), 10);
  const targetVal = _yearMonthToIndex(`${currentYear - 1}-12`)!;
  let ytdSnap: Snapshot | null = null;
  let bestDist = Infinity;
  for (const sn of snaps) {
    if (sn === latest) continue;
    const val = _yearMonthToIndex(sn.date);
    if (val === null) continue;
    if (val >= latestIdx) continue;
    const dist = Math.abs(val - targetVal);
    if (dist < bestDist) {
      bestDist = dist;
      ytdSnap = sn;
    }
  }
  return ytdSnap;
}

export function absoluteGain(current: number, totalContributed: number): number {
  return current - totalContributed;
}

export function avgDrawdown(series: DrawdownPoint[]): number | null {
  if (series.length === 0) return null;
  const underwater = series.filter((pt) => pt.drawdown < 0);
  if (underwater.length === 0) return null;
  return underwater.reduce((s, pt) => s + pt.drawdown, 0) / underwater.length;
}

export function drawdownDuration(series: DrawdownPoint[]): number {
  let maxDur = 0;
  let cur = 0;
  for (const pt of series) {
    if (pt.drawdown < 0) {
      cur++;
      if (cur > maxDur) maxDur = cur;
    } else {
      cur = 0;
    }
  }
  return maxDur;
}

export function downsideDeviation(monthlyReturns: MonthlyReturnPoint[]): number | null {
  if (monthlyReturns.length < 2) return null;
  const meanSqNeg =
    monthlyReturns.reduce((s, m) => s + Math.min(m.return, 0) ** 2, 0) / monthlyReturns.length;
  return Math.sqrt(meanSqNeg) * Math.sqrt(12);
}

export function sharpeRatio(
  cagrVal: number,
  volatility: number,
  riskFreeRate: number,
): number | null {
  if (volatility <= 0) return null;
  return (cagrVal - riskFreeRate) / volatility;
}

export function sortinoRatio(
  cagrVal: number,
  downDev: number,
  riskFreeRate: number,
): number | null {
  if (downDev <= 0) return null;
  return (cagrVal - riskFreeRate) / downDev;
}

export function calmarRatio(cagrVal: number, maxDD: number): number | null {
  if (maxDD >= 0) return null;
  return cagrVal / Math.abs(maxDD);
}

interface DividendMetrics {
  trailing12m: number;
  yieldPct: number | null;
  yieldOnCost: number | null;
  yoyGrowth: number | null;
  monthlyBreakdown: { month: string; amount: number }[];
  dividendCagr: number | null;
  dividendCagrYears: { from: number; to: number } | null;
  asOfMonth: string | null;
}

export function dividendMetrics(
  transactions: Array<{
    type: string;
    date: string;
    amount: number;
    tax?: number;
    isin?: string;
    source?: string;
  }>,
  currentPortfolioValue: number,
  totalCostBasis: number,
): DividendMetrics {
  const interestTaxes = interestTaxEntries(transactions);
  const incTxs = transactions.filter(
    (t) => t.type === 'DIVIDEND' || t.type === 'INTEREST' || interestTaxes.has(t),
  );
  const byMonthMap = new Map<string, number>();
  for (const tx of incTxs) {
    const month = tx.date.substring(0, 7);
    byMonthMap.set(
      month,
      (byMonthMap.get(month) || 0) +
        (interestTaxes.has(tx) ? tx.tax || tx.amount : Math.abs(tx.amount)),
    );
  }
  const monthlyBreakdown = Array.from(byMonthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, amount]) => ({ month, amount }));

  const datedMonths = transactions
    .map((t) => t.date.substring(0, 7))
    .filter((month) => parseYearMonth(month) !== null)
    .sort((a, b) => a.localeCompare(b));
  const asOfMonth = datedMonths[datedMonths.length - 1] || null;
  const anchorVal = asOfMonth ? _yearMonthToIndex(asOfMonth) : null;

  const trailing12m = monthlyBreakdown
    .filter((m) => {
      const idx = _yearMonthToIndex(m.month);
      return anchorVal !== null && idx !== null && idx >= anchorVal - 11 && idx <= anchorVal;
    })
    .reduce((s, m) => s + m.amount, 0);

  const yieldPct = currentPortfolioValue > 0 ? trailing12m / currentPortfolioValue : null;
  const yieldOnCost = totalCostBasis > 0 ? trailing12m / totalCostBasis : null;

  const prior12m =
    anchorVal === null
      ? 0
      : monthlyBreakdown
          .filter((m) => {
            const idx = _yearMonthToIndex(m.month);
            return idx !== null && idx >= anchorVal - 23 && idx <= anchorVal - 12;
          })
          .reduce((s, m) => s + m.amount, 0);
  const yoyGrowth = prior12m > 0 ? (trailing12m - prior12m) / prior12m : null;

  const byYear = new Map<number, number>();
  for (const m of monthlyBreakdown) {
    const year = parseInt(m.month.substring(0, 4), 10);
    byYear.set(year, (byYear.get(year) || 0) + m.amount);
  }
  let dividendCagr: number | null = null;
  let dividendCagrYears: { from: number; to: number } | null = null;
  if (asOfMonth) {
    const start = datedMonths[0];
    const from = Number(start.slice(0, 4)) + (start.slice(5) <= '03' ? 0 : 1);
    const to = Number(asOfMonth.slice(0, 4)) - (asOfMonth.slice(5) === '12' ? 0 : 1);
    const firstAnnual = byYear.get(from) || 0;
    const lastAnnual = byYear.get(to) || 0;
    if (to > from && firstAnnual > 0) {
      dividendCagr = Math.pow(lastAnnual / firstAnnual, 1 / (to - from)) - 1;
      dividendCagrYears = { from, to };
    }
  }

  return {
    trailing12m,
    yieldPct,
    yieldOnCost,
    yoyGrowth,
    monthlyBreakdown,
    dividendCagr,
    dividendCagrYears,
    asOfMonth,
  };
}

function parseYearMonth(d: string): { year: number; month: number } | null {
  if (!d) return null;
  const parts = d.split('-');
  if (parts.length < 2) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(month)) return null;
  return { year, month };
}

export function monthsBetween(a: string, b: string): number {
  const da = parseYearMonth(a);
  const db = parseYearMonth(b);
  if (!da || !db) return 0;
  return Math.abs((db.year - da.year) * 12 + (db.month - da.month));
}

function _yearMonthToIndex(d: string): number | null {
  const parsed = parseYearMonth(d);
  if (!parsed) return null;
  return parsed.year * 12 + (parsed.month - 1);
}

function toUtcDay(date: string): number | null {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  const ts = Date.UTC(year, month - 1, day);
  if (!isFinite(ts)) return null;
  return ts / 86_400_000;
}

export function xirr(cashFlows: XirrCashFlow[]): number | null {
  if (cashFlows.length < 2) return null;
  const prepared = cashFlows
    .map((cf) => {
      const day = toUtcDay(cf.date);
      return day === null ? null : { ...cf, day };
    })
    .filter((cf): cf is XirrCashFlow & { day: number } => !!cf)
    .sort((a, b) => a.day - b.day);
  if (prepared.length < 2) return null;
  const hasPositive = prepared.some((cf) => cf.amount > 0);
  const hasNegative = prepared.some((cf) => cf.amount < 0);
  if (!hasPositive || !hasNegative) return null;

  const day0 = prepared[0].day;
  const yearFracs = prepared.map((cf) => ({
    amount: cf.amount,
    years: (cf.day - day0) / 365,
  }));

  function npv(r: number): number | null {
    let f = 0;
    for (const cf of yearFracs) {
      const base = 1 + r;
      if (base <= 0) return null;
      const disc = Math.pow(base, cf.years);
      if (!isFinite(disc)) return null;
      f += cf.amount / disc;
    }
    return isFinite(f) ? f : null;
  }

  function bracketRoot(minRate: number, maxRate: number): [number, number] | null {
    const steps = 512;
    let prevRate = minRate;
    let prevNpv = npv(prevRate);
    for (let i = 1; i <= steps; i++) {
      const rate = minRate + ((maxRate - minRate) * i) / steps;
      const currNpv = npv(rate);
      if (prevNpv !== null && currNpv !== null) {
        if (prevNpv === 0) return [prevRate, prevRate];
        if (currNpv === 0) return [rate, rate];
        if (prevNpv * currNpv < 0) return [prevRate, rate];
      }
      prevRate = rate;
      prevNpv = currNpv;
    }
    return null;
  }

  let rate = 0.1;
  const tol = 1e-6;
  for (let i = 0; i < 100; i++) {
    let f = 0;
    let df = 0;
    for (const cf of yearFracs) {
      const base = 1 + rate;
      if (base <= 0) return null;
      const disc = Math.pow(base, cf.years);
      f += cf.amount / disc;
      df += (-cf.years * cf.amount) / (disc * base);
    }
    if (!isFinite(f) || !isFinite(df) || Math.abs(df) < 1e-12) break;
    const next = rate - f / df;
    if (!isFinite(next)) break;
    if (Math.abs(next - rate) < tol) return next;
    rate = next;
  }

  const bracket = bracketRoot(-0.9999, 100);
  if (!bracket) return null;
  let [lo, hi] = bracket;
  if (lo === hi) return lo;
  let fLo = npv(lo);
  if (fLo === null) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (hi - lo < tol) return mid;
    const fMid = npv(mid);
    if (fMid === null) return null;
    if (fMid === 0) return mid;
    if (fLo * fMid < 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}
