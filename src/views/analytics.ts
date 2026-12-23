import { DEFAULT_ITEM_COLOR } from '../colors';
import { allocationGroup, type AllocationDim } from '../model/allocation';
import { renderReturns } from './returns';
import { valuedPositions } from './portfolio';
import { aggregatePositionValues } from '../model/snapshotPositions';
import { shiftMonth, monthRange, missingMonths } from '../model/monthCalendar';
import { holdingColor, fmtFixed, plural, missingMonthsNote } from '../utils';
import {
  snapTotal,
  fmtEur2,
  fmtMon,
  fmtEurNeg,
  fmtPctNeg,
  fmtEurSigned,
  fmtPctSigned,
  fmtPctVal,
  esc,
  safeColor,
  kpiTile,
  showNote,
  kpiGroup,
} from '../utils';
import {
  cagr,
  findYoYSnapshot,
  twrFromMonthlyReturns,
  xirr,
  irrCashFlows,
  annualizedVolatilityFromMonthlyReturns,
  drawdownFromMonthlyReturns,
  totalReturn,
  ytdReturn,
  ytdBaseline,
  absoluteGain,
  avgDrawdown,
  drawdownDuration,
  downsideDeviation,
  sharpeRatio,
  sortinoRatio,
  calmarRatio,
  rollingAnnualizedReturnFromMonthlyReturns,
  dividendMetrics,
  type MonthlyGrowthPoint,
  type MonthlyStep,
  buildInvestmentPerformanceData,
  toMonthlySteps,
  monthsBetween,
  lacksExternalFlows,
  unexplainedJumpNote,
  annualizedReturnFromMonthlyReturns,
} from '../model/insights';
import { getAccounts, getHoldings, getNumberSetting } from '../store/config';
import { allInvestmentAccountsValue } from '../model/accounts';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import {
  axisTooltip,
  disposeChart,
  drillHint,
  periodView,
  fmtEurCompact,
  fmtPctAxis,
  monthTimeAxis,
  renderChart,
  toRgba,
  gappedLine,
} from './charts';
import { drillToTransactions } from './drill';
import type { Snapshot, PortfolioData, Transaction, Holding } from '../types';

let _lastSnaps: Snapshot[] = [];
let _lastPd: PortfolioData | null = null;

// Allocation panels: account grouping, holding dimension (null = auto) and inactive filter.
let _acctGroupDim: 'acct' | 'country' | 'type' | 'group' = 'acct';
let _holdDim: HoldDim | null = null;
let _holdIncludeInactive = false;

function _getCountrySlices(
  snaps: Snapshot[],
  mode: 'active' | 'all',
): { label: string; value: number; color: string }[] {
  if (snaps.length === 0) return [];
  const s = snaps[snaps.length - 1];
  const accounts = getAccounts();
  const buckets = new Map<string, { value: number; color: string }>();
  for (const a of accounts) {
    const value = (s[a.id || ''] as number) || 0;
    if (value <= 0 && mode === 'active') continue;
    const label = (a.country || '').trim() || 'Unspecified';
    const existing = buckets.get(label);
    if (existing) {
      existing.value += value;
    } else {
      buckets.set(label, { value, color: a.color || DEFAULT_ITEM_COLOR });
    }
  }
  return Array.from(buckets.entries())
    .map(([label, { value, color }]) => ({ label, value, color }))
    .sort((a, b) => b.value - a.value);
}

function _getAccountGroupSlices(
  snaps: Snapshot[],
  mode: 'active' | 'all',
): { label: string; value: number; color: string }[] {
  if (snaps.length === 0) return [];
  const s = snaps[snaps.length - 1];
  const accounts = getAccounts();
  const buckets = new Map<string, { value: number; color: string }>();
  for (const a of accounts) {
    const value = (s[a.id || ''] as number) || 0;
    if (value <= 0 && mode === 'active') continue;
    const label = (a.group || '').trim() || 'Unspecified';
    const existing = buckets.get(label);
    if (existing) {
      existing.value += value;
    } else {
      buckets.set(label, { value, color: a.color || DEFAULT_ITEM_COLOR });
    }
  }
  return Array.from(buckets.entries())
    .map(([label, { value, color }]) => ({ label, value, color }))
    .sort((a, b) => b.value - a.value);
}

// Main render

