import { t } from '../../i18n';
import { formatNumberInput, parseNumberInput } from '../../number';
import { parseGoalAmount } from '../../model/goals';
import { snapTotal, fmtEur, fmtEur2, fmtMon, fmtEurSigned, esc, fmtFixed } from '../../utils';
import { readGoalPalette } from '../../theme';
import { getContributionBudgetAmount, getContributionInterval, getGoals } from '../../store/config';
import { INTERVAL_LABELS } from '../../model/contributions';
import { isAccountOpenNow } from '../../model/accounts';
import { forecastMultiAccountSeries } from '../../model/forecast';
import type { Snapshot, Account } from '../../types';
import { SCENARIOS_ICON, SCENARIOS_OFF_ICON } from '../icons';
import { infoTip, attachInfoTips } from '../../ui/infoTip';
import {
  addMonths,
  axisTooltip,
  fmtEurCompact,
  monthTimeAxis,
  monthToTime,
  gappedLine,
  horizonLabel,
  horizonMonths,
  renderChart,
  timeToMonth,
  toRgba,
} from '../charts';
import { monthRange } from '../../model/monthCalendar';
import { _ensureRetirementDate } from './decumulation';
import { nw } from './state';
import type { Pt, ForecastScenario } from '../networth';
import { suffixed } from '../../ui/dialogParts';
import {
  _saveScenarioToStorage,
  _deflateByInflation,
  _isPrimaryInvestmentAccount,
  _buildAccountForecastInputs,
  _buildForecastGroupSummary,
  _clampScenarioReturnDelta,
  _clampScenarioContributionDelta,
  _applyScenarioToAccountInputs,
  _setPanelHtml,
} from '../networth';

// ── Forecast chart ──

const FORECAST_MAX_MONTHS = 600;

function _forecastGroupSummaryHtml(groupSummaryRows: string): string {
  const onlyUnspecified =
    groupSummaryRows.split('</tr>').filter((r) => r.trim()).length === 1 &&
    groupSummaryRows.includes(`>${t.analytics.unspecified}<`);
  return groupSummaryRows && !onlyUnspecified
    ? `<div class="proj-sub">${t.planning.groupSummary(esc(horizonLabel(nw._fcMonths)))}</div>
       <table class="proj-table"><thead><tr><th scope="col">${t.planning.group}</th><th scope="col" class="num">${t.planning.now}</th><th scope="col" class="num">${t.planning.projected}</th></tr></thead><tbody>${groupSummaryRows}</tbody></table>`
    : '';
}

