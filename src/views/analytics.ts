import {
  snapTotal,
  fmtEur,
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
  kpiGroup,
} from '../utils';
import {
  cagr,
  findYoYSnapshot,
  twrFromMonthlyReturns,
  xirr,
  annualizedVolatilityFromMonthlyReturns,
  drawdownFromMonthlyReturns,
  totalReturn,
  ytdReturn,
  absoluteGain,
  avgDrawdown,
  drawdownDuration,
  downsideDeviation,
  sharpeRatio,
  sortinoRatio,
  calmarRatio,
  rollingAnnualizedReturnFromMonthlyReturns,
  annualReturnsFromMonthlyReturns,
  weightedMonthlyReturns,
  dividendMetrics,
  type MonthlyGrowthPoint,
  type InvestmentReturnPoint,
  buildInvestmentPerformanceData,
  annualizedReturnFromMonthlyReturns,
  monthEndDate,
} from '../model/insights';
import { getAccounts, getHoldings, getNumberSetting } from '../store/config';
import { allInvestmentAccountsValue } from '../model/accounts';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import {
  axisTooltip,
  disposeChart,
  drillHint,
  fmtEurCompact,
  fmtPctAxis,
  monthTimeAxis,
  monthToTime,
  nearestMonth,
  renderChart,
  toRgba,
} from './charts';
import { drillToSnapshot, drillToTransactions } from './drill';
import type { Snapshot, PortfolioData, Transaction, Holding } from '../types';

let _lastSnaps: Snapshot[] = [];
let _lastPd: PortfolioData | null = null;

// Page 0 contains the most recent heatmap years.
let _heatmapPage = 0;

// Allocation panels: account grouping, holding dimension (null = auto) and inactive filter.
let _acctGroupDim: 'acct' | 'country' | 'type' | 'group' = 'acct';
let _holdDim: 'class' | 'region' | 'holding' | null = null;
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
      buckets.set(label, { value, color: a.color || '#888' });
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
      buckets.set(label, { value, color: a.color || '#888' });
    }
  }
  return Array.from(buckets.entries())
    .map(([label, { value, color }]) => ({ label, value, color }))
    .sort((a, b) => b.value - a.value);
}

// ── Month diff helper ──────────────────────────────────────

function _monthsDiff(a: string, b: string): number {
  const pa = a.split('-');
  const pb = b.split('-');
  if (pa.length < 2 || pb.length < 2) return 0;
  return (
    (parseInt(pb[0], 10) - parseInt(pa[0], 10)) * 12 + (parseInt(pb[1], 10) - parseInt(pa[1], 10))
  );
}