export function renderAnalytics(
  pd: PortfolioData | null,
  snaps: Snapshot[],
  txs: Transaction[],
  asOfNote = '',
): void {
  _lastSnaps = snaps;
  _lastPd = pd;

  const has = snaps.length > 0;
  document.getElementById('an-empty')!.style.display = has ? 'none' : 'block';
  document.getElementById('an-content')!.style.display = has ? 'block' : 'none';
  if (!has) {
    delete document.getElementById('an-content')!.dataset.rendered;
    return;
  }

  showNote('an-asof-note', asOfNote);
  const missing = missingMonths(snaps.map((s) => s.date)).length;
  showNote(
    'an-gap-warn',
    missing > 0 ? missingMonthsNote(missing, '', 'returns and risk may not be 100% accurate') : '',
  );
  const accounts = getAccounts();
  const holdings = getHoldings();
  const riskFreeRate = getNumberSetting('riskFreeRate', 2) / 100;

  const s = snaps[snaps.length - 1];
  const total = snapTotal(s);
  const firstTotal = snapTotal(snaps[0]);
  const firstDate = snaps[0]?.date || '';
  const latestDate = s.date || '';
  const monthsSpan = monthsBetween(firstDate, latestDate);

  const perfData = buildInvestmentPerformanceData(snaps, txs, accounts);
  const monthlySteps = toMonthlySteps(perfData.monthlyReturns);
  const investmentReturnCount = monthlySteps.length;
  const sufficientInvestmentHistory = investmentReturnCount >= 24;

  // Compute investment-side value once (used for both absolute gain and IRR)
  const latestInvestmentValue =
    perfData.latestInvestmentValue ?? allInvestmentAccountsValue(s, accounts);

  // Level 1 KPIs
  const totalReturnVal = totalReturn(firstTotal, total);
  const absoluteGainVal =
    pd && pd.totalInv > 0 && latestInvestmentValue !== null
      ? absoluteGain(latestInvestmentValue, pd.totalInv)
      : null;
  const positions = valuedPositions(
    Object.values(pd?.etfs ?? {}).filter((e) => !e.exited && e.shares >= 1e-6),
    aggregatePositionValues(s),
  );
  const perPosition = positions.valued.length > 0;
  const gainVal = perPosition ? positions.value - positions.cost : absoluteGainVal;
  const ytdVal = ytdReturn(snaps);
  const cagrVal = cagr(firstTotal, total, monthsSpan);
  const yoyData = findYoYSnapshot(snaps);
  const yoyAbs = yoyData ? total - yoyData.total : null;
  const yoyPct =
    yoyData && yoyData.total > 0 ? ((total - yoyData.total) / yoyData.total) * 100 : null;

  // Level 2 performance KPIs (TWR + IRR)
  const twrVal = twrFromMonthlyReturns(perfData.monthlyReturns);
  const irrVal = xirr(irrCashFlows(snaps, getAccounts(), perfData));

  // Net worth absolute gain (always available once we have 2+ snapshots)
  const netWorthGainVal = snaps.length >= 2 ? total - firstTotal : null;

  const noDeposits = lacksExternalFlows(perfData, txs);
  document.getElementById('an-deposits-note')!.hidden = !noDeposits;
  showNote('an-jumps-note', noDeposits ? '' : unexplainedJumpNote(perfData.monthlyReturns));

  document.getElementById('an-kpis-l1')!.innerHTML = `
    ${kpiTile({
      label: `Net worth change${infoTip('Total net worth at the latest snapshot minus the first snapshot. Includes all tracked accounts and money added or withdrawn.')}`,
      value: netWorthGainVal !== null ? fmtEurNeg(netWorthGainVal, 2) : '-',
      valueClass: netWorthGainVal === null ? '' : netWorthGainVal >= 0 ? 'pos' : 'neg',
      sub: netWorthGainVal !== null ? `since ${fmtMon(firstDate)}` : 'needs 2 snapshots',
    })}
    ${kpiTile({
      label: `Investment return (TWR)${infoTip('How your investments performed, ignoring when you added or took out money. Total for the whole period, not per year.')}`,
      value: twrVal !== null ? fmtPctNeg(twrVal * 100) : '-',
      valueClass: twrVal === null ? '' : twrVal >= 0 ? 'pos' : 'neg',
      sub:
        twrVal !== null
          ? `${plural(monthlySteps.length, 'month')}, not annualized${monthlySteps.length < 24 ? ' (early data)' : ''}`
          : 'insufficient investment history',
    })}
    ${kpiTile({
      label: `Your yearly return (IRR)${infoTip('Your personal yearly return. Unlike the figure above, it counts when you added or took out money.')}`,
      value: irrVal !== null ? fmtPctNeg(irrVal * 100) : '-',
      valueClass: irrVal === null ? '' : irrVal >= 0 ? 'pos' : 'neg',
      sub:
        irrVal !== null
          ? `XIRR, annualized${monthsSpan < 24 ? ' (early data)' : ''}`
          : 'needs external cash flows and terminal value',
    })}
    ${kpiTile({
      label: perPosition
        ? `Unrealized gain${infoTip('Current value of your holdings minus their purchase cost. Cash in the accounts is not counted.')}`
        : `Account value above purchase cost${infoTip('What your investment accounts are worth above the purchase cost of your holdings. May include cash, so it is not pure profit.')}`,
      value: gainVal !== null ? fmtEurNeg(gainVal, 2) : '-',
      valueClass: gainVal === null ? '' : gainVal >= 0 ? 'pos' : 'neg',
      sub:
        gainVal !== null
          ? `purchase cost ${fmtEur2(perPosition ? positions.cost : pd!.totalInv)}`
          : 'import transactions to calculate',
    })}
  `;

  document.getElementById('an-kpis-l2')!.innerHTML = kpiGroup(
    'Total balance',
    [
      {
        label: `Balance change${infoTip('Percentage balance change from first to latest snapshot. Includes deposits and withdrawals; not cash-flow-adjusted investment performance.')}`,
        value: totalReturnVal !== null ? fmtPctNeg(totalReturnVal * 100) : '-',
        valueClass: totalReturnVal === null ? '' : totalReturnVal >= 0 ? 'pos' : 'neg',
        sub: totalReturnVal !== null ? `since ${fmtMon(firstDate)}` : 'needs 2 snapshots',
      },
      {
        label: `Change this year${infoTip('Net worth balance growth since the prior year end, including money added or withdrawn.')}`,
        value: ytdVal !== null ? fmtPctNeg(ytdVal * 100) : '-',
        valueClass: ytdVal === null ? '' : ytdVal >= 0 ? 'pos' : 'neg',
        sub:
          ytdVal !== null
            ? `since ${fmtMon(ytdBaseline(snaps)!.date)}`
            : 'needs prior-year snapshot',
      },
      {
        label: `Growth per year (CAGR)${infoTip('Compound annual growth of total net worth, including deposits and withdrawals. Short histories can produce unusually large rates.')}`,
        value: cagrVal !== null ? fmtPctNeg(cagrVal * 100) : '-',
        valueClass: cagrVal === null ? '' : cagrVal >= 0 ? 'pos' : 'neg',
        sub:
          cagrVal !== null
            ? `${plural(monthsSpan, 'month')}${monthsSpan < 24 ? ' (early data)' : ''}`
            : `${monthsSpan}/12 months recorded`,
      },
      ...(yoyAbs !== null
        ? [
            {
              label: `Year-over-year change${infoTip('Change in total net worth compared with the matching prior-year snapshot, including external money flows.')}`,
              value: fmtEurSigned(yoyAbs, 2),
              valueClass: yoyAbs >= 0 ? 'pos' : 'neg',
              sub: `${yoyPct !== null ? fmtPctSigned(yoyPct) : '-'} vs ${fmtMon(yoyData!.snap.date)}`,
            },
          ]
        : []),
    ],
    { result: false },
  );

  // Level 2 content
  const level2 = document.getElementById('an-level2');
  if (level2) level2.style.display = snaps.length >= 2 ? '' : 'none';

  if (snaps.length >= 2) {
    // Contributions vs market chart
    const growthPoints = perfData.monthlyReturns.map((point) => ({
      month: point.date,
      contributed: point.externalFlow,
      market: point.endValue - point.startValue - point.externalFlow,
      total: point.endValue - point.startValue,
      months: point.months,
    }));
    _renderContribChart(growthPoints);

    const insightEl = document.getElementById('an-insight-gain');
    if (insightEl) {
      const added = growthPoints.reduce((sum, p) => sum + p.contributed, 0);
      const market = growthPoints.reduce((sum, p) => sum + p.market, 0);
      insightEl.textContent = `In your investment accounts, deposits minus withdrawals were ${fmtEurNeg(added, 0)} and market movement was ${fmtEurNeg(market, 0)}.`;
    }

    renderReturns(perfData.monthlyReturns);

    // Allocation donuts
    _renderAllocationDonuts(holdings, pd);
  }

  // Level 3: Advanced (collapsible)
  const volResult = annualizedVolatilityFromMonthlyReturns(monthlySteps);
  const ddResult = drawdownFromMonthlyReturns(monthlySteps);
  const cagrForRisk = annualizedReturnFromMonthlyReturns(monthlySteps);
  const dd = ddResult.max;
  const advancedContent = document.getElementById('an-advanced-content');
  const riskMetricsNoteCardEl = document.getElementById('an-risk-metrics-note-card');
  const riskMetricsNoteEl = document.getElementById('an-risk-metrics-note');

  const riskMetricsReady = sufficientInvestmentHistory;

  if (riskMetricsNoteEl) {
    if (riskMetricsReady) {
      if (riskMetricsNoteCardEl) riskMetricsNoteCardEl.style.display = 'none';
    } else {
      riskMetricsNoteEl.textContent = `Risk figures need 24 recorded months. You have ${investmentReturnCount}.`;
      if (riskMetricsNoteCardEl) riskMetricsNoteCardEl.style.display = '';
    }
  }

  if (advancedContent) {
    const riskKpisEl = document.getElementById('an-kpis-risk');
    const drawdownCardEl = document.getElementById('an-drawdown-card') as HTMLElement | null;

    // Risk KPIs
    const downDev = downsideDeviation(volResult.monthlyReturns);
    const sharpe =
      cagrForRisk !== null && volResult.annualized !== null
        ? sharpeRatio(cagrForRisk, volResult.annualized, riskFreeRate)
        : null;
    const sortino =
      cagrForRisk !== null && downDev !== null
        ? sortinoRatio(cagrForRisk, downDev, riskFreeRate)
        : null;
    const calmar = cagrForRisk !== null && dd !== null ? calmarRatio(cagrForRisk, dd) : null;
    const avgDD = avgDrawdown(ddResult.series);
    const ddDur = drawdownDuration(ddResult.series);

    if (riskKpisEl) {
      riskKpisEl.innerHTML = riskMetricsReady
        ? `
        ${kpiGroup(
          'Investment risk',
          [
            {
              label: `Swings (volatility)${infoTip('How much your monthly returns swing, shown per year. Higher means a bumpier ride.')}`,
              value: volResult.annualized !== null ? fmtPctNeg(volResult.annualized * 100) : '-',
              valueClass: '',
              sub: volResult.annualized !== null ? 'per year, all history' : 'needs more data',
            },
            {
              label: `Biggest fall${infoTip('The biggest fall from a high point in your investment returns. Deposits and withdrawals are ignored.')}`,
              value: dd !== null ? (dd === 0 ? '0%' : fmtPctNeg(dd * 100)) : '-',
              valueClass: dd === null ? '' : dd < 0 ? 'neg' : '',
              sub: dd !== null ? 'max drawdown, all history' : 'needs more data',
            },
          ],
          { result: false },
        )}
        ${kpiGroup(
          'Ratios and dips',
          [
            {
              label: `Calmar ratio${infoTip('Yearly return compared with your biggest fall. Higher is better.')}`,
              value: calmar !== null ? fmtFixed(calmar, 2) : '-',
              valueClass: calmar === null ? '' : calmar >= 0 ? 'pos' : 'neg',
              sub: calmar !== null ? 'return vs biggest fall' : 'needs more data',
            },
            {
              label: `Sharpe ratio${infoTip('Return earned for the risk taken, compared with a very safe investment. Below 0 means the safe one did better.')}`,
              value: sharpe !== null ? fmtFixed(sharpe, 2) : '-',
              valueClass: '',
              sub:
                sharpe !== null
                  ? `safe rate ${fmtFixed(riskFreeRate * 100, 2)}%`
                  : 'needs more data',
            },
            {
              label: `Sortino ratio${infoTip('Like the Sharpe ratio, but only counts swings downward.')}`,
              value: sortino !== null ? fmtFixed(sortino, 2) : '-',
              valueClass: '',
              sub: sortino !== null ? 'downward swings only' : 'needs more data',
            },
            {
              label: `Typical dip${infoTip('How far below the last high point you typically were, in months spent below it.')}`,
              value:
                avgDD !== null && avgDD < 0 ? fmtPctNeg(avgDD * 100) : avgDD === 0 ? '0%' : '-',
              valueClass: avgDD !== null && avgDD < 0 ? 'neg' : '',
              sub: avgDD !== null ? 'while below a high' : 'needs more data',
            },
            {
              label: `Longest recovery wait${infoTip('The longest stretch of months spent below an earlier high point.')}`,
              value: ddDur > 0 ? `${ddDur} mo` : ddResult.series.length > 0 ? '0 mo' : '-',
              valueClass: '',
              sub: ddDur > 0 ? 'months below a high' : 'no drawdown in history',
            },
          ],
          { result: false },
        )}
    `
        : '';
    }

    if (riskKpisEl) riskKpisEl.style.display = riskMetricsReady ? '' : 'none';
    if (drawdownCardEl) drawdownCardEl.style.display = riskMetricsReady ? '' : 'none';

    const riskInsight = document.getElementById('an-insight-risk');
    if (riskInsight) {
      const now = ddResult.series[ddResult.series.length - 1]?.drawdown ?? 0;
      riskInsight.textContent =
        !riskMetricsReady || dd === null || dd === 0
          ? ''
          : `Your biggest fall was ${fmtPctVal(Math.abs(dd * 100))}. ${now < 0 ? `You are still ${fmtPctVal(Math.abs(now * 100))} below your earlier high.` : 'You have since recovered from every fall.'}`;
    }

    if (riskMetricsReady) _renderDrawdownChart(ddResult.series, monthlySteps);
    else disposeChart('c-an-drawdown');

    // Rolling CAGR
    _renderRollingCagrChart(monthlySteps);

    // Income analytics
    _renderIncomeAnalytics(txs, latestInvestmentValue || 0, pd?.totalInv || 0);
  }

  _bindAnalyticsTabs();

  attachInfoTips(document.getElementById('analytics')!);
  document.getElementById('an-content')!.dataset.rendered = 'true';
}

