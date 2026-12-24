import { t } from '../i18n';
import { fmtEur, fmtEur2, fmtMon, esc, safeColor, kpiTile } from '../utils';
import { monthRange } from '../model/monthCalendar';
import { readSeriesPalette } from '../theme';
import {
  getAccounts,
  getISIN_ORDER,
  getISINMap,
  getMETA,
  getMonthlyContribBudget,
} from '../store/config';
import { annualizeContrib, INTERVAL_LABELS } from '../model/contributions';
import { isAccountOpenNow } from '../model/accounts';
import type { PortfolioData, Account } from '../types';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import {
  addMonths,
  axisTooltip,
  drillHint,
  fmtEurCompact,
  horizonLabel,
  horizonMonths,
  keepChartHosts,
  monthTimeAxis,
  monthToTime,
  renderChart,
  periodView,
  toRgba,
} from './charts';
import { drillToTransactions } from './drill';
import { TxType } from '../types';

let _dcaFcMonths = 60; // visible forecast horizon (follows the chart zoom)

/**
 * Renders the Contributions (DCA) tab: monthly-total KPI tiles, the
 * per-ETF stacked contribution chart and the cumulative forecast.
 */
export function renderDCA(pd: PortfolioData | null): void {
  const ISIN_ORDER = getISIN_ORDER();
  const ISIN = getISINMap();
  const META = getMETA();
  const has = pd && pd.months.length > 0;
  document.getElementById('dca-empty')!.style.display = has ? 'none' : 'block';
  document.getElementById('dca-content')!.style.display = has ? 'block' : 'none';
  if (!has) return;

  const total = pd.totalInv;
  const n = pd.months.length;
  const lastM = pd.months[n - 1];
  const lastAmt = pd.monthly[lastM] || 0;

  document.getElementById('dca-kpis')!.innerHTML = `
    ${kpiTile({ label: `${t.portfolio.purchaseCost}${infoTip(t.contributions.costTip)}`, value: fmtEur2(total), sub: t.portfolio.stillOwned })}
    ${kpiTile({ label: t.contributions.latestMonth, value: fmtEur2(lastAmt), sub: t.contributions.purchasesIn(fmtMon(lastM)) })}
    ${
      getMonthlyContribBudget() > 0
        ? kpiTile({
            label: t.contributions.monthlyPlan,
            value: t.contributions.perMonth(fmtEur(getMonthlyContribBudget())),
            sub: t.contributions.fromSettings,
          })
        : ''
    }
  `;
  attachInfoTips(document.getElementById('dca-kpis')!);

  const allSyms = [...new Set(pd.months.flatMap((m) => Object.keys(pd.monthlyBy[m] || {})))];
  const ordSyms = ISIN_ORDER.filter((s) => allSyms.includes(s)).concat(
    allSyms.filter((s) => !ISIN_ORDER.includes(s)),
  );

  renderDCAChart(pd, ordSyms, ISIN, META);

  // Contributions forecast (cumulative cash invested)
  const accounts = getAccounts();
  _renderDCAForecast(pd, accounts);
}

