import { t } from '../i18n';
import { DEFAULT_ITEM_COLOR } from '../colors';
import { allocationGroup, type AllocationDim } from '../model/allocation';
import { renderReturns } from './returns';
import { valuedPositions } from './portfolio';
import { aggregatePositionValues } from '../model/snapshotPositions';
import { shiftMonth, monthRange, missingMonths } from '../model/monthCalendar';
import { holdingColor, fmtFixed } from '../utils';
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
  mixedBasisNote,
  annualizedReturnFromMonthlyReturns,
} from '../model/insights';
import { getAccounts, getHoldings, getNumberSetting, getSettings } from '../store/config';
import { combinedCashAccount, SNAPSHOT_MAPPINGS_KEY } from '../import/snapshotMapping';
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
    const label = (a.country || '').trim() || t.analytics.unspecified;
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
    const label = (a.group || '').trim() || t.analytics.unspecified;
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
  showNote('an-gap-warn', missing > 0 ? t.analytics.gapAccuracy(missing) : '');
  const accounts = getAccounts();
  const holdings = getHoldings();
  const riskFreeRate = getNumberSetting('riskFreeRate', 2) / 100;

  const s = snaps[snaps.length - 1];
  const total = snapTotal(s);
  const firstTotal = snapTotal(snaps[0]);
  const firstDate = snaps[0]?.date || '';
  const latestDate = s.date || '';
  const monthsSpan = monthsBetween(firstDate, latestDate);

  const perfData = buildInvestmentPerformanceData(snaps, txs, accounts, {
    combinedAccount: combinedCashAccount(getSettings()[SNAPSHOT_MAPPINGS_KEY]),
  });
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
  showNote('an-basis-note', noDeposits ? '' : mixedBasisNote(perfData.monthlyReturns, txs));
  showNote('an-jumps-note', noDeposits ? '' : unexplainedJumpNote(perfData.monthlyReturns));

  document.getElementById('an-kpis-l1')!.innerHTML = `
    ${kpiTile({
      label: `${t.analytics.netWorthChange}${infoTip(t.analytics.netWorthChangeTip)}`,
      value: netWorthGainVal !== null ? fmtEurNeg(netWorthGainVal, 2) : '-',
      valueClass: netWorthGainVal === null ? '' : netWorthGainVal >= 0 ? 'pos' : 'neg',
      sub: netWorthGainVal !== null ? t.analytics.since(fmtMon(firstDate)) : t.analytics.needsTwo,
    })}
    ${kpiTile({
      label: `${t.analytics.twr}${infoTip(t.analytics.twrTip)}`,
      value: twrVal !== null ? fmtPctNeg(twrVal * 100) : '-',
      valueClass: twrVal === null ? '' : twrVal >= 0 ? 'pos' : 'neg',
      sub:
        twrVal !== null
          ? t.analytics.twrSub(monthlySteps.length, monthlySteps.length < 24)
          : t.analytics.noHistory,
    })}
    ${kpiTile({
      label: `${t.analytics.irr}${infoTip(t.analytics.irrTip)}`,
      value: irrVal !== null ? fmtPctNeg(irrVal * 100) : '-',
      valueClass: irrVal === null ? '' : irrVal >= 0 ? 'pos' : 'neg',
      sub: irrVal !== null ? t.analytics.irrSub(monthsSpan < 24) : t.analytics.irrNeeds,
    })}
    ${kpiTile({
      label: perPosition
        ? `${t.analytics.unrealized}${infoTip(t.analytics.unrealizedTip)}`
        : `${t.analytics.aboveCost}${infoTip(t.analytics.aboveCostTip)}`,
      value: gainVal !== null ? fmtEurNeg(gainVal, 2) : '-',
      valueClass: gainVal === null ? '' : gainVal >= 0 ? 'pos' : 'neg',
      sub:
        gainVal !== null
          ? t.analytics.purchaseCost(fmtEur2(perPosition ? positions.cost : pd!.totalInv))
          : t.analytics.importToCalculate,
    })}
  `;

  document.getElementById('an-kpis-l2')!.innerHTML = kpiGroup(
    t.analytics.totalBalance,
    [
      {
        label: `${t.analytics.balanceChange}${infoTip(t.analytics.balanceChangeTip)}`,
        value: totalReturnVal !== null ? fmtPctNeg(totalReturnVal * 100) : '-',
        valueClass: totalReturnVal === null ? '' : totalReturnVal >= 0 ? 'pos' : 'neg',
        sub: totalReturnVal !== null ? t.analytics.since(fmtMon(firstDate)) : t.analytics.needsTwo,
      },
      {
        label: `${t.analytics.changeThisYear}${infoTip(t.analytics.changeThisYearTip)}`,
        value: ytdVal !== null ? fmtPctNeg(ytdVal * 100) : '-',
        valueClass: ytdVal === null ? '' : ytdVal >= 0 ? 'pos' : 'neg',
        sub:
          ytdVal !== null
            ? t.analytics.since(fmtMon(ytdBaseline(snaps)!.date))
            : t.analytics.needsPriorYear,
      },
      {
        label: `${t.analytics.cagr}${infoTip(t.analytics.cagrTip)}`,
        value: cagrVal !== null ? fmtPctNeg(cagrVal * 100) : '-',
        valueClass: cagrVal === null ? '' : cagrVal >= 0 ? 'pos' : 'neg',
        sub:
          cagrVal !== null
            ? t.analytics.cagrSub(monthsSpan, monthsSpan < 24)
            : t.analytics.monthsRecorded(monthsSpan),
      },
      ...(yoyAbs !== null
        ? [
            {
              label: `${t.analytics.yoy}${infoTip(t.analytics.yoyTip)}`,
              value: fmtEurSigned(yoyAbs, 2),
              valueClass: yoyAbs >= 0 ? 'pos' : 'neg',
              sub: t.analytics.versus(
                yoyPct !== null ? fmtPctSigned(yoyPct) : '-',
                fmtMon(yoyData!.snap.date),
              ),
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
      insightEl.textContent = t.analytics.gainInsight(fmtEurNeg(added, 0), fmtEurNeg(market, 0));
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
      riskMetricsNoteEl.textContent = t.analytics.riskNeeds(investmentReturnCount);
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
          t.analytics.investmentRisk,
          [
            {
              label: `${t.analytics.volatility}${infoTip(t.analytics.volatilityTip)}`,
              value: volResult.annualized !== null ? fmtPctNeg(volResult.annualized * 100) : '-',
              valueClass: '',
              sub: volResult.annualized !== null ? t.analytics.perYearAll : t.analytics.needsData,
            },
            {
              label: `${t.analytics.biggestFall}${infoTip(t.analytics.biggestFallTip)}`,
              value: dd !== null ? (dd === 0 ? '0%' : fmtPctNeg(dd * 100)) : '-',
              valueClass: dd === null ? '' : dd < 0 ? 'neg' : '',
              sub: dd !== null ? t.analytics.maxDrawdownAll : t.analytics.needsData,
            },
          ],
          { result: false },
        )}
        ${kpiGroup(
          t.analytics.ratios,
          [
            {
              label: `${t.analytics.calmar}${infoTip(t.analytics.calmarTip)}`,
              value: calmar !== null ? fmtFixed(calmar, 2) : '-',
              valueClass: calmar === null ? '' : calmar >= 0 ? 'pos' : 'neg',
              sub: calmar !== null ? t.analytics.calmarSub : t.analytics.needsData,
            },
            {
              label: `${t.analytics.sharpe}${infoTip(t.analytics.sharpeTip)}`,
              value: sharpe !== null ? fmtFixed(sharpe, 2) : '-',
              valueClass: '',
              sub:
                sharpe !== null
                  ? t.analytics.safeRate(fmtFixed(riskFreeRate * 100, 2))
                  : t.analytics.needsData,
            },
            {
              label: `${t.analytics.sortino}${infoTip(t.analytics.sortinoTip)}`,
              value: sortino !== null ? fmtFixed(sortino, 2) : '-',
              valueClass: '',
              sub: sortino !== null ? t.analytics.sortinoSub : t.analytics.needsData,
            },
            {
              label: `${t.analytics.typicalDip}${infoTip(t.analytics.typicalDipTip)}`,
              value:
                avgDD !== null && avgDD < 0 ? fmtPctNeg(avgDD * 100) : avgDD === 0 ? '0%' : '-',
              valueClass: avgDD !== null && avgDD < 0 ? 'neg' : '',
              sub: avgDD !== null ? t.analytics.belowHigh : t.analytics.needsData,
            },
            {
              label: `${t.analytics.longestWait}${infoTip(t.analytics.longestWaitTip)}`,
              value: ddDur > 0 || ddResult.series.length > 0 ? t.analytics.monthsShort(ddDur) : '-',
              valueClass: '',
              sub: ddDur > 0 ? t.analytics.monthsBelow : t.analytics.noDrawdown,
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
          : now < 0
            ? t.analytics.fallStill(fmtPctVal(Math.abs(dd * 100)), fmtPctVal(Math.abs(now * 100)))
            : t.analytics.fallRecovered(fmtPctVal(Math.abs(dd * 100)));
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
      ? t.analytics.covers(label, covers.months)
      : view.title(label);
  };

  renderChart(
    'c-an-contrib',
    ({ tokens: c }) => ({
      legend: { data: [t.analytics.contributed, t.analytics.marketMovement] },
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
          title,
          value: (v, name) => (name === t.analytics.contributed ? fmtEur2(v) : fmtEurSigned(v, 2)),
          footer: (vals) => ({
            label: t.analytics.total,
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
          name: t.analytics.contributed,
          type: 'bar',
          stack: 'contrib',
          barMaxWidth: 28,
          data: orEmpty(contributed),
          itemStyle: { color: c.brand },
          emphasis: { focus: 'series' },
        },
        {
          name: t.analytics.marketMovement,
          type: 'bar',
          stack: 'contrib',
          // Per-bar sign colour; the series colour leads the split legend swatch.
          itemStyle: { color: c.pos },
          barMaxWidth: 28,
          data: orEmpty(market).map((value) => ({
            value,
            itemStyle: { color: (value ?? 0) >= 0 ? c.pos : c.neg },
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

const _ACCT_DIMS = (['acct', 'country', 'group', 'type'] as const).map((id) => ({
  id,
  label: t.analytics.groupDims[id],
}));
const _HOLD_DIMS = (['class', 'region', 'type', 'holding'] as const).map((id) => ({
  id,
  label: t.analytics.holdDims[id],
}));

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
    const label = raw
      ? (t.analytics.accountTypeNames[raw] ?? raw.charAt(0).toUpperCase() + raw.slice(1))
      : t.analytics.unspecified;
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
      b.title = on ? t.analytics.inactiveIncluded : t.analytics.activeOnly;
    }
  });
}

function _renderAcctAllocation(): void {
  const slices = _acctSlices().filter((s) => s.value > 0);
  _renderAllocBar('acct', slices, t.analytics.accountsBy[_acctGroupDim]);

  const wrapEl = document.getElementById('an-alloc-acct-toggle-wrap') as
    | (HTMLElement & { _acctBound?: boolean })
    | null;
  if (!wrapEl) return;
  _syncToggle(
    wrapEl,
    'acct',
    `<div class="range-toggle segmented alloc-dims" role="group" aria-label="${t.analytics.groupAccounts}">${_ACCT_DIMS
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
  _renderAllocBar('hold', slices, t.analytics.holdingsBy[dim]);
  const emptyEl = document.getElementById('an-alloc-hold-empty');
  if (emptyEl) {
    const hasPurchases = Object.values(pd?.etfs ?? {}).some((e) => e.cost > 0);
    emptyEl.textContent = hasPurchases ? t.analytics.addHoldings : t.analytics.noPurchases;
  }

  const wrapEl = document.getElementById('an-alloc-hold-toggle-wrap') as
    | (HTMLElement & { _holdBound?: boolean })
    | null;
  if (!wrapEl) return;
  const inactiveBtn = document.getElementById('an-alloc-hold-inactive') as HTMLButtonElement | null;
  if (inactiveBtn) {
    inactiveBtn.hidden = !_hasInactiveHoldingCost(holdings, pd);
    inactiveBtn.textContent = _holdIncludeInactive
      ? t.analytics.hideInactive
      : t.analytics.showInactive;
    inactiveBtn.setAttribute('aria-pressed', String(_holdIncludeInactive));
  }
  _syncToggle(
    wrapEl,
    'hold',
    `<div class="range-toggle segmented alloc-dims" role="group" aria-label="${t.analytics.groupHoldings}">${_HOLD_DIMS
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
    ({ tokens: c, width }) => {
      const w = width || host?.clientWidth || 320;
      const shareW = 56;
      const nameW = Math.max(60, w - 24 - shareW);
      const nameFont = `12px ${c.fontFamily}`;
      return {
        grid: { left: 0, right: 0, top: ALLOC_HEAD, height: ALLOC_BAR_H, containLabel: false },
        xAxis: { type: 'value', max: total, show: false },
        yAxis: { type: 'category', data: [seriesName], show: false },
        tooltip: {
          trigger: 'item',
          confine: true,
          formatter: (p: unknown) => {
            const it = p as { marker?: string; seriesName?: string; value?: number };
            return `<div class="ec-tt"><div class="ec-tt-row">${it.marker ?? ''}<span class="ec-tt-name">${esc(it.seriesName ?? '')}</span><span class="ec-tt-val">${esc(fmtEur2(Number(it.value)))}</span></div><div class="ec-tt-row"><span class="ec-tt-name">${t.analytics.share}</span><span class="ec-tt-val">${esc(share(Number(it.value)))}</span></div></div>`;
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
              n: { width: nameW, fontSize: 12, lineHeight: 12, color: c.ink2 },
              s: { width: shareW, align: 'right', color: c.ink3, fontSize: 11, lineHeight: 12 },
            },
          },
        },
        series: slices.map((s) => ({
          name: s.label,
          type: 'bar' as const,
          stack: 'share',
          barWidth: ALLOC_BAR_H,
          data: [s.value],
          itemStyle: { color: safeColor(s.color), borderColor: c.surface, borderWidth: 1 },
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
    ({ tokens: c }) => ({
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
          name: t.analytics.drawdown,
          type: 'line',
          showSymbol: false,
          ...line,
          smooth: 0.3,
          lineStyle: { width: 1.5, color: c.neg },
          itemStyle: { color: c.neg },
          areaStyle: { color: toRgba(c.neg, 0.2) },
          markPoint: hasDrawdown
            ? {
                symbol: 'circle',
                symbolSize: 7,
                itemStyle: { color: c.neg, borderColor: c.surface, borderWidth: 1.5 },
                label: {
                  position: 'right',
                  distance: 6,
                  color: c.neg,
                  fontSize: 11,
                  fontWeight: 500,
                  formatter: (p) => fmtPctAxis(Number(p.value)),
                },
                data: [{ type: 'min', name: t.analytics.deepestDrawdown }],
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
      noteEl.textContent = t.analytics.rollingNeeds(WINDOW, cur);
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
    ({ tokens: c }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        valueFormatter: (v) => (v == null ? '–' : pct(Number(v))),
      },
      xAxis: monthTimeAxis(),
      yAxis: { type: 'value', scale: true, axisLabel: { formatter: (v: number) => fmtPctAxis(v) } },
      series: [
        {
          name: t.analytics.rollingSeries,
          type: 'line',
          showSymbol: short,
          symbolSize: 4,
          ...line,
          smooth: 0.3,
          lineStyle: { width: 2, color: c.brand },
          itemStyle: { color: c.brand },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: 'dashed', color: c.line2 },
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

  const hasIncome = txs.some((tx) => tx.type === 'DIVIDEND' || tx.type === 'INTEREST');
  incomeEl.style.display = hasIncome ? '' : 'none';
  if (!hasIncome) return;

  const metrics = dividendMetrics(txs, currentPortfolioValue, totalCostBasis);
  const throughLabel = metrics.asOfMonth
    ? t.analytics.through(fmtMon(metrics.asOfMonth))
    : t.analytics.latestWindow;
  const priorWindowMonth = metrics.asOfMonth ? shiftMonth(metrics.asOfMonth, -12) : null;
  const yoyWindowLabel =
    metrics.asOfMonth && priorWindowMonth
      ? t.analytics.windows(fmtMon(metrics.asOfMonth), fmtMon(priorWindowMonth))
      : t.analytics.vsPrior(throughLabel);

  document.getElementById('an-kpis-income')!.innerHTML = kpiGroup(
    t.analytics.recordedIncome,
    [
      {
        label: `${t.analytics.trailing}${infoTip(t.analytics.trailingTip)}`,
        value: fmtEur2(metrics.trailing12m),
        sub: [
          throughLabel,
          metrics.yieldPct !== null
            ? t.analytics.ofAccountValue(fmtPctNeg(metrics.yieldPct * 100))
            : '',
          metrics.yieldOnCost !== null
            ? t.analytics.ofPurchaseCost(fmtPctNeg(metrics.yieldOnCost * 100))
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
      },
      ...(metrics.yoyGrowth !== null
        ? [
            {
              label: `${t.analytics.incomeYoy}${infoTip(t.analytics.incomeYoyTip)}`,
              value: fmtPctSigned(metrics.yoyGrowth * 100),
              valueClass: metrics.yoyGrowth >= 0 ? 'pos' : 'neg',
              sub: yoyWindowLabel,
            },
          ]
        : []),
      ...(metrics.dividendCagr !== null
        ? [
            {
              label: `${t.analytics.incomeCagr}${infoTip(t.analytics.incomeCagrTip)}`,
              value: fmtPctNeg(metrics.dividendCagr * 100),
              valueClass: metrics.dividendCagr >= 0 ? 'pos' : 'neg',
              sub: t.analytics.fullYears(
                metrics.dividendCagrYears!.from,
                metrics.dividendCagrYears!.to,
              ),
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
    ({ tokens: c, touch }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
          title: view.title,
          value: (v) => fmtEur2(v),
          footnote: view.average(amounts),
          hint: drillHint({ touch }, t.analytics.transactionsHint[view.period]),
        }),
      },
      xAxis: { type: 'category', data: view.labels, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      series: [
        {
          name: t.analytics.income,
          type: 'bar',
          data: amounts,
          itemStyle: { color: c.pos, borderRadius: [3, 3, 0, 0] },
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