export function _renderForecastChart(snaps: Snapshot[], accounts: Account[]): void {
  const forecastEl = document.getElementById('nw-fc-panel');
  if (!forecastEl) return;

  if (snaps.length === 0) {
    _setPanelHtml(forecastEl, '');
    return;
  }
  const latestSnap = snaps[snaps.length - 1];
  const accountInputs = _buildAccountForecastInputs(latestSnap, accounts);
  const globalContribAmount = getContributionBudgetAmount();
  const globalContribInterval = getContributionInterval();
  const globalContribIntervalLabel = (
    INTERVAL_LABELS[globalContribInterval] || globalContribInterval
  ).toLowerCase();
  const hasGrowthPotential = accountInputs.some(
    (a) => a.annualContrib > 0 || a.annualReturnPct > 0,
  );
  if (!hasGrowthPotential) {
    _setPanelHtml(
      forecastEl,
      '<p class="u-ink-3 note">Configure return rates or contributions in Settings \u2192 Accounts to see a forecast.</p>',
    );
    return;
  }

  const latestDate = latestSnap.date;
  const forecastMonths = nw._fcMonths;
  const baselineSeries = forecastMultiAccountSeries(accountInputs, FORECAST_MAX_MONTHS, latestDate);
  const scenarioSeries = nw._showScenarioComparison
    ? nw._scenarios.map((scenario) => ({
        scenario,
        series: forecastMultiAccountSeries(
          _applyScenarioToAccountInputs(accountInputs, accounts, scenario),
          FORECAST_MAX_MONTHS,
          latestDate,
        ),
      }))
    : [];

  // Inflation-adjusted (real) series
  const realSeries = _deflateByInflation(baselineSeries, nw._inflationRate);
  const showReal = nw._inflationRate > 0;

  // Last 12 months of actual data, then forecast series that start at the latest actual point.
  const historySlice = snaps.slice(-12);
  const histPoints = historySlice.map((sn) => [monthToTime(sn.date), snapTotal(sn)] as Pt);
  const anchor = histPoints[histPoints.length - 1];
  const byMonth = new Map(historySlice.map((sn) => [sn.date.slice(0, 7), snapTotal(sn)]));
  const history = gappedLine(
    monthRange(historySlice[0]!.date, latestDate),
    (m) => byMonth.get(m) ?? null,
  );
  const toPoints = (series: Array<{ month: string; value: number }>): Pt[] => [
    anchor,
    ...series.map((p) => [monthToTime(p.month), p.value] as Pt),
  ];
  const baselinePoints = toPoints(baselineSeries);
  const realPoints = showReal ? toPoints(realSeries) : null;
  const scenarioPoints = scenarioSeries.map((x) => ({
    scenario: x.scenario,
    points: toPoints(x.series),
  }));
  const histStart = histPoints[0][0];
  const today = anchor[0];
  const horizonEnd = baselinePoints[baselinePoints.length - 1][0];

  const DEADLINE_COLORS = readGoalPalette();
  const goalDeadlines: Array<{
    title: string;
    time: number;
    color: string;
    targetNW: number | null;
  }> = [];
  getGoals().forEach((g, gi) => {
    const dl = (g.targetDate || '').trim();
    if (!/^\d{4}-\d{2}$/.test(dl)) return;
    const targetNW = parseGoalAmount(g.targetNetWorth);
    // Skip goals already reached
    if (!isNaN(targetNW) && targetNW > 0 && snapTotal(latestSnap) >= targetNW) return;
    const time = monthToTime(dl);
    if (time < histStart || time > horizonEnd) return;
    goalDeadlines.push({
      title: g.label || t.networth.numberedGoal(gi + 1),
      time,
      color: DEADLINE_COLORS[gi % DEADLINE_COLORS.length],
      targetNW: isNaN(targetNW) || targetNW <= 0 ? null : targetNW,
    });
  });

  // Build per-account configuration summary
  const acctSummaryLines = accounts
    .map((a, idx) => {
      const inp = accountInputs[idx];
      const retStr = t.planning.yearlyReturn(String(a.annualReturnPct ?? 0));
      let contribStr: string;
      if (!isAccountOpenNow(a)) {
        contribStr = t.planning.closedPaused;
      } else if (_isPrimaryInvestmentAccount(a)) {
        contribStr =
          inp.annualContrib > 0
            ? t.planning.fromHoldings(fmtEur(globalContribAmount), esc(globalContribIntervalLabel))
            : t.planning.noneConfigured;
        if (a.extraContrib) contribStr += ` + ${t.planning.extra(fmtEur(a.extraContrib))}`;
      } else {
        const amt = a.contribAmount ?? 0;
        const extra = a.extraContrib ?? 0;
        const interval = a.contribInterval || 'monthly';
        const personalStr =
          amt > 0
            ? `${fmtEur(amt)} ${esc((INTERVAL_LABELS[interval] || interval).toLowerCase())}`
            : t.planning.none;
        contribStr =
          extra > 0 ? `${personalStr} + ${t.planning.extra(fmtEur(extra))}` : personalStr;
      }
      return `<tr><th scope="row">${esc(a.label || t.planning.account)}</th><td class="num">${esc(retStr)}</td><td>${contribStr}</td></tr>`;
    })
    .join('');
  const groupSummaryLines = _buildForecastGroupSummary(
    latestSnap,
    latestDate,
    forecastMonths,
    accounts,
    accountInputs,
  );

  const retirementTime = monthToTime(_ensureRetirementDate(latestSnap));
  const showRetirement = retirementTime > today && retirementTime <= horizonEnd;
  const scenarioByLabel = new Map(scenarioPoints.map((x) => [x.scenario.label, x.scenario]));
  const fmtDelta = (scenario: ForecastScenario) =>
    t.planning.scenarioDelta(
      `${scenario.returnDeltaPct >= 0 ? '+' : ''}${fmtFixed(scenario.returnDeltaPct, 1)}`,
      fmtEurSigned(scenario.contribDeltaAmt, 0),
    );

  const answerHtml = (months: number): string => {
    const idx = Math.max(0, Math.min(months, baselinePoints.length - 1));
    const [time, value] = baselinePoints[idx];
    const delta = value - anchor[1];
    const real = realPoints?.[idx]?.[1];
    return `<div class="proj-answer-row"><span class="proj-answer-value">${fmtEur(value)}</span>
        <span class="proj-answer-delta ${delta >= 0 ? 'pos' : 'neg'}">${t.planning.by(fmtEurSigned(delta, 0), esc(fmtMon(timeToMonth(time))))}</span></div>
      ${real != null ? `<div class="proj-answer-sub">${t.planning.todaysEuros(fmtEur(real))}</div>` : ''}`;
  };

  _setPanelHtml(
    forecastEl,
    `
      <div class="proj-answer-head">
        <div class="proj-answer" id="nw-fc-answer" aria-live="polite">${answerHtml(forecastMonths)}</div>
        <button
          id="nw-scenario-toggle"
          class="btn btn-sm btn-ghost scenario-toggle-btn${nw._showScenarioComparison ? ' active' : ''}"
          type="button"
          aria-pressed="${nw._showScenarioComparison}"
          aria-expanded="${nw._showScenarioComparison}"
        >
          ${nw._showScenarioComparison ? SCENARIOS_OFF_ICON : SCENARIOS_ICON}<span>${t.planning.compare}</span>
        </button>
      </div>
      <div class="forecast-scenario-card"${nw._showScenarioComparison ? '' : ' hidden'}>
        <div class="forecast-scenario-grid">
          <span class="forecast-scenario-head">${t.planning.whatIf}${infoTip(t.planning.whatIfTip)}</span>
          <span class="forecast-scenario-head">${t.planning.returnChange}</span>
          <span class="forecast-scenario-head">${t.planning.monthlyChange}</span>
          ${nw._scenarios
            .map(
              (scenario) => `
                <span class="forecast-scenario-label"><i class="proj-swatch is-${scenario.id}"></i>${esc(scenario.label)}</span>
                ${suffixed(`<input id="nw-scn-${scenario.id}-ret" data-number="decimal" class="form-input form-input-sm" type="text" value="${formatNumberInput(scenario.returnDeltaPct, 'decimal')}" aria-label="${t.planning.returnChangeLabel(esc(scenario.label))}">`, t.planning.pointsPerYear)}
                ${suffixed(`<input id="nw-scn-${scenario.id}-contrib" data-number="money" class="form-input form-input-sm" type="text" value="${formatNumberInput(scenario.contribDeltaAmt, 'money')}" aria-label="${t.planning.contribChangeLabel(esc(scenario.label))}">`, '€')}`,
            )
            .join('')}
        </div>
      </div>
      <div class="chart-wrap chart-h-lg chart-zoomable"><div id="c-nw-forecast" class="chart-host" role="img" aria-label="${t.planning.forecastChartLabel}"></div></div>
      <p class="note planning-caveat">${t.planning.caveat}</p>
      <details class="inline-details">
        <summary>${t.planning.howItWorks}</summary>
        <div class="proj-details">
          <div class="proj-sub">${t.planning.perAccount}</div>
          <table class="proj-table"><thead><tr><th scope="col">${t.planning.account}</th><th scope="col" class="num">${t.planning.return}</th><th scope="col">${t.planning.contributions}</th></tr></thead><tbody>${acctSummaryLines}</tbody></table>
          <div id="nw-fc-group-summary">${_forecastGroupSummaryHtml(groupSummaryLines)}</div>
        </div>
      <ul class="proj-limits">
          ${t.planning.limits.map((limit) => `<li>${limit}</li>`).join('')}
        </ul>
      </details>
    `,
  );

  const optimistic = scenarioPoints.find((x) => x.scenario.id === 'optimistic');
  const pessimistic = scenarioPoints.find((x) => x.scenario.id === 'pessimistic');
  const goalNote = (axisValue: unknown): string | null => {
    if (typeof axisValue !== 'number') return null;
    const month = timeToMonth(axisValue);
    const notes = goalDeadlines
      .filter((d) => timeToMonth(d.time) === month)
      .map((d) =>
        d.targetNW !== null ? t.planning.goalTarget(d.title, fmtEur(d.targetNW)) : d.title,
      );
    if (showRetirement && timeToMonth(retirementTime) === month)
      notes.push(t.planning.retirementStarts);
    return notes.length ? notes.join(' · ') : null;
  };

  renderChart(
    'c-nw-forecast',
    (ctx) => {
      const c = ctx.tokens;
      const markerLabel = (text: string, color: string) => ({
        show: !ctx.compact || ctx.expanded,
        formatter: text,
        color,
        fontSize: 10,
        position: 'insideEndTop' as const,
      });
      return {
        legend: {},
        tooltip: {
          trigger: 'axis',
          confine: true,
          formatter: axisTooltip({
            value: (v, name) => {
              const scenario = scenarioByLabel.get(name);
              return scenario ? `${fmtEur2(v)} (${fmtDelta(scenario)})` : fmtEur2(v);
            },
            note: goalNote,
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
            name: t.planning.actual,
            type: 'line',
            z: 4,
            showSymbol: false,
            ...history,
            smooth: 0.3,
            lineStyle: { width: 2.5, color: c.brand },
            itemStyle: { color: c.brand },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'solid', color: c.line2, width: 1 },
              label: {
                // With a single snapshot "Today" sits on the y-axis; the Forecast label marks it.
                show: histPoints.length > 1,
                formatter: t.planning.today,
                color: c.ink3,
                fontSize: 10,
                position: 'insideEndTop',
              },
              data: [{ xAxis: today }],
            },
          },
          {
            name: t.planning.baseline,
            type: 'line',
            z: 3,
            data: baselinePoints,
            showSymbol: false,
            smooth: 0.3,
            lineStyle: { width: 2, type: [5, 3], color: c.brand },
            itemStyle: { color: c.brand },
            areaStyle:
              optimistic && pessimistic
                ? undefined
                : { origin: 'start', color: toRgba(c.brand, 0.07) },
            markArea: {
              silent: true,
              itemStyle: { color: toRgba(c.brand, 0.03) },
              label: { show: true, position: 'insideTopLeft', color: c.ink3, fontSize: 10 },
              data: [[{ name: t.planning.forecast, xAxis: today }, { xAxis: horizonEnd }]],
            },
            markLine:
              goalDeadlines.length || showRetirement
                ? {
                    silent: true,
                    symbol: 'none',
                    data: [
                      ...goalDeadlines.map((d) => ({
                        name: d.title,
                        xAxis: d.time,
                        lineStyle: { color: toRgba(d.color, 0.7), type: [4, 3], width: 1 },
                        label: markerLabel(d.title, d.color),
                      })),
                      ...(showRetirement
                        ? [
                            {
                              name: t.planning.retirement,
                              xAxis: retirementTime,
                              lineStyle: { color: c.ink3, type: [2, 3], width: 1 },
                              label: markerLabel(t.planning.retirement, c.ink3),
                            },
                          ]
                        : []),
                    ],
                  }
                : undefined,
            markPoint: goalDeadlines.some((d) => d.targetNW !== null)
              ? {
                  symbol: 'circle',
                  symbolSize: 8,
                  label: { show: false },
                  tooltip: { show: true },
                  data: goalDeadlines
                    .filter((d) => d.targetNW !== null)
                    .map((d) => ({
                      name: t.planning.goalBy(
                        d.title,
                        fmtEur(d.targetNW!),
                        fmtMon(timeToMonth(d.time)),
                      ),
                      coord: [d.time, d.targetNW!],
                      itemStyle: { color: d.color, borderColor: c.surface, borderWidth: 1.5 },
                    })),
                }
              : undefined,
          },
          // What-if band: an invisible pessimistic base plus the stacked optimistic gap.
          ...(optimistic && pessimistic
            ? [
                {
                  id: '_band-base',
                  type: 'line' as const,
                  stack: '_band',
                  silent: true,
                  data: pessimistic.points,
                  showSymbol: false,
                  smooth: 0.3,
                  lineStyle: { opacity: 0 },
                },
                {
                  id: '_band-fill',
                  type: 'line' as const,
                  stack: '_band',
                  silent: true,
                  data: optimistic.points.map(
                    ([x, y], i) => [x, y - pessimistic.points[i][1]] as Pt,
                  ),
                  showSymbol: false,
                  smooth: 0.3,
                  lineStyle: { opacity: 0 },
                  areaStyle: { color: toRgba(c.brand, 0.1) },
                },
              ]
            : []),
          ...scenarioPoints.map(({ scenario, points }) => ({
            name: scenario.label,
            type: 'line' as const,
            data: points,
            showSymbol: false,
            smooth: 0.3,
            lineStyle: { width: 1.25, color: scenario.id === 'optimistic' ? c.pos : c.neg },
            itemStyle: { color: scenario.id === 'optimistic' ? c.pos : c.neg },
          })),
          ...(realPoints
            ? [
                {
                  name: t.planning.real(nw._inflationRate),
                  type: 'line' as const,
                  data: realPoints,
                  showSymbol: false,
                  smooth: 0.3,
                  lineStyle: { width: 1.5, type: [3, 3], color: c.ink3 },
                  itemStyle: { color: c.ink3 },
                },
              ]
            : []),
        ],
      };
    },
    {
      zoom: true,
      xAxisType: 'time',
      window: { startValue: histStart, endValue: addMonths(today, nw._fcMonths) },
      valueFormatter: fmtEur2,
      // The headline and grouped summary follow the zoom window's end (whole years past today).
      onZoom: ({ endValue }) => {
        const months = horizonMonths(today, endValue, FORECAST_MAX_MONTHS);
        if (months === nw._fcMonths) return;
        nw._fcMonths = months;
        const answerEl = document.getElementById('nw-fc-answer');
        if (answerEl) answerEl.innerHTML = answerHtml(nw._fcMonths);
        const summaryEl = document.getElementById('nw-fc-group-summary');
        if (summaryEl)
          summaryEl.innerHTML = _forecastGroupSummaryHtml(
            _buildForecastGroupSummary(
              latestSnap,
              latestDate,
              nw._fcMonths,
              accounts,
              accountInputs,
            ),
          );
      },
    },
  );

  const scenarioToggle = document.getElementById('nw-scenario-toggle') as HTMLButtonElement | null;
  scenarioToggle?.addEventListener('click', () => {
    nw._showScenarioComparison = !nw._showScenarioComparison;
    _renderForecastChart(nw._lastSnaps, nw._lastAccounts);
  });
  if (nw._showScenarioComparison) {
    nw._scenarios.forEach((scenario) => {
      const retInput = document.getElementById(
        `nw-scn-${scenario.id}-ret`,
      ) as HTMLInputElement | null;
      const contribInput = document.getElementById(
        `nw-scn-${scenario.id}-contrib`,
      ) as HTMLInputElement | null;
      retInput?.addEventListener('change', () => {
        const parsed = parseNumberInput(retInput.value, 'decimal');
        scenario.returnDeltaPct = _clampScenarioReturnDelta(parsed);
        _saveScenarioToStorage(scenario);
        _renderForecastChart(nw._lastSnaps, nw._lastAccounts);
      });
      contribInput?.addEventListener('change', () => {
        const parsed = parseNumberInput(contribInput.value, 'money');
        scenario.contribDeltaAmt = _clampScenarioContributionDelta(parsed);
        _saveScenarioToStorage(scenario);
        _renderForecastChart(nw._lastSnaps, nw._lastAccounts);
      });
    });
  }

  // The panel re-renders on its own (scenario toggle/edits), so bind its infoTips every time.
  attachInfoTips(forecastEl);
}