function _renderDCAForecast(pd: PortfolioData, accounts: Account[]): void {
  const projCard = document.getElementById('dca-proj-card');
  if (!projCard) return;

  // Filter to investment + pension accounts only
  const forecastAccounts = accounts.filter((a) => {
    const type = (a.moneyType || '').toLowerCase();
    return isAccountOpenNow(a) && (type === 'investment' || type === 'pension' || type === 'avd');
  });

  // Monthly contribution rate: sum of all investment + pension contributions (personal + extra)
  const monthlyContrib = forecastAccounts.reduce((sum, a) => {
    const isPrimary = a.isPrimaryInvestment && (a.moneyType || '').toLowerCase() === 'investment';
    const personal = isPrimary
      ? getMonthlyContribBudget()
      : annualizeContrib(a.contribAmount || 0, a.contribInterval || 'monthly') / 12;
    const extra = annualizeContrib(a.extraContrib || 0, a.contribInterval || 'monthly') / 12;
    return sum + personal + extra;
  }, 0);

  if (forecastAccounts.length === 0 || monthlyContrib <= 0) {
    keepChartHosts(projCard, () => (projCard.innerHTML = ''));
    return;
  }

  // Historical: cumulative monthly contributions from CSV
  const histMonths = pd.months; // already sorted chronologically
  const histCumulative: number[] = [];
  let cumSum = 0;
  for (const m of histMonths) {
    cumSum += pd.monthly[m] || 0;
    histCumulative.push(cumSum);
  }

  // The projection continues from all purchases, including shares sold since.
  const baseCash = cumSum;

  // Forecast starts from the last CSV month
  const lastMonth = histMonths.length > 0 ? histMonths[histMonths.length - 1] : null;
  if (!lastMonth) {
    keepChartHosts(projCard, () => (projCard.innerHTML = ''));
    return;
  }

  // Project the longest horizon once; zooming only moves the window (5 years by default).
  const lastTime = monthToTime(lastMonth);
  const histPoints: [number, number][] = histMonths.map((m, i) => [
    monthToTime(m),
    histCumulative[i],
  ]);
  const fcPoints: [number, number][] = [[lastTime, baseCash]];
  let runningTotal = baseCash;
  for (let i = 1; i <= 360; i++) {
    runningTotal += monthlyContrib;
    fcPoints.push([addMonths(lastTime, i), Math.round(runningTotal)]);
  }
  const histStart = histPoints[0][0];
  const horizonEnd = fcPoints[fcPoints.length - 1][0];

  // Per-account contribution summary
  const acctSummaryLines = forecastAccounts
    .map((a) => {
      let contribStr: string;
      if (a.isPrimaryInvestment && (a.moneyType || '').toLowerCase() === 'investment') {
        const monthly = getMonthlyContribBudget();
        contribStr =
          monthly > 0
            ? t.contributions.perMonthFromSettings(fmtEur(Math.round(monthly)))
            : t.contributions.noBudget;
        if (a.extraContrib) contribStr += ` + ${t.contributions.extra(fmtEur(a.extraContrib))}`;
      } else {
        const amt = a.contribAmount ?? 0;
        const empAmt = a.extraContrib ?? 0;
        const interval = a.contribInterval || 'monthly';
        const personalStr =
          amt > 0
            ? `${fmtEur(amt)} ${esc((INTERVAL_LABELS[interval] || interval).toLowerCase())}`
            : t.contributions.none;
        contribStr =
          empAmt > 0 ? `${personalStr} + ${t.contributions.extra(fmtEur(empAmt))}` : personalStr;
      }
      return `<span class="u-ink-2">${esc(a.label || t.contributions.account)}: ${contribStr}</span>`;
    })
    .join('<br>');

  keepChartHosts(
    projCard,
    () =>
      (projCard.innerHTML = `
    <div class="card">
      <div class="card-title">${t.contributions.cumulative} <span id="dca-proj-range">${horizonLabel(_dcaFcMonths)}</span></div>
      <div class="chart-wrap chart-h-md"><div id="c-dca-proj" class="chart-host" role="img" aria-label="${t.contributions.forecastLabel}"></div></div>
      <div class="note contrib-note">
        <div class="u-mb-1">${t.contributions.projectedHeading}</div>
        ${acctSummaryLines}
        <div class="u-mt-2 u-ink-3">${esc(t.contributions.footnote)}</div>
      </div>
    </div>`),
  );

  renderChart(
    'c-dca-proj',
    ({ tokens: c }) => ({
      legend: {},
      tooltip: {
        trigger: 'axis',
        confine: true,
        formatter: axisTooltip({ value: (v) => fmtEur2(v) }),
      },
      xAxis: monthTimeAxis(),
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { formatter: fmtEurCompact },
      },
      series: [
        {
          name: t.contributions.actual,
          type: 'line',
          z: 4,
          data: histPoints,
          showSymbol: histPoints.length === 1,
          smooth: 0.3,
          lineStyle: { width: 2.5, color: c.brand },
          itemStyle: { color: c.brand },
        },
        {
          name: t.contributions.projected,
          type: 'line',
          z: 3,
          data: fcPoints,
          showSymbol: false,
          smooth: 0.3,
          lineStyle: { width: 2, type: [5, 3], color: c.brand },
          itemStyle: { color: c.brand },
          areaStyle: { origin: 'start', color: toRgba(c.brand, 0.07) },
          markArea: {
            silent: true,
            itemStyle: { color: toRgba(c.brand, 0.03) },
            label: { show: true, position: 'insideTopLeft', color: c.ink3, fontSize: 10 },
            data: [[{ name: t.contributions.projected, xAxis: lastTime }, { xAxis: horizonEnd }]],
          },
        },
      ],
    }),
    {
      zoom: true,
      xAxisType: 'time',
      window: { startValue: histStart, endValue: addMonths(lastTime, _dcaFcMonths) },
      valueFormatter: fmtEur2,
      // The title follows the zoom window: "Cumulative contributions: 12 years".
      onZoom: ({ endValue }) => {
        _dcaFcMonths = horizonMonths(lastTime, endValue, 360);
        const titleEl = document.getElementById('dca-proj-range');
        if (titleEl) titleEl.textContent = horizonLabel(_dcaFcMonths);
      },
    },
  );
}