/** Phone layout shows one group of cards at a time; wider screens show all of them. */
function _bindAnalyticsTabs(): void {
  const content = document.getElementById('an-content')!;
  const tabs = document.getElementById('an-tabs') as HTMLElement & { _bound?: boolean };
  const income = document.getElementById('an-income');
  const incomeTab = tabs.querySelector<HTMLElement>('[data-an-tab="income"]')!;
  incomeTab.hidden = income?.style.display === 'none';
  const select = (tab: string) => {
    content.dataset.tab = tab;
    for (const btn of tabs.querySelectorAll<HTMLElement>('[data-an-tab]')) {
      const on = btn.dataset.anTab === tab;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  };
  if (incomeTab.hidden && content.dataset.tab === 'income') select('returns');
  if (tabs._bound) return;
  tabs._bound = true;
  tabs.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-an-tab]');
    if (btn) select(btn.dataset.anTab!);
  });
}

// Portfolio growth chart

/** Growth, drawdown and rolling CAGR share a month axis: zoom, presets and hover move together. */
const TIMELINE_GROUP = 'an-timeline';

// Contributions vs market chart

function _renderContribChart(points: MonthlyGrowthPoint[]): void {
  const el = document.getElementById('c-an-contrib');
  if (!el) return;
  const card = el.closest('.card') as HTMLElement | null;
  if (points.length === 0) {
    disposeChart('c-an-contrib');
    if (card) card.style.display = 'none';
    return;
  }
  if (card) card.style.display = '';

  const byMonth = new Map(points.map((p) => [p.month.slice(0, 7), p]));
  const first = points[0]!;
  const months = monthRange(
    shiftMonth(first.month.slice(0, 7), 1 - first.months),
    points[points.length - 1]!.month,
  );
  const view = periodView('c-an-contrib', months, () => _renderContribChart(points));
  const contributed = view.sum(months.map((m) => byMonth.get(m)?.contributed ?? 0));
  const market = view.sum(months.map((m) => byMonth.get(m)?.market ?? 0));
  const recorded = view.sum(months.map((m) => (byMonth.has(m) ? 1 : 0)));
  const orEmpty = (values: number[]) => values.map((v, i) => (recorded[i] ? v : null));
  const title = (label: string) => {
    const covers =
      view.period === 'month' ? byMonth.get(months[view.labels.indexOf(label)]!) : null;
    return covers && covers.months > 1
      ? `${label} (covers ${covers.months} months)`
      : view.title(label);
  };

  renderChart(
    'c-an-contrib',
    ({ tokens: t }) => ({
      legend: { data: ['Contributed', 'Market movement'] },
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
          title,
          value: (v, name) => (name === 'Contributed' ? fmtEur2(v) : fmtEurSigned(v, 2)),
          footer: (vals) => ({
            label: 'Total',
            value: fmtEurSigned(
              vals.reduce((s, v) => s + v, 0),
              2,
            ),
          }),
        }),
      },
      xAxis: { type: 'category', data: view.labels, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      series: [
        {
          name: 'Contributed',
          type: 'bar',
          stack: 'contrib',
          barMaxWidth: 28,
          data: orEmpty(contributed),
          itemStyle: { color: t.brand },
          emphasis: { focus: 'series' },
        },
        {
          name: 'Market movement',
          type: 'bar',
          stack: 'contrib',
          // Per-bar sign colour; the series colour leads the split legend swatch.
          itemStyle: { color: t.pos },
          barMaxWidth: 28,
          data: orEmpty(market).map((value) => ({
            value,
            itemStyle: { color: (value ?? 0) >= 0 ? t.pos : t.neg },
          })),
          emphasis: { focus: 'series' },
        },
      ],
    }),
    view.opts,
  );
}