function _shiftMonth(ym: string, deltaMonths: number): string | null {
  const parts = ym.split('-');
  if (parts.length < 2) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (!isFinite(year) || !isFinite(month) || month < 1 || month > 12) return null;
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// ── Main render ───────────────────────────────────────────

export function renderAnalytics(
  pd: PortfolioData | null,
  snaps: Snapshot[],
  txs: Transaction[],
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

  const accounts = getAccounts();
  const holdings = getHoldings();
  const riskFreeRate = getNumberSetting('riskFreeRate', 2) / 100;

  const s = snaps[snaps.length - 1];
  const total = snapTotal(s);
  const firstTotal = snapTotal(snaps[0]);
  const firstDate = snaps[0]?.date || '';
  const latestDate = s.date || '';
  const monthsSpan = _monthsDiff(firstDate, latestDate);

  const perfData = buildInvestmentPerformanceData(snaps, txs, accounts);
  const investmentReturnCount = perfData.monthlyReturns.length;
  const sufficientInvestmentHistory =
    investmentReturnCount >= 24 &&
    perfData.skippedGapPeriods === 0 &&
    perfData.skippedMissingValuePeriods === 0;

  // Compute investment-side value once (used for both absolute gain and IRR)
  const latestInvestmentValue =
    perfData.latestInvestmentValue ?? allInvestmentAccountsValue(s, accounts);

  // ── Level 1 KPIs ─────────────────────────────────────────
  const totalReturnVal = totalReturn(firstTotal, total);
  const absoluteGainVal =
    pd && latestInvestmentValue !== null ? absoluteGain(latestInvestmentValue, pd.totalInv) : null;
  const ytdVal = ytdReturn(snaps);
  const cagrVal = cagr(firstTotal, total, monthsSpan);
  const yoyData = findYoYSnapshot(snaps);
  const yoyAbs = yoyData ? total - yoyData.total : null;
  const yoyPct =
    yoyData && yoyData.total > 0 ? ((total - yoyData.total) / yoyData.total) * 100 : null;

  // Level 2 performance KPIs (TWR + IRR)
  const twrVal = twrFromMonthlyReturns(perfData.monthlyReturns);
  const terminalDate = monthEndDate(s.date) || s.date;
  const investmentFlows = perfData.externalCashFlows.map((cf) => ({
    date: cf.date,
    amount: cf.amount,
  }));
  if (latestInvestmentValue !== null) {
    investmentFlows.push({ date: terminalDate, amount: latestInvestmentValue });
  }
  const irrVal = latestInvestmentValue !== null ? xirr(investmentFlows) : null;

  // Net worth absolute gain (always available once we have 2+ snapshots)
  const netWorthGainVal = snaps.length >= 2 ? total - firstTotal : null;

  document.getElementById('an-kpis-l1')!.innerHTML = `
    ${kpiTile({
      label: `Net worth change${infoTip('Total net worth at the latest snapshot minus the first snapshot. Includes all tracked accounts and money added or withdrawn.')}`,
      value: netWorthGainVal !== null ? fmtEurNeg(netWorthGainVal, 2) : '-',
      valueClass: netWorthGainVal === null ? '' : netWorthGainVal >= 0 ? 'pos' : 'neg',
      sub: netWorthGainVal !== null ? `since ${fmtMon(firstDate)}` : 'needs 2 snapshots',
      lead: true,
    })}
    ${kpiGroup(
      'Investment value and returns',
      [
        {
          label: `Value minus purchase cost${infoTip('Investment account value minus remaining purchase cost basis. Covers investment-type accounts only, may include account cash, and is not total investment profit.')}`,
          value: absoluteGainVal !== null ? fmtEurNeg(absoluteGainVal, 2) : '-',
          valueClass: absoluteGainVal === null ? '' : absoluteGainVal >= 0 ? 'pos' : 'neg',
          sub:
            absoluteGainVal !== null
              ? `${fmtEur(pd!.totalInv)} cost basis`
              : 'import transactions to calculate',
        },
        {
          label: `Cumulative return (TWR)${infoTip('Time-weighted return across investment-account snapshots, adjusting for recorded external deposits and withdrawals. This is cumulative, not an annual rate.')}`,
          value: twrVal !== null ? fmtPctNeg(twrVal * 100) : '-',
          valueClass: twrVal === null ? '' : twrVal >= 0 ? 'pos' : 'neg',
          sub:
            twrVal !== null
              ? `${investmentReturnCount} monthly periods, not annualized${investmentReturnCount < 24 ? ' (early data)' : ''}`
              : 'insufficient investment history',
        },
        {
          label: `Annualized return (IRR)${infoTip('Money-weighted annual return (XIRR). Reflects amounts and dates of recorded external deposits and withdrawals plus terminal investment value. Internal buys and sells are not external flows.')}`,
          value: irrVal !== null ? fmtPctNeg(irrVal * 100) : '-',
          valueClass: irrVal === null ? '' : irrVal >= 0 ? 'pos' : 'neg',
          sub:
            irrVal !== null
              ? `XIRR, annualized${monthsSpan < 24 ? ' (early data)' : ''}`
              : 'needs external cash flows and terminal value',
        },
      ],
      { result: false },
    )}
  `;

  document.getElementById('an-kpis-l2')!.innerHTML = kpiGroup(
    'Net worth growth',
    [
      {
        label: `Net worth growth${infoTip('Percentage balance change from first to latest snapshot. Includes deposits and withdrawals; not cash-flow-adjusted investment performance.')}`,
        value: totalReturnVal !== null ? fmtPctNeg(totalReturnVal * 100) : '-',
        valueClass: totalReturnVal === null ? '' : totalReturnVal >= 0 ? 'pos' : 'neg',
        sub: totalReturnVal !== null ? `since ${fmtMon(firstDate)}` : 'needs 2 snapshots',
      },
      {
        label: `Year-to-date growth${infoTip('Net worth balance growth since the prior year end, including money added or withdrawn.')}`,
        value: ytdVal !== null ? fmtPctNeg(ytdVal * 100) : '-',
        valueClass: ytdVal === null ? '' : ytdVal >= 0 ? 'pos' : 'neg',
        sub:
          ytdVal !== null ? `since Jan ${new Date().getFullYear()}` : 'needs prior-year snapshot',
      },
      {
        label: `Annualized growth (CAGR)${infoTip('Compound annual growth of total net worth, including deposits and withdrawals. Short histories can produce unusually large rates.')}`,
        value: cagrVal !== null ? fmtPctNeg(cagrVal * 100) : '-',
        valueClass: cagrVal === null ? '' : cagrVal >= 0 ? 'pos' : 'neg',
        sub:
          cagrVal !== null
            ? `${monthsSpan} months${monthsSpan < 24 ? ' (early data)' : ''}`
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

  // ── Portfolio growth chart ────────────────────────────────
  _renderGrowthChart(snaps);

  // ── Level 2 content ───────────────────────────────────────
  const level2 = document.getElementById('an-level2');
  if (level2) level2.style.display = snaps.length >= 2 ? '' : 'none';

  if (snaps.length >= 2) {
    // Contributions vs market chart
    const growthPoints = perfData.monthlyReturns.map((point) => ({
      month: point.date,
      contributed: point.externalFlow,
      market: point.endValue - point.startValue - point.externalFlow,
      total: point.endValue - point.startValue,
    }));
    _renderContribChart(growthPoints);

    // Heatmap
    // Heatmap + annual returns table (paged together)
    _heatmapPage = 0;
    _renderReturnsPage(perfData.monthlyReturns);
    _attachHeatmapPager(perfData.monthlyReturns);

    // Allocation donuts
    _renderAllocationDonuts(holdings, pd);
  }

  // ── Level 3: Advanced (collapsible) ──────────────────────
  const volResult = annualizedVolatilityFromMonthlyReturns(perfData.monthlyReturns);
  const ddResult = drawdownFromMonthlyReturns(perfData.monthlyReturns);
  const cagrForRisk = annualizedReturnFromMonthlyReturns(perfData.monthlyReturns);
  const dd = ddResult.max;
  const advancedContent = document.getElementById('an-advanced-content');
  const riskMetricsNoteCardEl = document.getElementById('an-risk-metrics-note-card');
  const riskMetricsNoteEl = document.getElementById('an-risk-metrics-note');

  const riskMetricsReady = sufficientInvestmentHistory;

  if (riskMetricsNoteEl) {
    if (riskMetricsReady) {
      if (riskMetricsNoteCardEl) riskMetricsNoteCardEl.style.display = 'none';
    } else {
      const reasons = [];
      if (investmentReturnCount < 24)
        reasons.push(`${investmentReturnCount}/24 monthly investment periods`);
      if (perfData.skippedMissingValuePeriods > 0)
        reasons.push(`${perfData.skippedMissingValuePeriods} period(s) missing investment values`);
      if (perfData.skippedGapPeriods > 0)
        reasons.push(`${perfData.skippedGapPeriods} gap period(s) in snapshot history`);
      riskMetricsNoteEl.textContent = `Insufficient data for investment risk metrics: ${reasons.join(', ')}. At least 24 valid monthly return periods are required, with no skipped gaps or unavailable investment values in the recorded history. Check snapshot months and investment balances.`;
      if (riskMetricsNoteCardEl) riskMetricsNoteCardEl.style.display = '';
    }
  }

  if (advancedContent) {
    const riskKpisEl = document.getElementById('an-kpis-risk');
    const explainerEl = document.getElementById('an-metrics-explainer') as HTMLElement | null;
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
              label: `Volatility${infoTip('Annualized standard deviation of monthly investment returns after neutralising external cash flows. Higher volatility means a bumpier investment ride.')}`,
              value: volResult.annualized !== null ? fmtPctNeg(volResult.annualized * 100) : '-',
              valueClass: '',
              sub: volResult.annualized !== null ? 'annualized, all history' : 'needs more data',
            },
            {
              label: `Max Drawdown${infoTip('Largest peak-to-trough decline in the linked investment return series. Uses investment performance only, not net worth growth.')}`,
              value: dd !== null ? (dd === 0 ? '0%' : fmtPctNeg(dd * 100)) : '-',
              valueClass: dd === null ? '' : dd < 0 ? 'neg' : '',
              sub: dd !== null ? 'all history' : 'needs more data',
            },
            {
              label: `Calmar${infoTip('Annualized investment return divided by absolute max drawdown. Higher is better.')}`,
              value: calmar !== null ? calmar.toFixed(2) : '-',
              valueClass: calmar === null ? '' : calmar >= 0 ? 'pos' : 'neg',
              sub: calmar !== null ? 'CAGR / |Max DD|' : 'needs more data',
            },
            {
              label: `Sharpe${infoTip('(Annualized investment return minus risk-free rate) divided by annualized volatility. Measures return per unit of investment risk. A negative value means the portfolio return is below the risk-free rate; this is financially correct, not a data error.')}`,
              value: sharpe !== null ? sharpe.toFixed(2) : '-',
              valueClass: '',
              sub: sharpe !== null ? `rf = ${(riskFreeRate * 100).toFixed(2)}%` : 'needs more data',
            },
            {
              label: `Sortino${infoTip('Like Sharpe, but uses only downside volatility from negative investment months.')}`,
              value: sortino !== null ? sortino.toFixed(2) : '-',
              valueClass: '',
              sub: sortino !== null ? 'downside risk only' : 'needs more data',
            },
            {
              label: `Avg Drawdown${infoTip('Average of all monthly investment drawdowns in the linked performance series.')}`,
              value:
                avgDD !== null && avgDD < 0 ? fmtPctNeg(avgDD * 100) : avgDD === 0 ? '0%' : '-',
              valueClass: avgDD !== null && avgDD < 0 ? 'neg' : '',
              sub: avgDD !== null ? 'mean of all drawdown months' : 'needs more data',
            },
            {
              label: `DD Duration${infoTip('Maximum number of consecutive monthly investment periods spent below the prior peak.')}`,
              value: ddDur > 0 ? `${ddDur} mo` : ddResult.series.length > 0 ? '0 mo' : '-',
              valueClass: '',
              sub: ddDur > 0 ? 'longest underwater streak' : 'no drawdown in history',
            },
          ],
          { result: false },
        )}
    `
        : '';
    }

    if (riskKpisEl) riskKpisEl.style.display = riskMetricsReady ? '' : 'none';
    if (explainerEl) explainerEl.style.display = riskMetricsReady ? '' : 'none';
    if (drawdownCardEl) drawdownCardEl.style.display = riskMetricsReady ? '' : 'none';

    if (riskMetricsReady) _renderDrawdownChart(ddResult.series);
    else disposeChart('c-an-drawdown');

    // Rolling CAGR
    _renderRollingCagrChart(perfData.monthlyReturns);

    // Income analytics
    _renderIncomeAnalytics(txs, latestInvestmentValue || 0, pd?.totalInv || 0);
  }

  // Bind advanced section open/close arrow via CSS class
  const advancedEl = document.getElementById('an-advanced') as HTMLDetailsElement | null;
  if (advancedEl && !(advancedEl as HTMLDetailsElement & { _arrowBound?: boolean })._arrowBound) {
    (advancedEl as HTMLDetailsElement & { _arrowBound?: boolean })._arrowBound = true;
    advancedEl.addEventListener('toggle', () => {
      advancedEl.classList.toggle('collapsed', !advancedEl.open);
    });
    // Sync initial state
    advancedEl.classList.toggle('collapsed', !advancedEl.open);
  }

  attachInfoTips(document.getElementById('analytics')!);
  document.getElementById('an-content')!.dataset.rendered = 'true';
}

// ── Portfolio growth chart ─────────────────────────────────

/** Growth, drawdown and rolling CAGR share a month axis: zoom, presets and hover move together. */
const TIMELINE_GROUP = 'an-timeline';

function _renderGrowthChart(snaps: Snapshot[]): void {
  if (snaps.length < 2) {
    disposeChart('c-an-growth');
    return;
  }

  const points = snaps.map((s) => [monthToTime(s.date), snapTotal(s)] as [number, number]);
  const months = snaps.map((s) => s.date);

  renderChart(
    'c-an-growth',
    ({ tokens: t, touch }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        formatter: axisTooltip({
          value: (v) => fmtEur2(v),
          hint: drillHint({ touch }, 'open this snapshot'),
        }),
      },
      xAxis: monthTimeAxis(),
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { formatter: fmtEurCompact },
      },
      series: [
        {
          name: 'Total net worth',
          type: 'line',
          data: points,
          showSymbol: points.length <= 24,
          symbolSize: 5,
          smooth: 0.3,
          lineStyle: { width: 2, color: t.brand },
          itemStyle: { color: t.brand },
          areaStyle: {
            origin: 'start',
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: toRgba(t.brand, 0.22) },
                { offset: 1, color: toRgba(t.brand, 0.02) },
              ],
            },
          },
        },
      ],
    }),
    {
      zoom: true,
      xAxisType: 'time',
      group: TIMELINE_GROUP,
      drill: { resolve: (v) => nearestMonth(v, months), select: drillToSnapshot },
    },
  );
}

// ── Contributions vs market chart ──────────────────────────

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

  const months = points.map((p) => fmtMon(p.month));

  renderChart(
    'c-an-contrib',
    ({ tokens: t }) => ({
      legend: { data: ['Contributed', 'Market movement'] },
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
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
      xAxis: { type: 'category', data: months, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      series: [
        {
          name: 'Contributed',
          type: 'bar',
          stack: 'contrib',
          data: points.map((p) => p.contributed),
          itemStyle: { color: t.brand },
          emphasis: { focus: 'series' },
        },
        {
          name: 'Market movement',
          type: 'bar',
          stack: 'contrib',
          // Per-bar sign colour; the series colour (legend swatch) stays the positive one.
          itemStyle: { color: t.pos },
          data: points.map((p) => ({
            value: p.market,
            itemStyle: { color: p.market >= 0 ? t.pos : t.neg },
          })),
          emphasis: { focus: 'series' },
        },
      ],
    }),
    {
      zoom: true,
      xAxisType: 'category',
    },
  );
}

// ── Monthly return heatmap ─────────────────────────────────

/** Years per page: older years are reached with the pager, so 40 years stay readable. */
const HEATMAP_PAGE_SIZE = 5;
const HEATMAP_MIN_MONTHS = 24;
const HEATMAP_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const HEATMAP_DISCLAIMER =
  'Heatmap colors are descriptive only and should not be used for short-term timing decisions.';

/** Heatmap and annual table share the pager: both show the years of the current page. */
function _renderReturnsPage(monthlyReturns: InvestmentReturnPoint[]): void {
  _renderAnnualTable(monthlyReturns, _renderHeatmap(monthlyReturns));
}

/** Render the current heatmap page; returns its years, or null while the heatmap is locked. */
function _renderHeatmap(
  monthlyReturns: { date: string; startValue: number; return: number }[],
): number[] | null {
  const heatmapEl = document.getElementById('an-heatmap');
  const noteEl = document.getElementById('an-heatmap-note');
  const footerEl = document.getElementById('an-heatmap-footer');
  const pagerEl = document.getElementById('an-heatmap-pager');
  const wrap = document.getElementById('c-an-heatmap-wrap');
  if (!heatmapEl || !wrap) return null;

  const weighted = weightedMonthlyReturns(monthlyReturns);
  const locked = (message: string) => {
    heatmapEl.innerHTML = `<p class="note">${message}</p>`;
    heatmapEl.style.display = '';
    if (noteEl) noteEl.style.display = 'none';
    if (pagerEl) pagerEl.style.display = 'none';
    if (footerEl) footerEl.textContent = HEATMAP_DISCLAIMER;
    wrap.style.display = 'none';
    disposeChart('c-an-heatmap');
  };
  if (weighted.length === 0) {
    locked('Add more consecutive monthly investment snapshots to see the return heatmap.');
    return null;
  }
  if (weighted.length < HEATMAP_MIN_MONTHS) {
    locked('Heatmap unlocks after 24 valid monthly investment-return periods are available.');
    return null;
  }

  heatmapEl.innerHTML = '';
  heatmapEl.style.display = 'none';
  if (noteEl) {
    noteEl.textContent =
      'Cells show cash-flow-adjusted monthly returns. Color strength also weights starting investment value.';
    noteEl.style.display = '';
  }
  if (footerEl)
    footerEl.textContent =
      'Blank = unknown, not 0%. Year totals compound available returns; * = partial year. Colors are descriptive, not trading signals.';

  // One colour scale across every page so the same return looks the same on all pages.
  const maxAbs = Math.max(...weighted.map((m) => Math.abs(m.weightedReturn)), 0.001);
  const allYears = Array.from(new Set(weighted.map((m) => m.year))).sort((a, b) => a - b);
  const totalPages = Math.max(1, Math.ceil(allYears.length / HEATMAP_PAGE_SIZE));
  _heatmapPage = Math.min(Math.max(_heatmapPage, 0), totalPages - 1);
  const end = allYears.length - _heatmapPage * HEATMAP_PAGE_SIZE;
  const years = allYears.slice(Math.max(0, end - HEATMAP_PAGE_SIZE), end);

  const prevBtn = document.getElementById('an-heatmap-prev') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('an-heatmap-next') as HTMLButtonElement | null;
  const pageLabelEl = document.getElementById('an-heatmap-page-label');
  if (pagerEl) pagerEl.style.display = totalPages > 1 ? 'flex' : 'none';
  if (pageLabelEl)
    pageLabelEl.textContent =
      years.length === 1 ? String(years[0]) : `${years[0]}\u2013${years[years.length - 1]}`;
  if (prevBtn) prevBtn.disabled = _heatmapPage >= totalPages - 1;
  if (nextBtn) nextBtn.disabled = _heatmapPage <= 0;

  const annual = new Map(
    annualReturnsFromMonthlyReturns(monthlyReturns).map((a) => [a.year, a] as const),
  );
  const cells = weighted.filter((m) => years.includes(m.year));
  const pct = (r: number, digits = 1) => `${r > 0 ? '+' : ''}${(r * 100).toFixed(digits)}%`;
  const yearTotal = (y: number) => {
    const a = annual.get(y);
    return a ? `${pct(a.return)}${a.isPartial ? '*' : ''}` : '-';
  };

  wrap.style.display = '';
  const rowH = wrap.clientWidth > 0 && wrap.clientWidth < 480 ? 26 : 30;
  // Inline !important beats the fixed chart heights of the small-screen media queries.
  wrap.style.setProperty('height', `${years.length * rowH + 76}px`, 'important');

  renderChart(
    'c-an-heatmap',
    ({ tokens: t, compact, width }) => {
      const gridLeft = compact ? 34 : 44;
      const gridRight = compact ? 50 : 64;
      // Very narrow phones: cells are too small for numbers; colour + tooltip carry the value.
      const showLabels = !width || (width - gridLeft - gridRight) / 12 >= 18;
      const yearLabelGap = 6;
      return {
        tooltip: {
          trigger: 'item',
          confine: true,
          formatter: (p: unknown) => {
            const [mo, row] = (p as { value: number[] }).value;
            const year = years[row];
            const m = cells.find((w) => w.year === year && w.month === mo + 1);
            if (!m) return '';
            return `<div class="ec-tt-title">${HEATMAP_MONTHS[mo]} ${year}</div>${pct(m.return, 2)}<div style="color:var(--ink-3)">Start value ${fmtEur2(m.startValue)}</div>`;
          },
        },
        grid: { left: gridLeft, right: gridRight, top: 22, bottom: 40 },
        // Header for the year-total column, on the same row as the month labels.
        graphic: width
          ? [
              {
                type: 'text',
                left: width - gridRight + yearLabelGap,
                top: 4,
                silent: true,
                style: {
                  text: 'Year',
                  fill: t.ink3,
                  fontSize: 11,
                  fontFamily: t.fontFamily,
                },
              },
            ]
          : [],
        xAxis: {
          type: 'category',
          position: 'top',
          data: HEATMAP_MONTHS.map((m) => (compact ? m[0] : m)),
          splitArea: { show: false },
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: t.ink3, fontSize: 11, interval: 0 },
        },
        yAxis: [
          {
            type: 'category',
            data: years.map(String),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: t.ink2, fontWeight: 500, fontSize: compact ? 10 : 12 },
          },
          {
            type: 'category',
            position: 'right',
            data: years.map(yearTotal),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              fontSize: compact ? 10 : 11,
              fontWeight: 600,
              margin: yearLabelGap,
              color: (_v?: string | number, i?: number) =>
                (annual.get(years[i ?? 0])?.return ?? 0) >= 0 ? t.pos : t.neg,
            },
          },
        ],
        visualMap: {
          type: 'continuous',
          seriesIndex: 0,
          dimension: 2,
          min: -1,
          max: 1,
          calculable: false,
          orient: 'horizontal',
          left: 'center',
          bottom: 4,
          itemWidth: 10,
          itemHeight: compact ? 140 : 200,
          text: [pct(maxAbs), pct(-maxAbs)],
          textStyle: { color: t.ink3, fontSize: 10 },
          inRange: { color: [t.neg, toRgba(t.neg, 0.12), t.line, toRgba(t.pos, 0.12), t.pos] },
        },
        series: [
          {
            type: 'heatmap',
            name: 'Monthly return',
            itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 4 },
            emphasis: { itemStyle: { borderColor: t.ink, borderWidth: 1 } },
            label: {
              show: showLabels,
              fontSize: compact ? 8 : 10,
              fontWeight: 500,
              formatter: (p: unknown) => {
                const r = ((p as { value: number[] }).value[3] ?? 0) * 100;
                return compact ? r.toFixed(Math.abs(r) >= 10 ? 0 : 1) : pct(r / 100);
              },
            },
            data: cells.map((m) => {
              const v = m.weightedReturn / maxAbs;
              return {
                value: [m.month - 1, years.indexOf(m.year), v, m.return],
                label: { color: Math.abs(v) > 0.72 ? '#fff' : t.ink },
              };
            }),
          },
        ],
      };
    },
    { toolbox: false },
  );
  return years;
}

function _attachHeatmapPager(monthlyReturns: InvestmentReturnPoint[]): void {
  const prevBtn = document.getElementById('an-heatmap-prev');
  const nextBtn = document.getElementById('an-heatmap-next');
  if (prevBtn) {
    prevBtn.onclick = () => {
      _heatmapPage++;
      _renderReturnsPage(monthlyReturns);
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      _heatmapPage = Math.max(0, _heatmapPage - 1);
      _renderReturnsPage(monthlyReturns);
    };
  }
}

// ── Annual returns table ───────────────────────────────────

/**
 * Annual summary for the years on the current heatmap page: compounded return with a
 * zero-centred bar, market gain (value change not explained by external flows), net
 * contributions and how many months the year covers. Hidden while the heatmap is locked.
 */
function _renderAnnualTable(monthlyReturns: InvestmentReturnPoint[], years: number[] | null): void {
  const el = document.getElementById('an-annual-table');
  const card = document.getElementById('an-annual-table-card');
  if (!el || !card) return;
  if (!years || years.length === 0) {
    card.style.display = 'none';
    el.innerHTML = '';
    return;
  }
  card.style.display = '';

  const money = new Map<number, { market: number; flows: number }>();
  for (const p of monthlyReturns) {
    const year = Number(p.date.slice(0, 4));
    const m = money.get(year) ?? { market: 0, flows: 0 };
    m.market += p.endValue - p.startValue - p.externalFlow;
    m.flows += p.externalFlow;
    money.set(year, m);
  }
  const rows = annualReturnsFromMonthlyReturns(monthlyReturns)
    .filter((row) => years.includes(row.year))
    .reverse();
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.return)), 0.001);
  const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
  const pct = (r: number) =>
    `${r > 0 ? '+' : r < 0 ? '\u2212' : ''}${Math.abs(r * 100).toFixed(1)}%`;

  const body = rows
    .map((row) => {
      const m = money.get(row.year) ?? { market: 0, flows: 0 };
      const width = Math.max((Math.abs(row.return) / maxAbs) * 50, row.return ? 2 : 0);
      const side = row.return < 0 ? 'right:50%' : 'left:50%';
      const months = row.isPartial
        ? `<span class="an-annual-months">${row.monthsCount} of 12 months</span>`
        : '';
      return `<tr>
        <th scope="row">${row.year}${months}</th>
        <td class="an-annual-return ${tone(row.return)}"><span class="an-annual-bar" aria-hidden="true"><span style="${side};width:${width.toFixed(1)}%"></span></span><span>${pct(row.return)}</span></td>
        <td class="num ${tone(m.market)}">${esc(fmtEurSigned(m.market))}</td>
        <td class="num">${esc(fmtEurSigned(m.flows))}</td>
      </tr>`;
    })
    .join('');

  el.innerHTML = `<table class="an-annual">
    <thead>
      <tr>
        <th scope="col">Year</th>
        <th scope="col">Return${infoTip('Cash-flow-adjusted return compounded from the available months of that year. The bar is scaled to the largest return on this page; losses extend left, gains right.')}</th>
        <th scope="col" class="num">Market gain${infoTip('Change in investment value that is not explained by deposits or withdrawals: price moves, dividends and interest kept in the accounts.')}</th>
        <th scope="col" class="num">Net added${infoTip('Recorded deposits minus withdrawals into investment accounts during the year.')}</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
  </table>`;
}

// ── Allocation donuts ──────────────────────────────────────

type AllocSlice = { label: string; value: number; color: string };
type AcctDim = 'acct' | 'country' | 'group' | 'type';
type HoldDim = 'class' | 'region' | 'holding';

const _ACCT_DIMS: { id: AcctDim; label: string; noun: string }[] = [
  { id: 'acct', label: 'Account', noun: 'account' },
  { id: 'country', label: 'Country', noun: 'country' },
  { id: 'group', label: 'Group', noun: 'group' },
  { id: 'type', label: 'Type', noun: 'type' },
];
const _HOLD_DIMS: { id: HoldDim; label: string; noun: string }[] = [
  { id: 'class', label: 'Asset class', noun: 'asset class' },
  { id: 'region', label: 'Region', noun: 'region' },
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
    let label: string;
    if (dim === 'holding') {
      label = h.shortName || h.name || h.isin;
    } else {
      const key = (dim === 'class' ? h.assetClass : h.region) || 'Other';
      label = key.charAt(0).toUpperCase() + key.slice(1);
    }
    const existing = buckets.get(label);
    if (existing) {
      existing.value += value;
    } else {
      buckets.set(label, { value, color: h.color || '#888' });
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
        color: a.color || '#888',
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
      buckets.set(label, { value, color: a.color || '#888' });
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

function _renderAcctAllocation(): void {
  const slices = _acctSlices().filter((s) => s.value > 0);
  const noun = _ACCT_DIMS.find((d) => d.id === _acctGroupDim)?.noun ?? 'account';
  _renderAllocDonut('acct', slices, `Allocation by ${noun}`);

  const wrapEl = document.getElementById('an-alloc-acct-toggle-wrap') as
    (HTMLElement & { _acctBound?: boolean }) | null;
  if (!wrapEl) return;
  wrapEl.innerHTML = `<div class="range-toggle alloc-dims" role="group" aria-label="Group accounts by">${_ACCT_DIMS
    .map(
      (d) =>
        `<button type="button" class="btn btn-sm btn-ghost${_acctGroupDim === d.id ? ' active' : ''}" data-acct-group="${d.id}" aria-pressed="${_acctGroupDim === d.id}">${d.label}</button>`,
    )
    .join('')}</div>`;
  if (!wrapEl._acctBound) {
    wrapEl._acctBound = true;
    wrapEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-acct-group]');
      if (!btn) return;
      const next = btn.dataset.acctGroup as AcctDim;
      if (_acctGroupDim === next) return;
      _acctGroupDim = next;
      _renderAcctAllocation();
    });
  }
}

function _renderHoldAllocation(holdings: Holding[], pd: PortfolioData | null): void {
  const dim = _resolvedHoldDim(holdings, pd);
  const slices = _getHoldingSlices(holdings, pd, dim, _holdIncludeInactive);
  const noun = _HOLD_DIMS.find((d) => d.id === dim)?.noun ?? 'asset class';
  _renderAllocDonut('hold', slices, `Holdings by ${noun}`);
  const emptyEl = document.getElementById('an-alloc-hold-empty');
  if (emptyEl) {
    const hasPurchases = Object.values(pd?.etfs ?? {}).some((e) => e.cost > 0);
    emptyEl.textContent = hasPurchases
      ? 'Add or activate your holdings in Settings to see this breakdown.'
      : 'No holding purchases to break down yet.';
  }

  const wrapEl = document.getElementById('an-alloc-hold-toggle-wrap') as
    (HTMLElement & { _holdBound?: boolean }) | null;
  if (!wrapEl) return;
  const showInactive = _hasInactiveHoldingCost(holdings, pd);
  wrapEl.innerHTML = `<div class="range-toggle alloc-dims" role="group" aria-label="Group holdings by">${_HOLD_DIMS
    .map(
      (d) =>
        `<button type="button" class="btn btn-sm btn-ghost${dim === d.id ? ' active' : ''}" data-hold-dim="${d.id}" aria-pressed="${dim === d.id}">${d.label}</button>`,
    )
    .join('')}</div>${
    showInactive
      ? `<button type="button" class="btn btn-sm btn-ghost alloc-inactive${_holdIncludeInactive ? ' active' : ''}" data-hold-inactive title="${_holdIncludeInactive ? 'Inactive holdings are included in this donut' : 'Only active holdings are shown'}">${_holdIncludeInactive ? 'Hide inactive' : 'Include inactive'}</button>`
      : ''
  }`;
  if (!wrapEl._holdBound) {
    wrapEl._holdBound = true;
    wrapEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const dimBtn = target.closest<HTMLElement>('[data-hold-dim]');
      if (dimBtn) {
        _holdDim = dimBtn.dataset.holdDim as HoldDim;
      } else if (target.closest('[data-hold-inactive]')) {
        _holdIncludeInactive = !_holdIncludeInactive;
      } else {
        return;
      }
      _renderHoldAllocation(getHoldings(), _lastPd);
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
const DONUT_HEAD = 32;
const DONUT_HOVER_GROW = 3;
const DONUT_LEGEND_GAP = 7;
/** Legend row pitch (measured): 12px text line + gap. */
const DONUT_LEGEND_ROW = 12 + DONUT_LEGEND_GAP;
const DONUT_MAX_H = 260;

/** Outer radius: the ring gets ~40% of the width, capped so both panels match, and fits the height. */
function _donutOuter(width: number, bodyH: number): number {
  const ringW = Math.round(width * 0.4);
  return Math.max(30, Math.floor(Math.min(ringW / 2 - 4, bodyH / 2 - 4 - DONUT_HOVER_GROW, 84)));
}

/** Shared donut: ring on the left, legend with right-aligned shares on the right, total inside. */
function _renderAllocDonut(key: 'acct' | 'hold', slices: AllocSlice[], seriesName: string): void {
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
  // Fit the content area (below the toolbox row) to the taller of ring and legend, so there is no
  // empty band under short legends. The wrap's `chart-tools` bottom padding hosts the toolbox row.
  const wrapW = wrap?.clientWidth || 320;
  const ringD = 2 * _donutOuter(wrapW, Infinity) + 2 * DONUT_HOVER_GROW;
  const legendH = slices.length * DONUT_LEGEND_ROW - DONUT_LEGEND_GAP;
  wrap?.style.setProperty(
    '--chart-fit-h',
    `${Math.min(DONUT_MAX_H, Math.max(ringD, legendH) + 8)}px`,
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
      const h = host?.clientHeight || 165 + DONUT_HEAD;
      // Content area under the toolbox row; ring and legend are centred in it.
      const bodyH = Math.max(40, h - DONUT_HEAD);
      const ringW = Math.round(w * 0.4);
      const outer = _donutOuter(w, bodyH);
      const cx = Math.round(ringW / 2);
      const cy = Math.round(DONUT_HEAD + bodyH / 2);
      const legendTop = DONUT_HEAD + Math.max(0, Math.round((bodyH - legendH) / 2));
      const legendLeft = ringW + 10;
      // Capped so shares stay next to their names on wide panels.
      const legendW = Math.max(90, Math.min(300, w - legendLeft));
      const shareW = 46;
      const nameW = legendW - 20 - shareW;
      const nameFont = `12px ${t.fontFamily}`;
      return {
        // Total pinned to the ring centre; a series label would be re-laid out on hover.
        graphic: [
          {
            type: 'text',
            x: cx,
            y: cy,
            silent: true,
            z: 10,
            style: {
              text: `{v|${fmtEurCompact(total)}}\n{l|total}`,
              align: 'center',
              verticalAlign: 'middle',
              rich: {
                v: {
                  fontSize: outer < 50 ? 11 : 13,
                  fontWeight: 600,
                  fill: t.ink,
                  lineHeight: 18,
                  align: 'center',
                  fontFamily: t.fontFamily,
                },
                l: { fontSize: 10, fill: t.ink4, align: 'center', fontFamily: t.fontFamily },
              },
            },
          },
        ],
        tooltip: {
          trigger: 'item',
          confine: true,
          formatter: (p: unknown) => {
            const it = p as { marker?: string; name?: string; value?: number };
            return `<div class="ec-tt"><div class="ec-tt-row">${it.marker ?? ''}<span class="ec-tt-name">${esc(it.name ?? '')}</span><span class="ec-tt-val">${esc(fmtEur(Number(it.value)))}</span></div><div class="ec-tt-row"><span class="ec-tt-name">Share</span><span class="ec-tt-val">${esc(share(Number(it.value)))}</span></div></div>`;
          },
        },
        legend: {
          orient: 'vertical',
          left: legendLeft,
          top: legendTop,
          padding: 0,
          width: legendW,
          itemGap: 7,
          tooltip: { show: true },
          formatter: (name: string) =>
            `{n|${plain(_fitText(name, nameW - 6, nameFont))}}{s|${share(byName.get(name) ?? 0)}}`,
          textStyle: {
            rich: {
              n: { width: nameW, fontSize: 12, lineHeight: 12, color: t.ink2 },
              s: { width: shareW, align: 'right', color: t.ink4, fontSize: 11, lineHeight: 12 },
            },
          },
        },
        series: [
          {
            name: seriesName,
            type: 'pie',
            radius: [Math.round(outer * 0.66), outer],
            center: [cx, cy],
            padAngle: slices.length > 1 ? 1 : 0,
            itemStyle: { borderColor: t.surface, borderWidth: slices.length > 1 ? 2 : 0 },
            label: { show: false },
            emphasis: { scale: true, scaleSize: DONUT_HOVER_GROW, label: { show: false } },
            labelLine: { show: false },
            data: slices.map((s) => ({
              name: s.label,
              value: s.value,
              itemStyle: { color: safeColor(s.color) },
            })),
          },
        ],
      };
    },
    { valueFormatter: fmtEur2 },
  );
}

// ── Drawdown chart ─────────────────────────────────────────

function _renderDrawdownChart(series: { date: string; drawdown: number }[]): void {
  const card = document.getElementById('an-drawdown-card');
  if (!document.getElementById('c-an-drawdown') || !card) return;
  if (series.length < 2) {
    disposeChart('c-an-drawdown');
    card.style.display = 'none';
    return;
  }
  card.style.display = '';

  const points = series.map((p) => [monthToTime(p.date), p.drawdown * 100] as [number, number]);
  const pct = (v: number) => `${v.toFixed(1)}%`;
  const hasDrawdown = points.some((p) => p[1] < 0);

  renderChart(
    'c-an-drawdown',
    ({ tokens: t }) => ({
      tooltip: { trigger: 'axis', confine: true, valueFormatter: (v) => pct(Number(v)) },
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
          data: points,
          showSymbol: false,
          smooth: 0.3,
          lineStyle: { width: 1.5, color: t.neg },
          itemStyle: { color: t.neg },
          areaStyle: { color: toRgba(t.neg, 0.2) },
          markPoint: hasDrawdown
            ? {
                symbol: 'pin',
                symbolSize: 34,
                itemStyle: { color: t.neg },
                label: {
                  color: '#fff',
                  fontSize: 9,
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

// ── Rolling CAGR chart ─────────────────────────────────────

function _renderRollingCagrChart(
  monthlyReturns: { date: string; startValue: number; return: number }[],
): void {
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
      noteEl.textContent = `${cur}/${WINDOW} monthly investment periods recorded. Rolling 3-year investment CAGR requires 36 periods of consecutive return history.`;
      noteEl.style.display = '';
    } else {
      noteEl.style.display = 'none';
    }
  }

  const wrap = host.closest('.chart-wrap') as HTMLElement | null;
  if (points.length === 0) {
    disposeChart('c-an-rolling-cagr');
    if (wrap) wrap.style.display = 'none';
    return;
  }
  if (wrap) wrap.style.display = '';

  const data = points.map((p) => [monthToTime(p.month), p.cagr * 100] as [number, number]);
  const pct = (v: number) => `${v.toFixed(1)}%`;

  renderChart(
    'c-an-rolling-cagr',
    ({ tokens: t }) => ({
      tooltip: { trigger: 'axis', confine: true, valueFormatter: (v) => pct(Number(v)) },
      xAxis: monthTimeAxis(),
      yAxis: { type: 'value', scale: true, axisLabel: { formatter: (v: number) => fmtPctAxis(v) } },
      series: [
        {
          name: 'Rolling 3Y CAGR',
          type: 'line',
          data,
          showSymbol: data.length <= 24,
          symbolSize: 4,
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
      zoom: data.length > 12,
      xAxisType: 'time',
      valueFormatter: pct,
      group: TIMELINE_GROUP,
    },
  );
}

// ── Income analytics ───────────────────────────────────────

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
  const priorWindowMonth = metrics.asOfMonth ? _shiftMonth(metrics.asOfMonth, -12) : null;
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
        sub: throughLabel,
      },
      ...(metrics.yieldPct !== null
        ? [
            {
              label: `Recorded income / investment value${infoTip('Trailing 12-month recorded dividend and interest income divided by latest investment-account value. Income can include interest outside investment accounts, so the numerator and denominator may cover different accounts.')}`,
              value: fmtPctNeg(metrics.yieldPct * 100),
              sub: metrics.asOfMonth
                ? `trailing 12M as of ${fmtMon(metrics.asOfMonth)} / investment value`
                : 'trailing 12M / investment value',
            },
          ]
        : []),
      ...(metrics.yieldOnCost !== null
        ? [
            {
              label: `Recorded income / purchase cost${infoTip('Trailing 12-month recorded dividend and interest income divided by remaining purchase cost basis, not lifetime contributions.')}`,
              value: fmtPctNeg(metrics.yieldOnCost * 100),
              sub: 'trailing 12M / cost basis',
            },
          ]
        : []),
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
              label: `Income CAGR${infoTip('Annualized change between first and latest recorded calendar-year income totals. Either year may be partial, materially distorting the rate. This is not a forecast.')}`,
              value: fmtPctNeg(metrics.dividendCagr * 100),
              valueClass: metrics.dividendCagr >= 0 ? 'pos' : 'neg',
              sub: 'annual income growth rate',
            },
          ]
        : []),
    ],
    { result: false },
  );

  _renderIncomeChart(metrics.monthlyBreakdown);
}

function _renderIncomeChart(monthlyBreakdown: { month: string; amount: number }[]): void {
  if (!document.getElementById('c-an-income')) return;
  if (monthlyBreakdown.length === 0) {
    disposeChart('c-an-income');
    return;
  }
  const months = monthlyBreakdown.map((p) => fmtMon(p.month));
  const n = months.length;

  renderChart(
    'c-an-income',
    ({ tokens: t, touch }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
          value: (v) => fmtEur2(v),
          hint: drillHint({ touch }, "see this month's transactions"),
        }),
      },
      xAxis: { type: 'category', data: months, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      series: [
        {
          name: 'Income',
          type: 'bar',
          data: monthlyBreakdown.map((p) => p.amount),
          itemStyle: { color: t.pos, borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 28,
        },
      ],
    }),
    {
      zoom: n > 12,
      xAxisType: 'category',
      // Opens on the last year; zoom out (slider / pinch) for the full history.
      window: n > 12 ? { startValue: n - 12, endValue: n - 1 } : undefined,
      drill: {
        resolve: (v) => monthlyBreakdown[Math.round(v)]?.month ?? null,
        select: (month) => drillToTransactions(month),
      },
    },
  );
}