function renderDCAChart(
  pd: PortfolioData,
  ordSyms: string[],
  ISIN: Record<string, string>,
  META: Record<string, { color: string }>,
): void {
  const months = pd.months.length
    ? monthRange(pd.months[0]!, pd.months[pd.months.length - 1]!)
    : [];
  const view = periodView('c-dca-bar', months, () => renderDCAChart(pd, ordSyms, ISIN, META));
  const values = ordSyms.map((sym) =>
    view.sum(months.map((mo) => (pd.monthlyBy[mo] || {})[sym] || 0)),
  );
  // Each bar stacks its own ETFs, the largest at the bottom.
  const ranked = view.labels.map((_, j) =>
    ordSyms
      .map((_, i) => i)
      .filter((i) => values[i][j] > 0)
      .sort((a, b) => values[b][j] - values[a][j]),
  );

  renderChart(
    'c-dca-bar',
    ({ tokens: c, touch }) => ({
      legend: {},
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: axisTooltip({
          title: view.title,
          value: (v) => fmtEur2(v),
          sort: (a, b) => b - a,
          footer: (vals) =>
            vals.filter((v) => v > 0).length > 1
              ? { label: t.contributions.total, value: fmtEur2(vals.reduce((s, v) => s + v, 0)) }
              : null,
          footnote: view.average(...values),
          hint: drillHint({ touch }, t.contributions.drillHint[view.period]),
        }),
      },
      xAxis: { type: 'category', data: view.labels, axisTick: { show: false } },
      yAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      series: ordSyms.flatMap((_, rank) =>
        ordSyms.map((sym, i) => {
          const fallback = [...readSeriesPalette().slice(0, 5), c.ink3];
          const color = META[sym]?.color
            ? safeColor(META[sym].color)
            : fallback[i % fallback.length];
          return {
            name: ISIN[sym] || sym,
            type: 'bar' as const,
            stack: 'dca',
            barMaxWidth: 28,
            itemStyle: { color },
            // One series per ETF and position; the legend groups them by name.
            data: ranked.map((order, j) =>
              order[rank] === i
                ? {
                    value: values[i][j],
                    itemStyle: { borderRadius: rank === order.length - 1 ? [3, 3, 0, 0] : 0 },
                  }
                : null,
            ),
          };
        }),
      ),
    }),
    {
      ...view.opts,
      valueFormatter: fmtEur2,
      drill: {
        resolve: view.search,
        select: (month) => drillToTransactions(month, TxType.BUY),
      },
    },
  );
}