// Allocation donuts

type AllocSlice = { label: string; value: number; color: string };
type AcctDim = 'acct' | 'country' | 'group' | 'type';
type HoldDim = AllocationDim | 'holding';

const _ACCT_DIMS: { id: AcctDim; label: string; noun: string }[] = [
  { id: 'acct', label: 'Account', noun: 'account' },
  { id: 'country', label: 'Country', noun: 'country' },
  { id: 'group', label: 'Group', noun: 'group' },
  { id: 'type', label: 'Type', noun: 'type' },
];
const _HOLD_DIMS: { id: HoldDim; label: string; noun: string }[] = [
  { id: 'class', label: 'Asset class', noun: 'asset class' },
  { id: 'region', label: 'Region', noun: 'region' },
  { id: 'type', label: 'Type', noun: 'type' },
  { id: 'holding', label: 'Holding', noun: 'holding' },
];

function _renderAllocationDonuts(holdings: Holding[], pd: PortfolioData | null): void {
  _renderAcctAllocation();
  _renderHoldAllocation(holdings, pd);
}

function _getHoldingSlices(
  holdings: Holding[],
  pd: PortfolioData | null,
  dim: HoldDim,
  includeInactive: boolean,
): AllocSlice[] {
  if (!pd) return [];
  const buckets = new Map<string, { value: number; color: string }>();

  for (const h of holdings) {
    if (!h.active && !includeInactive) continue;
    const value = pd.etfs[h.isin]?.cost || 0;
    if (value <= 0) continue;
    const label = dim === 'holding' ? h.shortName || h.name || h.isin : allocationGroup(h, dim);
    const existing = buckets.get(label);
    if (existing) {
      existing.value += value;
    } else {
      buckets.set(label, { value, color: holdingColor(h.color, buckets.size) });
    }
  }

  return Array.from(buckets.entries())
    .map(([label, { value, color }]) => ({ label, value, color }))
    .sort((a, b) => b.value - a.value);
}

