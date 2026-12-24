import type { Snapshot, Account, Transaction } from '../types';
import { TxType } from '../types';
import { fmtMon, plural, snapTotal } from '../utils';
import { allInvestmentAccountsValue, sumSnapshotValues } from './accounts';
import { accountPositionValues } from './snapshotPositions';
import { toBase } from '../fx';
import { shiftMonth } from './monthCalendar';

interface XirrCashFlow {
  date: string;
  amount: number;
}

/** Compound annual growth rate. Null under 12 months or for a non-positive start or negative end. */
export function cagr(first: number, last: number, months: number): number | null {
  if (months < 12 || first <= 0 || last < 0) return null;
  return Math.pow(last / first, 12 / months) - 1;
}

export function twrFromMonthlyReturns(monthlyReturns: MonthlyReturnPoint[]): number | null {
  if (monthlyReturns.length === 0) return null;
  return monthlyReturns.reduce((growth, point) => growth * (1 + point.return), 1) - 1;
}

/**
 * Find the snapshot nearest to 12 months before the latest snapshot.
 * Returns null when fewer than 13 snapshots' months of history exist.
 */
export function findYoYSnapshot(snaps: Snapshot[]): { snap: Snapshot; total: number } | null {
  if (snaps.length < 2) return null;

  const latest = snaps[snaps.length - 1];
  const latestIdx = _yearMonthToIndex(latest.date);
  if (latestIdx === null) return null;

  const targetVal = latestIdx - 12;

  // Need at least 12 months of history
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

/** Contributed-versus-market split per snapshot pair; pairs without a primary balance are skipped. */
export interface MonthlyGrowthPoint {
  month: string; // YYYY-MM, the later snapshot's date
  contributed: number;
  market: number;
  total: number; // contributed + market, i.e. the raw snapshot-to-snapshot delta
  /** Calendar months the split covers. */
  months: number;
}

/** One month of return data, including portfolio value at the start of that month. */
interface MonthlyReturnPoint {
  date: string;
  startValue: number;
  return: number;
}

export interface InvestmentReturnPoint extends MonthlyReturnPoint {
  endValue: number;
  externalFlow: number;
  /** Calendar months this return covers: more than one when months in between are missing. */
  months: number;
  basis: FlowBasis;
}

export interface MonthlyStep extends MonthlyReturnPoint {
  /** Estimated: this month has no value of its own. */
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

/** What a period counted as money into or out of the investments. */
type FlowBasis = 'trades' | 'deposits' | 'deposits-and-transfers';

interface FlowOptions {
  /** Investment account whose recorded value also holds the broker's cash. */
  combinedAccount?: string;
}

/** Money a transaction moved into (positive) or out of the investments. */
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

/**
 * True when every investment account's value in the snapshot is made of holdings that have
 * recorded purchases, so trades show what went in and out. Cash in the account breaks the match.
 */
function holdsOnlyTradedSecurities(
  snap: Snapshot,
  accounts: Account[],
  bought: Set<string>,
): boolean {
  return accounts
    .filter((account) => (account.moneyType || '').toLowerCase() === 'investment')
    .every((account) => {
      const value = sumSnapshotValues(snap, [account]);
      if (!value) return true;
      const positions = Object.entries(accountPositionValues(snap, account.id || account.key!));
      const held = positions.reduce((total, [, v]) => total + v, 0);
      return (
        positions.length > 0 &&
        Math.abs(held - value) <= 1 &&
        positions.every(([isin, v]) => v === 0 || bought.has(isin))
      );
    });
}

/**
 * True when returns are calculated but no deposit or withdrawal was ever recorded while
 * purchases exist: purchases then count as performance, so TWR and IRR can be overstated.
 */
export function lacksExternalFlows(perf: InvestmentPerformanceData, txs: Transaction[]): boolean {
  return (
    perf.monthlyReturns.length > 0 &&
    perf.externalCashFlows.length === 0 &&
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
  type Point = { month: string; value: number; traded: boolean };
  const periods: Array<{ start: Point; end: Point }> = [];
  let prev: Point | null = null;

  for (const snap of snaps) {
    const month = monthKey(snap.date);
    const value = allInvestmentAccountsValue(snap, accounts);
    if (!month || value === null) continue;
    const point = { month, value, traded: holdsOnlyTradedSecurities(snap, accounts, bought) };
    if (prev && monthsBetween(prev.month, month) > 0) periods.push({ start: prev, end: point });
    prev = point;
  }

  // Periods that start empty have no return, but their money still needs a basis.
  const basisByMonth = new Map<string, FlowBasis>();
  for (const { start, end } of periods) {
    const basis: FlowBasis = start.traded && end.traded ? 'trades' : cashBasis;
    for (let back = monthsBetween(start.month, end.month) - 1; back >= 0; back--)
      basisByMonth.set(shiftMonth(end.month, -back), basis);
  }
  const { monthlyExternalFlows, externalCashFlows } = normalizeExternalCashFlows(
    txs,
    (month) => basisByMonth.get(month) ?? cashBasis,
  );

  const measured = periods.filter(({ start }) => start.value > 0);
  const monthlyReturns = measured.map(({ start, end }): InvestmentReturnPoint => {
    const from = Date.parse(monthEndDate(start.month)!);
    const to = Date.parse(monthEndDate(end.month)!);
    // Netted per day, so a dividend reinvested at once adds nothing.
    const byDate = new Map<string, number>();
    for (const flow of externalCashFlows) {
      if (flow.month <= start.month || flow.month > end.month) continue;
      byDate.set(flow.date, (byDate.get(flow.date) || 0) + flow.portfolioFlow);
    }
    // A later purchase first reuses what was taken out, so switching funds adds no money.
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
    // Modified Dietz, with money taken out counted at the end so a large sale cannot shrink the
    // base to nothing. Money added beyond the opening value also counts in full, or a late
    // purchase would have its gain measured against the small opening value.
    const invested = start.value + Math.max(addedForTime, added - start.value);
    const externalFlow = added - takenOut;
    const gain = end.value - start.value - externalFlow;
    return {
      date: end.month,
      startValue: start.value,
      endValue: end.value,
      externalFlow,
      return: gain / invested,
      months: monthsBetween(start.month, end.month),
      basis: basisByMonth.get(end.month)!,
    };
  });

  const latestInvestmentValue =
    snaps.length > 0 ? allInvestmentAccountsValue(snaps[snaps.length - 1], accounts) : null;

  return {
    monthlyExternalFlows,
    externalCashFlows,
    monthlyReturns,
    latestInvestmentValue,
  };
}

/**
 * Cash flows for the yearly return: the first recorded investment balance counts as the opening
 * investment, then deposits and withdrawals up to the latest balance.
 */
export function irrCashFlows(
  snaps: Snapshot[],
  accounts: Account[],
  perf: InvestmentPerformanceData,
): XirrCashFlow[] {
  const first = snaps.find((snap) => (allInvestmentAccountsValue(snap, accounts) ?? 0) > 0);
  const latest = snaps.at(-1);
  if (!first || !latest || perf.latestInvestmentValue === null) return [];
  const from = monthKey(first.date);
  const to = monthKey(latest.date);
  if (!from || !to || from === to) return [];
  return [
    { date: monthEndDate(first.date)!, amount: -allInvestmentAccountsValue(first, accounts)! },
    ...perf.externalCashFlows
      .filter((flow) => flow.month > from && flow.month <= to)
      .map(({ date, amount }) => ({ date, amount })),
    { date: monthEndDate(latest.date)!, amount: perf.latestInvestmentValue },
  ];
}

/** A warning when returns of accounts with purchases had to use deposits for some months. */
export function mixedBasisNote(returns: InvestmentReturnPoint[], txs: Transaction[]): string {
  const other = returns.filter((r) => r.basis !== 'trades');
  const last = other.at(-1);
  if (!last || !txs.some((tx) => tx.type === TxType.BUY)) return '';
  const more = other.length > 1 ? ` and ${plural(other.length - 1, 'more month')}` : '';
  const which =
    other.length === returns.length ? 'Returns' : `Returns for ${fmtMon(last.date)}${more}`;
  return `${which} use deposits instead of purchases, because month-end values lack position values or include cash. They may be less accurate.`;
}

/** A warning when one month grew more than markets usually do beyond the money recorded as added. */
export function unexplainedJumpNote(returns: InvestmentReturnPoint[]): string {
  const jumps = returns.filter((r) => r.months === 1 && r.return > 0.2);
  const last = jumps.at(-1);
  if (!last) return '';
  const more = jumps.length > 1 ? ` (and ${jumps.length - 1} more)` : '';
  return `Your investments grew more than 20% beyond recorded purchases or deposits in ${fmtMon(last.date)}${more}. If you added money then, record it under Log data, or it counts as return.`;
}

/** One entry per calendar month: a return across missing months is spread evenly over them. */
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

/** Result of annualizedVolatility - scalar plus the per-month return series. */
interface VolatilityResult {
  annualized: number | null;
  monthlyReturns: MonthlyReturnPoint[];
}

/** Annualized sample volatility of monthly returns. The returns feed the heatmap and downside deviation. */
export function annualizedVolatility(snaps: Snapshot[]): VolatilityResult {
  const empty: VolatilityResult = { annualized: null, monthlyReturns: [] };
  if (snaps.length < 3) return empty;
  const monthlyReturns: MonthlyReturnPoint[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const prev = snapTotal(snaps[i - 1]);
    if (prev <= 0) return { annualized: null, monthlyReturns };
    // Skip pairs that span more than one calendar month: the return cannot be
    // attributed to a single month period and would distort volatility estimates.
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

/** One point in the drawdown time series. */
interface DrawdownPoint {
  date: string;
  drawdown: number;
}

/** Result of maxDrawdown - scalar max plus the full per-month series. */
interface DrawdownResult {
  max: number | null;
  series: DrawdownPoint[];
}

/** Largest peak-to-trough decline as a fraction (-0.15). The series feeds the other drawdown helpers and chart. */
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

// New analytics metric functions

/**
 * Total return as a fraction: (current - first) / first.
 * Returns null when first <= 0.
 */
export function totalReturn(first: number, current: number): number | null {
  if (first <= 0) return null;
  return (current - first) / first;
}

/** The snapshot "this year" is measured from: the one closest to the prior December. */
export function ytdBaseline(snaps: Snapshot[]): Snapshot | null {
  if (snaps.length < 2) return null;
  const latest = snaps[snaps.length - 1];
  const latestIdx = _yearMonthToIndex(latest.date);
  if (latestIdx === null) return null;
  const currentYear = parseInt(latest.date.substring(0, 4), 10);
  // Find snapshot closest to Dec of previous year (target: Dec prev year)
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

/** Change from that snapshot to the latest. `null` under 2 snapshots. */
export function ytdReturn(snaps: Snapshot[]): number | null {
  const ytdSnap = ytdBaseline(snaps);
  if (!ytdSnap) return null;
  const latest = snaps[snaps.length - 1];
  const ytdTotal = snapTotal(ytdSnap);
  if (ytdTotal <= 0) return null;
  return (snapTotal(latest) - ytdTotal) / ytdTotal;
}

/** Absolute gain in currency: current portfolio value minus total contributed. */
export function absoluteGain(current: number, totalContributed: number): number {
  return current - totalContributed;
}

/** Mean drawdown over months below the prior peak. Null when the series is empty or never drew down. */
export function avgDrawdown(series: DrawdownPoint[]): number | null {
  if (series.length === 0) return null;
  const underwater = series.filter((pt) => pt.drawdown < 0);
  if (underwater.length === 0) return null;
  return underwater.reduce((s, pt) => s + pt.drawdown, 0) / underwater.length;
}

/**
 * Drawdown duration: maximum number of consecutive months below the prior peak.
 * Returns 0 when the portfolio never drew down.
 */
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

/** Annualized downside deviation against a threshold of 0. Null under 2 return points. */
export function downsideDeviation(monthlyReturns: MonthlyReturnPoint[]): number | null {
  if (monthlyReturns.length < 2) return null;
  const meanSqNeg =
    monthlyReturns.reduce((s, m) => s + Math.min(m.return, 0) ** 2, 0) / monthlyReturns.length;
  return Math.sqrt(meanSqNeg) * Math.sqrt(12);
}

/** Sharpe ratio, (CAGR - riskFreeRate) / volatility, risk-free as a fraction. Null when volatility <= 0. */
export function sharpeRatio(
  cagrVal: number,
  volatility: number,
  riskFreeRate: number,
): number | null {
  if (volatility <= 0) return null;
  return (cagrVal - riskFreeRate) / volatility;
}

/** Sortino ratio, (CAGR - riskFreeRate) / downsideDeviation, risk-free as a fraction. Null when deviation <= 0. */
export function sortinoRatio(
  cagrVal: number,
  downDev: number,
  riskFreeRate: number,
): number | null {
  if (downDev <= 0) return null;
  return (cagrVal - riskFreeRate) / downDev;
}

/**
 * Calmar ratio: CAGR / abs(maxDrawdown).
 * Returns null when maxDrawdown is 0 (no drawdown occurred).
 */
export function calmarRatio(cagrVal: number, maxDD: number): number | null {
  if (maxDD >= 0) return null;
  return cagrVal / Math.abs(maxDD);
}

/** Aggregated dividend/income analytics derived from transactions. */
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

/** Dividend and interest analytics. The portfolio value and cost basis feed the yields. */
export function dividendMetrics(
  transactions: Array<{ type: string; date: string; amount: number }>,
  currentPortfolioValue: number,
  totalCostBasis: number,
): DividendMetrics {
  const incTxs = transactions.filter((t) => t.type === 'DIVIDEND' || t.type === 'INTEREST');
  // Build monthly totals (YYYY-MM key)
  const byMonthMap = new Map<string, number>();
  for (const tx of incTxs) {
    const month = tx.date.substring(0, 7);
    byMonthMap.set(month, (byMonthMap.get(month) || 0) + Math.abs(tx.amount));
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

  // Trailing 12m income, anchored to the latest imported transaction month.
  const trailing12m = monthlyBreakdown
    .filter((m) => {
      const idx = _yearMonthToIndex(m.month);
      return anchorVal !== null && idx !== null && idx >= anchorVal - 11 && idx <= anchorVal;
    })
    .reduce((s, m) => s + m.amount, 0);

  // Yield and yield on cost
  const yieldPct = currentPortfolioValue > 0 ? trailing12m / currentPortfolioValue : null;
  const yieldOnCost = totalCostBasis > 0 ? trailing12m / totalCostBasis : null;

  // YoY growth: trailing 12m income versus the prior trailing 12m window,
  // both anchored to the latest imported transaction month.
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

  // Income growth per year, between full calendar years only. A first year
  // that starts after March, or a last one without December, is left out.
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

/**
 * Calendar-month distance between two YYYY-MM dates.
 * Returns 0 when either date is unparseable.
 */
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

  /** NPV at a given rate. */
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

  // Newton-Raphson (fast path, good initial guess)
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

  // Bisection fallback (robust, slower)
  // Search in (-0.9999, 100), covers from -99.99% to +10000% annual return.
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