function _hasInactiveHoldingCost(holdings: Holding[], pd: PortfolioData | null): boolean {
  return Boolean(pd) && holdings.some((h) => !h.active && (pd!.etfs[h.isin]?.cost || 0) > 0);
}

/** The picked dimension, or the first one that splits into more than one slice. */
function _resolvedHoldDim(holdings: Holding[], pd: PortfolioData | null): HoldDim {
  if (_holdDim) return _holdDim;
  return (
    _HOLD_DIMS.find((d) => _getHoldingSlices(holdings, pd, d.id, _holdIncludeInactive).length > 1)
      ?.id ?? 'class'
  );
}

function _getAccountSlices(snaps: Snapshot[]): AllocSlice[] {
  if (snaps.length === 0) return [];
  const s = snaps[snaps.length - 1];
  return getAccounts()
    .map((a) => {
      const currency = (a.currency || 'EUR').trim().toUpperCase();
      const label =
        currency !== 'EUR' ? `${a.label || a.id || ''} (${currency})` : a.label || a.id || '';
      return {
        label,
        value: (s[a.id || ''] as number) || 0,
        color: a.color || DEFAULT_ITEM_COLOR,
      };
    })
    .sort((a, b) => b.value - a.value);
}

function _getTypeSlices(snaps: Snapshot[]): AllocSlice[] {
  if (snaps.length === 0) return [];
  const s = snaps[snaps.length - 1];
  const accounts = getAccounts();
  const buckets = new Map<string, { value: number; color: string }>();
  for (const a of accounts) {
    const value = (s[a.id || ''] as number) || 0;
    const raw = (a.moneyType || '').trim();
    const label = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Unspecified';
    const existing = buckets.get(label);
    if (existing) {
      existing.value += value;
    } else {
      buckets.set(label, { value, color: a.color || DEFAULT_ITEM_COLOR });
    }
  }
  return Array.from(buckets.entries())
    .map(([label, { value, color }]) => ({ label, value, color }))
    .sort((a, b) => b.value - a.value);
}

function _acctSlices(): AllocSlice[] {
  if (_acctGroupDim === 'country') return _getCountrySlices(_lastSnaps, 'all');
  if (_acctGroupDim === 'group') return _getAccountGroupSlices(_lastSnaps, 'all');
  if (_acctGroupDim === 'type') return _getTypeSlices(_lastSnaps);
  return _getAccountSlices(_lastSnaps);
}

/**
 * Update a segmented toggle in place so buttons keep focus and never flash.
 * The markup is only rebuilt when its set of buttons changes.
 */
function _syncToggle(wrapEl: HTMLElement, sig: string, html: string, activeKeys: string[]): void {
  if (wrapEl.dataset.sig !== sig || wrapEl.childElementCount === 0) {
    wrapEl.dataset.sig = sig;
    wrapEl.innerHTML = html;
    return;
  }
  wrapEl.querySelectorAll<HTMLElement>('button').forEach((b) => {
    const key = b.dataset.acctGroup ?? b.dataset.holdDim ?? '';
    const on = activeKeys.includes(key);
    b.classList.toggle('active', on);
    if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(on));
    if (key === 'inactive') {
      b.title = on
        ? 'Inactive holdings are included in this chart'
        : 'Only active holdings are shown';
    }
  });
}

function _renderAcctAllocation(): void {
  const slices = _acctSlices().filter((s) => s.value > 0);
  const noun = _ACCT_DIMS.find((d) => d.id === _acctGroupDim)?.noun ?? 'account';
  _renderAllocBar('acct', slices, `Allocation by ${noun}`);

  const wrapEl = document.getElementById('an-alloc-acct-toggle-wrap') as
    | (HTMLElement & { _acctBound?: boolean })
    | null;
  if (!wrapEl) return;
  _syncToggle(
    wrapEl,
    'acct',
    `<div class="range-toggle segmented alloc-dims" role="group" aria-label="Group accounts by">${_ACCT_DIMS
      .map(
        (d) =>
          `<button type="button" class="btn btn-sm btn-ghost${_acctGroupDim === d.id ? ' active' : ''}" data-acct-group="${d.id}" aria-pressed="${_acctGroupDim === d.id}">${d.label}</button>`,
      )
      .join('')}</div>`,
    [_acctGroupDim],
  );
  if (!wrapEl._acctBound) {
    wrapEl._acctBound = true;
    wrapEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-acct-group]');
      if (!btn) return;
      const next = btn.dataset.acctGroup as AcctDim;
      if (_acctGroupDim === next) return;
      _acctGroupDim = next;
      // Same behaviour for every switch: the chart is redrawn and its bars animate in.
      disposeChart('c-an-alloc-acct');
      _renderAcctAllocation();
    });
  }
}

function _renderHoldAllocation(holdings: Holding[], pd: PortfolioData | null): void {
  const dim = _resolvedHoldDim(holdings, pd);
  const slices = _getHoldingSlices(holdings, pd, dim, _holdIncludeInactive);
  const noun = _HOLD_DIMS.find((d) => d.id === dim)?.noun ?? 'asset class';
  _renderAllocBar('hold', slices, `Holdings by ${noun}`);
  const emptyEl = document.getElementById('an-alloc-hold-empty');
  if (emptyEl) {
    const hasPurchases = Object.values(pd?.etfs ?? {}).some((e) => e.cost > 0);
    emptyEl.textContent = hasPurchases
      ? 'Add or activate your holdings in Settings to see this breakdown.'
      : 'No holding purchases to break down yet.';
  }

  const wrapEl = document.getElementById('an-alloc-hold-toggle-wrap') as
    | (HTMLElement & { _holdBound?: boolean })
    | null;
  if (!wrapEl) return;
  const inactiveBtn = document.getElementById('an-alloc-hold-inactive') as HTMLButtonElement | null;
  if (inactiveBtn) {
    inactiveBtn.hidden = !_hasInactiveHoldingCost(holdings, pd);
    inactiveBtn.textContent = _holdIncludeInactive ? 'Hide inactive' : 'Show inactive';
    inactiveBtn.setAttribute('aria-pressed', String(_holdIncludeInactive));
  }
  _syncToggle(
    wrapEl,
    'hold',
    `<div class="range-toggle segmented alloc-dims" role="group" aria-label="Group holdings by">${_HOLD_DIMS
      .map(
        (d) =>
          `<button type="button" class="btn btn-sm btn-ghost${dim === d.id ? ' active' : ''}" data-hold-dim="${d.id}" aria-pressed="${dim === d.id}">${d.label}</button>`,
      )
      .join('')}</div>`,
    [dim],
  );
  if (!wrapEl._holdBound) {
    wrapEl._holdBound = true;
    const rerender = () => {
      disposeChart('c-an-alloc-hold');
      _renderHoldAllocation(getHoldings(), _lastPd);
    };
    wrapEl.addEventListener('click', (e) => {
      const dimBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-hold-dim]');
      if (!dimBtn) return;
      _holdDim = dimBtn.dataset.holdDim as HoldDim;
      rerender();
    });
    inactiveBtn?.addEventListener('click', () => {
      _holdIncludeInactive = !_holdIncludeInactive;
      rerender();
    });
  }
}

let _measureCtx: CanvasRenderingContext2D | null | undefined;

/** Ellipsize text to fit a pixel width (ECharts' rich-text width does not clip legend tokens). */
function _fitText(text: string, maxW: number, font: string): string {
  if (_measureCtx === undefined) {
    _measureCtx = document.createElement('canvas').getContext?.('2d') ?? null;
  }
  const ctx = _measureCtx;
  if (!ctx) return text.length > 18 ? `${text.slice(0, 17)}…` : text;
  ctx.font = font;
  if (ctx.measureText(text).width <= maxW) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

/** Toolbox row height (matches the registry header: 22 + 10 gap). */
const ALLOC_HEAD = 32;
const ALLOC_BAR_H = 14;
const ALLOC_LEGEND_GAP = 12;
/** Legend row pitch: 12px text line + gap. */
const ALLOC_LEGEND_ROW = 24;

/** Paints over the bar's corners, so the whole bar is a pill however thin the end slices are. */
function _pillEnds(fill: string) {
  const c = ALLOC_BAR_H / 2;
  // The slices' 1px surface border trims the visible bar by 1px on every side.
  const r = c - 1;
  // What lies outside the left half circle; mirrored for the right end.
  const left = [
    [0, 0],
    [c, 0],
  ];
  for (let i = 0; i <= 16; i++) {
    const a = -Math.PI / 2 - (Math.PI * i) / 16;
    left.push([c + r * Math.cos(a), c + r * Math.sin(a)]);
  }
  left.push([c, ALLOC_BAR_H], [0, ALLOC_BAR_H]);
  const corner = (side: 'left' | 'right', points: number[][]) => ({
    type: 'polygon' as const,
    [side]: 0,
    top: ALLOC_HEAD,
    z: 10,
    silent: true,
    shape: { points },
    style: { fill },
  });
  return [
    corner('left', left),
    corner(
      'right',
      left.map(([x, y]) => [c - x, y]),
    ),
  ];
}

/** One bar split by share, with a full-width legend carrying the percentages. */
function _renderAllocBar(key: 'acct' | 'hold', slices: AllocSlice[], seriesName: string): void {
  const canvasId = `c-an-alloc-${key}`;
  const host = document.getElementById(canvasId);
  const wrap = host?.closest<HTMLElement>('.chart-wrap');
  const emptyEl = document.getElementById(`an-alloc-${key}-empty`);
  const empty = slices.length === 0;
  if (emptyEl) emptyEl.hidden = !empty;
  if (wrap) wrap.hidden = empty;
  if (empty) {
    disposeChart(canvasId);
    return;
  }
  wrap?.style.setProperty(
    '--chart-fit-h',
    `${ALLOC_BAR_H + ALLOC_LEGEND_GAP + slices.length * ALLOC_LEGEND_ROW + 4}px`,
  );

  const total = slices.reduce((s, x) => s + x.value, 0);
  const share = (v: number) => (total > 0 ? fmtPctVal((v / total) * 100) : '0%');
  const byName = new Map(slices.map((s) => [s.label, s.value]));
  // Rich-text markup characters in user labels would break the legend formatter.
  const plain = (s: string) => s.replace(/[{}|]/g, '');

  renderChart(
    canvasId,
    ({ tokens: t, width }) => {
      const w = width || host?.clientWidth || 320;
      const shareW = 56;
      const nameW = Math.max(60, w - 24 - shareW);
      const nameFont = `12px ${t.fontFamily}`;
      return {
        grid: { left: 0, right: 0, top: ALLOC_HEAD, height: ALLOC_BAR_H, containLabel: false },
        // The bar always spans the full width, also with slices hidden in the legend.
        xAxis: { type: 'value', max: 'dataMax', show: false },
        graphic: _pillEnds(t.surface),
        yAxis: { type: 'category', data: [seriesName], show: false },
        tooltip: {
          trigger: 'item',
          confine: true,
          formatter: (p: unknown) => {
            const it = p as { marker?: string; seriesName?: string; value?: number };
            return `<div class="ec-tt"><div class="ec-tt-row">${it.marker ?? ''}<span class="ec-tt-name">${esc(it.seriesName ?? '')}</span><span class="ec-tt-val">${esc(fmtEur2(Number(it.value)))}</span></div><div class="ec-tt-row"><span class="ec-tt-name">Share</span><span class="ec-tt-val">${esc(share(Number(it.value)))}</span></div></div>`;
          },
        },
        legend: {
          orient: 'vertical',
          left: 0,
          top: ALLOC_HEAD + ALLOC_BAR_H + ALLOC_LEGEND_GAP,
          padding: 0,
          itemGap: ALLOC_LEGEND_ROW - 12,
          itemWidth: 10,
          itemHeight: 10,
          formatter: (name: string) =>
            `{n|${plain(_fitText(name, nameW - 6, nameFont))}}{s|${share(byName.get(name) ?? 0)}}`,
          textStyle: {
            rich: {
              n: { width: nameW, fontSize: 12, lineHeight: 12, color: t.ink2 },
              s: { width: shareW, align: 'right', color: t.ink3, fontSize: 11, lineHeight: 12 },
            },
          },
        },
        series: slices.map((s) => ({
          name: s.label,
          type: 'bar' as const,
          stack: 'share',
          barWidth: ALLOC_BAR_H,
          data: [s.value],
          itemStyle: { color: safeColor(s.color), borderColor: t.surface, borderWidth: 1 },
        })),
      };
    },
    { valueFormatter: fmtEur2 },
  );
}

// Drawdown chart

/** A line over every month of `series`, broken at the months that were only estimated. */
function _estimatedGaps<T>(
  series: T[],
  month: (point: T) => string,
  value: (point: T) => number,
  steps: MonthlyStep[],
  showAll = false,
) {
  const estimated = new Set(steps.filter((s) => s.filled).map((s) => s.date.slice(0, 7)));
  const byMonth = new Map(series.map((p) => [month(p).slice(0, 7), value(p)]));
  return gappedLine(
    monthRange(month(series[0]!), month(series[series.length - 1]!)),
    (m) => (estimated.has(m) ? null : (byMonth.get(m) ?? null)),
    showAll,
  );
}

function _renderDrawdownChart(
  series: { date: string; drawdown: number }[],
  steps: MonthlyStep[],
): void {
  const card = document.getElementById('an-drawdown-card');
  if (!document.getElementById('c-an-drawdown') || !card) return;
  if (series.length < 2) {
    disposeChart('c-an-drawdown');
    card.style.display = 'none';
    return;
  }
  card.style.display = '';

  const line = _estimatedGaps(
    series,
    (p) => p.date,
    (p) => p.drawdown * 100,
    steps,
  );
  const pct = (v: number) => `${fmtFixed(v, 1)}%`;
  const hasDrawdown = series.some((p) => p.drawdown < 0);

  renderChart(
    'c-an-drawdown',
    ({ tokens: t }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        valueFormatter: (v) => (v == null ? '–' : pct(Number(v))),
      },
      xAxis: monthTimeAxis(),
      yAxis: {
        type: 'value',
        max: 0,
        // Without any drawdown keep a negative scale instead of ECharts' default 0..1 range.
        min: hasDrawdown ? undefined : -1,
        axisLabel: { formatter: (v: number) => fmtPctAxis(v) },
      },
      series: [
        {
          name: 'Drawdown',
          type: 'line',
          showSymbol: false,
          ...line,
          smooth: 0.3,
          lineStyle: { width: 1.5, color: t.neg },
          itemStyle: { color: t.neg },
          areaStyle: { color: toRgba(t.neg, 0.2) },
          markPoint: hasDrawdown
            ? {
                symbol: 'circle',
                symbolSize: 7,
                itemStyle: { color: t.neg, borderColor: t.surface, borderWidth: 1.5 },
                label: {
                  position: 'right',
                  distance: 6,
                  color: t.neg,
                  fontSize: 11,
                  fontWeight: 500,
                  formatter: (p) => fmtPctAxis(Number(p.value)),
                },
                data: [{ type: 'min', name: 'Deepest drawdown' }],
              }
            : undefined,
        },
      ],
    }),
    {
      zoom: true,
      xAxisType: 'time',
      valueFormatter: pct,
      group: TIMELINE_GROUP,
    },
  );
}

// Rolling CAGR chart

function _renderRollingCagrChart(monthlyReturns: MonthlyStep[]): void {
  const card = document.getElementById('an-rolling-cagr-card');
  const noteEl = document.getElementById('an-rolling-cagr-note');
  const host = document.getElementById('c-an-rolling-cagr');
  if (!host || !card) return;

  const WINDOW = 36;
  const points: Array<{ month: string; cagr: number }> = rollingAnnualizedReturnFromMonthlyReturns(
    monthlyReturns,
    WINDOW,
  );

  if (noteEl) {
    if (monthlyReturns.length < WINDOW) {
      const cur = monthlyReturns.length;
      noteEl.textContent = `Needs ${WINDOW} months of history. You have ${cur}.`;
      noteEl.style.display = '';
    } else {
      noteEl.style.display = 'none';
    }
  }

  card.classList.toggle('card-locked', points.length === 0);
  const wrap = host.closest('.chart-wrap') as HTMLElement | null;
  if (points.length === 0) {
    disposeChart('c-an-rolling-cagr');
    if (wrap) wrap.style.display = 'none';
    return;
  }
  if (wrap) wrap.style.display = '';

  const short = points.length <= 24;
  const line = _estimatedGaps(
    points,
    (p) => p.month,
    (p) => p.cagr * 100,
    monthlyReturns,
    short,
  );
  const pct = (v: number) => `${fmtFixed(v, 1)}%`;

  renderChart(
    'c-an-rolling-cagr',
    ({ tokens: t }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        valueFormatter: (v) => (v == null ? '–' : pct(Number(v))),
      },
      xAxis: monthTimeAxis(),
      yAxis: { type: 'value', scale: true, axisLabel: { formatter: (v: number) => fmtPctAxis(v) } },
      series: [
        {
          name: 'Rolling 3Y CAGR',
          type: 'line',
          showSymbol: short,
          symbolSize: 4,
          ...line,
          smooth: 0.3,
          lineStyle: { width: 2, color: t.brand },
          itemStyle: { color: t.brand },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: 'dashed', color: t.line2 },
            label: { show: false },
            data: [{ yAxis: 0 }],
          },
        },
      ],
    }),
    {
      zoom: line.data.length > 12,
      xAxisType: 'time',
      valueFormatter: pct,
      group: TIMELINE_GROUP,
    },
  );
}

// Income analytics

function _renderIncomeAnalytics(
  txs: Transaction[],
  currentPortfolioValue: number,
  totalCostBasis: number,
): void {
  const incomeEl = document.getElementById('an-income');
  if (!incomeEl) return;

  const hasIncome = txs.some((t) => t.type === 'DIVIDEND' || t.type === 'INTEREST');
  incomeEl.style.display = hasIncome ? '' : 'none';
  if (!hasIncome) return;

  const metrics = dividendMetrics(txs, currentPortfolioValue, totalCostBasis);
  const throughLabel = metrics.asOfMonth
    ? `through ${fmtMon(metrics.asOfMonth)}`
    : 'latest import window';
  const priorWindowMonth = metrics.asOfMonth ? shiftMonth(metrics.asOfMonth, -12) : null;
  const yoyWindowLabel =
    metrics.asOfMonth && priorWindowMonth
      ? `${fmtMon(metrics.asOfMonth)} vs ${fmtMon(priorWindowMonth)} (12M windows)`
      : `${throughLabel} vs prior 12M`;

  document.getElementById('an-kpis-income')!.innerHTML = kpiGroup(
    'Recorded income',
    [
      {
        label: `Trailing 12M Income${infoTip('Sum of all DIVIDEND and INTEREST transactions received in the trailing 12-month window anchored to your latest imported transaction month.')}`,
        value: fmtEur2(metrics.trailing12m),
        sub: [
          throughLabel,
          metrics.yieldPct !== null ? `${fmtPctNeg(metrics.yieldPct * 100)} of account value` : '',
          metrics.yieldOnCost !== null
            ? `${fmtPctNeg(metrics.yieldOnCost * 100)} of purchase cost`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
      },
      ...(metrics.yoyGrowth !== null
        ? [
            {
              label: `Income Growth (YoY)${infoTip('Trailing 12-month income compared with the prior trailing 12 months, anchored to your latest imported transaction month.')}`,
              value: fmtPctSigned(metrics.yoyGrowth * 100),
              valueClass: metrics.yoyGrowth >= 0 ? 'pos' : 'neg',
              sub: yoyWindowLabel,
            },
          ]
        : []),
      ...(metrics.dividendCagr !== null
        ? [
            {
              label: `Income growth per year${infoTip('Compares full calendar years only. This is not a forecast.')}`,
              value: fmtPctNeg(metrics.dividendCagr * 100),
              valueClass: metrics.dividendCagr >= 0 ? 'pos' : 'neg',
              sub: `full years ${metrics.dividendCagrYears!.from} to ${metrics.dividendCagrYears!.to}`,
            },
          ]
        : []),
    ],
    { result: false },
  );

  _renderIncomeChart(metrics.monthlyBreakdown, metrics.asOfMonth ?? undefined);
}

function _renderIncomeChart(
  monthlyBreakdown: { month: string; amount: number }[],
  asOfMonth?: string,
): void {
  if (!document.getElementById('c-an-income')) return;
  if (monthlyBreakdown.length === 0) {
    disposeChart('c-an-income');
    return;
  }
  const byMonth = new Map(monthlyBreakdown.map((p) => [p.month, p.amount]));
  const months = monthRange(
    monthlyBreakdown[0]!.month,
    asOfMonth ?? monthlyBreakdown[monthlyBreakdown.length - 1]!.month,
  );
  const view = periodView('c-an-income', months, () =>
    _renderIncomeChart(monthlyBreakdown, asOfMonth),
  );
  const amounts = view.sum(months.map((m) => byMonth.get(m) ?? 0));

  renderChart(
    'c-an-income',
    ({ tokens: t, touch }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
          title: view.title,
          value: (v) => fmtEur2(v),
          footnote: view.average(amounts),
          hint: drillHint({ touch }, `see this ${view.period}'s transactions`),
        }),
      },
      xAxis: { type: 'category', data: view.labels, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      series: [
        {
          name: 'Income',
          type: 'bar',
          data: amounts,
          itemStyle: { color: t.pos, borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 28,
        },
      ],
    }),
    {
      ...view.opts,
      drill: {
        resolve: view.search,
        select: (month) => drillToTransactions(month),
      },
    },
  );
}
