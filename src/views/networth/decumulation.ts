import { t } from '../../i18n';
import { formatNumberInput, parseNumberInput } from '../../number';
import { nw } from './state';
import { fmtEur, fmtEur2, fmtMon, esc, currentMonth } from '../../utils';
import { shiftMonth } from '../../model/monthCalendar';
import {
  forecastMultiAccountSeries,
  decumulationSeries,
  decumulationDuration,
  DD_STRATEGY_LABELS,
} from '../../model/forecast';
import type { DecumulationStrategy } from '../../model/forecast';
import type { Snapshot, Account } from '../../types';
import { infoTip, attachInfoTips } from '../../ui/infoTip';
import {
  axisTooltip,
  disposeChart,
  fmtEurCompact,
  monthTimeAxis,
  monthToTime,
  renderChart,
  toRgba,
} from '../charts';
import type { Pt } from '../networth';
import { suffixed } from '../../ui/dialogParts';
import {
  dd,
  DD_WITHDRAWAL_KEYS,
  DD_RETIRED_WITHDRAWAL_KEYS,
  _monthDiff,
  renderNW,
  _persistDrawdownSetting,
  _deflateByInflation,
  _buildAccountForecastInputs,
  _setPanelHtml,
} from '../networth';

// ── Decumulation chart ──

function _renderDecumulationChart(
  ddSeries: ReturnType<typeof decumulationSeries>,
  ddRealSeries: Array<{ month: string; value: number }> | null,
  startingCorpus: number,
  endMonth: string | null,
): void {
  const times = ddSeries.map((p) => monthToTime(p.month));
  const balanceName = ddRealSeries
    ? t.retirement.balanceReal(nw._inflationRate)
    : t.retirement.balance;
  const balance = (ddRealSeries ?? ddSeries).map((p, i) => [times[i], p.value] as Pt);
  const last = times[times.length - 1];
  const depletion = endMonth ? monthToTime(endMonth) : null;
  // The empty stretch ends early if locked money arrives after it.
  const refill = endMonth ? ddSeries.find((p) => p.month > endMonth && p.value > 0) : undefined;
  const depletedEnd = refill ? monthToTime(refill.month) : last;

  renderChart(
    'c-nw-decumulation',
    ({ tokens: c }) => ({
      legend: {},
      tooltip: {
        trigger: 'axis',
        confine: true,
        formatter: axisTooltip({ value: (v) => fmtEur2(v) }),
      },
      xAxis: monthTimeAxis(),
      yAxis: [
        { type: 'value', min: 0, axisLabel: { formatter: fmtEurCompact } },
        {
          type: 'value',
          min: 0,
          // Headroom so a flat withdrawal line does not sit on the top edge.
          max: (v: { max: number }) => Math.ceil(v.max * 1.4),
          splitLine: { show: false },
          axisLabel: { formatter: fmtEurCompact },
        },
      ],
      series: [
        {
          name: balanceName,
          type: 'line',
          z: 3,
          data: balance,
          showSymbol: false,
          smooth: 0.3,
          lineStyle: { width: 2, color: c.brand },
          itemStyle: { color: c.brand },
          areaStyle: { color: toRgba(c.brand, 0.08) },
          markArea:
            depletion !== null && depletion < last
              ? {
                  silent: true,
                  itemStyle: { color: toRgba(c.neg, 0.07) },
                  // Centred in the empty zone: the top is taken by the starting-balance label.
                  label: { show: true, position: 'inside', color: c.neg, fontSize: 10 },
                  data: [
                    [{ name: t.retirement.depleted, xAxis: depletion }, { xAxis: depletedEnd }],
                  ],
                }
              : undefined,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: [4, 4], color: c.ink3, width: 1 },
            label: {
              formatter: t.retirement.startingBalance(fmtEurCompact(startingCorpus)),
              color: c.ink3,
              fontSize: 10,
              position: 'insideEndTop',
            },
            data: [{ yAxis: startingCorpus }],
          },
        },
        ...(ddRealSeries
          ? [
              {
                name: t.retirement.balanceNominal,
                type: 'line' as const,
                data: ddSeries.map((p, i) => [times[i], p.value] as Pt),
                showSymbol: false,
                smooth: 0.3,
                lineStyle: { width: 1.25, type: [5, 3], color: c.ink3 },
                itemStyle: { color: c.ink3 },
              },
            ]
          : []),
        {
          name: t.retirement.monthlyWithdrawal,
          type: 'line',
          yAxisIndex: 1,
          data: ddSeries.map((p, i) => [times[i], p.withdrawal] as Pt),
          showSymbol: false,
          smooth: 0.3,
          lineStyle: { width: 1.25, color: c.warn },
          itemStyle: { color: c.warn },
        },
      ],
    }),
    {
      zoom: true,
      xAxisType: 'time',
      valueFormatter: fmtEur2,
    },
  );
}

/** Retirement month for the Retirement tab and the Forecast marker (default: 20 years ahead). */
export function _ensureRetirementDate(latestSnap: Snapshot): string {
  if (!dd.retirementDate) {
    const [ly, lm] = latestSnap.date.split('-').map(Number);
    dd.retirementDate = `${ly + 20}-${String(lm).padStart(2, '0')}`;
  }
  return dd.retirementDate;
}

/** Projected balance at the retirement month, split into liquid and still-locked accounts. */
function _buildCorpusAtRetirement(
  snaps: Snapshot[],
  accounts: Account[],
  retirementDate: string,
): {
  liquidCorpus: number;
  lockedCorpus: number;
  lockedGroups: Array<{ unlockYear: string; corpus: number; atUnlock: number }>;
} | null {
  if (snaps.length === 0) return null;
  const latestSnap = snaps[snaps.length - 1];
  const latestDate = latestSnap.date;

  const retirementYear = parseInt(retirementDate.split('-')[0], 10);

  // Partition accounts
  const liquidAccounts = accounts.filter(
    (a) => !a.locked || (!!a.lockedUntil && parseInt(a.lockedUntil, 10) <= retirementYear),
  );
  const stillLockedAccounts = accounts.filter((a) => !liquidAccounts.includes(a));

  // A plan must start after the latest snapshot; once retired it starts from that snapshot.
  const rm = Number(retirementDate.split('-')[1]);
  const monthsToRetirement = _monthDiff(latestDate, retirementDate);
  if (monthsToRetirement < 0 || (monthsToRetirement === 0 && !dd.retired)) return null;

  type Inputs = ReturnType<typeof _buildAccountForecastInputs>;
  const valueAtRetirement = (inputs: Inputs): number => {
    if (monthsToRetirement === 0) return inputs.reduce((sum, i) => sum + i.current, 0);
    return forecastMultiAccountSeries(inputs, monthsToRetirement, latestDate).at(-1)?.value ?? 0;
  };
  const liquidCorpus = valueAtRetirement(_buildAccountForecastInputs(latestSnap, liquidAccounts));
  // Still-locked accounts too, so the user can see the future total.
  const lockedCorpus = valueAtRetirement(
    _buildAccountForecastInputs(latestSnap, stillLockedAccounts),
  );

  // Group still-locked by unlock year
  const unlockYears = [
    ...new Set(stillLockedAccounts.map((a) => a.lockedUntil!).filter(Boolean)),
  ].sort();
  const lockedGroups = unlockYears.map((yr) => {
    const grpAccounts = stillLockedAccounts.filter((a) => a.lockedUntil === yr);
    const grpInputs = _buildAccountForecastInputs(latestSnap, grpAccounts);
    // Contributions stop at retirement; each account keeps its own return until it unlocks.
    const monthsLocked = (parseInt(yr, 10) - retirementYear) * 12 + 1 - rm;
    const atStart = grpInputs.map((input) => ({
      value: valueAtRetirement([input]),
      returnPct: input.annualReturnPct,
    }));
    const corpus = atStart.reduce((sum, a) => sum + a.value, 0);
    const atUnlock = atStart.reduce(
      (sum, a) => sum + a.value * Math.pow(1 + a.returnPct / 100, monthsLocked / 12),
      0,
    );
    return { unlockYear: yr, corpus, atUnlock };
  });

  return { liquidCorpus, lockedCorpus, lockedGroups };
}

export function _renderDecumulationCard(snaps: Snapshot[], accounts: Account[]): void {
  const el = document.getElementById('nw-dd-panel');
  if (!el) return;

  if (snaps.length === 0) {
    _setPanelHtml(el, '');
    return;
  }

  const latestSnap = snaps[snaps.length - 1];
  _ensureRetirementDate(latestSnap);
  const latestMonth = latestSnap.date.substring(0, 7);
  const retired = dd.retired;
  const since = dd.retiredSince || latestMonth;
  // Someone who retired after the latest snapshot starts from their retirement month.
  const startMonth = retired ? (since > latestMonth ? since : latestMonth) : dd.retirementDate;
  const plannedDateReached = !retired && dd.retirementDate <= currentMonth();
  // Older retirements would leave nothing of the 40-year model.
  const earliestSince = shiftMonth(latestMonth, -468);

  // Derive return % from the value-weighted average of configured account returns,
  // unless the user has manually edited the field.
  if (!dd.returnPctManual) {
    let totalValue = 0;
    let weightedReturn = 0;
    for (const a of accounts) {
      const val = (latestSnap[a.id || ''] as number) || 0;
      totalValue += val;
      weightedReturn += val * (a.annualReturnPct || 0);
    }
    const derived = totalValue > 0 ? Math.round((weightedReturn / totalValue) * 10) / 10 : 0;
    dd.returnPct = derived > 0 ? derived : 4; // fall back to 4% if no return configured
  }

  const corpus = plannedDateReached ? null : _buildCorpusAtRetirement(snaps, accounts, startMonth);
  const liquid = corpus?.liquidCorpus ?? 0;

  // A typed value is kept per strategy; otherwise the suggestion follows the balance at retirement.
  const suggestedWithdrawal =
    dd.strategy === 'pct' ? 4 : liquid > 0 ? Math.round((liquid * 0.04) / 12) : 0;
  const typed = retired ? nw._ddRetiredWithdrawal : nw._ddManualWithdrawal;
  const manualWithdrawal = typed[dd.strategy];
  // A rate means the same before and after retiring, so the plan's rate carries over.
  const fallback =
    retired && dd.strategy === 'pct'
      ? (nw._ddManualWithdrawal.pct ?? suggestedWithdrawal)
      : suggestedWithdrawal;
  const withdrawal = manualWithdrawal ?? fallback;
  // Once retired the amount must not follow the balance, so the first suggestion is saved.
  if (retired && manualWithdrawal == null && dd.strategy !== 'pct' && withdrawal > 0) {
    typed[dd.strategy] = withdrawal;
    _persistDrawdownSetting(DD_RETIRED_WITHDRAWAL_KEYS[dd.strategy], String(withdrawal));
  }

  const unlocks = (corpus?.lockedGroups ?? [])
    .filter((g) => g.atUnlock > 0)
    .map((g) => ({ month: `${g.unlockYear}-01`, value: g.atUnlock }));

  // Horizon: simulate up to 40 years after retirement (480 months)
  const DD_MONTHS = 480 - (retired ? Math.max(0, _monthDiff(since, latestMonth)) : 0);

  let ddSeries: ReturnType<typeof decumulationSeries> = [];
  let endMonth: string | null = null;
  let answerHtml = '';

  if (liquid > 0 && withdrawal > 0) {
    // Simulate with the nominal return. The chart's real-value overlay (ddRealSeries below)
    // is produced by _deflateByInflation, applying inflation twice (once here and once there)
    // would incorrectly double-count it.
    // For 'four-pct' (inflation-linked), pass inflation so withdrawals are indexed annually.
    ddSeries = decumulationSeries(
      liquid,
      dd.strategy,
      withdrawal,
      dd.returnPct,
      DD_MONTHS,
      startMonth,
      nw._inflationRate,
      unlocks,
    );
    endMonth = decumulationDuration(ddSeries);
    const lastsTip = infoTip(t.retirement.lastsTip);
    if (endMonth) {
      const [ey, em] = endMonth.split('-').map(Number);
      const [ry, rm] = (retired ? since : dd.retirementDate).split('-').map(Number);
      const totalMonths = (ey - ry) * 12 + (em - rm);
      answerHtml = `<div class="proj-answer-row"><span class="proj-answer-value neg">${t.retirement.runsOut(fmtMon(endMonth))}</span>
          <span class="proj-answer-delta">${
            retired
              ? t.retirement.afterRetiringIn(
                  Math.floor(totalMonths / 12),
                  totalMonths % 12,
                  fmtMon(since),
                )
              : t.retirement.afterRetiring(Math.floor(totalMonths / 12), totalMonths % 12)
          }${lastsTip}</span></div>`;
      const later = unlocks.find((u) => u.month > endMonth!);
      if (later) {
        answerHtml += `<p class="note">${t.retirement.moreUnlocks(fmtMon(later.month))}</p>`;
      }
    } else {
      answerHtml = `<div class="proj-answer-row"><span class="proj-answer-value pos">${t.retirement.lasts}</span>
          <span class="proj-answer-delta">${retired ? t.retirement.retiredSinceMonth(fmtMon(since)) : t.retirement.afterRetiringMonth(fmtMon(dd.retirementDate))}${lastsTip}</span></div>`;
    }
  }

  const firstMonthWithdrawal = ddSeries.length > 0 ? ddSeries[0].withdrawal : 0;
  const withdrawalCaption =
    dd.strategy === 'pct'
      ? retired
        ? t.retirement.pctCaptionRetired
        : t.retirement.pctCaption
      : dd.strategy === 'four-pct'
        ? nw._inflationRate > 0
          ? t.retirement.rises(nw._inflationRate)
          : t.retirement.setInflation
        : t.retirement.sameAmount;

  // Inflation-adjusted (real) drawdown series
  const ddShowReal = nw._inflationRate > 0 && ddSeries.length > 0;
  const ddRealSeries = ddShowReal ? _deflateByInflation(ddSeries, nw._inflationRate) : null;

  // Break-even (sustainable) monthly withdrawal: the amount where growth exactly offsets withdrawals.
  // Above this level the balance declines; near this level small changes have an outsized effect.
  // An inflation-linked withdrawal only lasts forever if growth also covers its yearly rise.
  const indexedBy = dd.strategy === 'four-pct' ? nw._inflationRate : 0;
  const breakEvenMonthly = Math.max(
    0,
    Math.round(liquid * (Math.pow((1 + dd.returnPct / 100) / (1 + indexedBy / 100), 1 / 12) - 1)),
  );

  const lockedTip = infoTip(t.retirement.lockedTip);
  const lockedParts = corpus
    ? corpus.lockedGroups.map(
        (g, i, all) =>
          `<span class="proj-balance-locked">${t.retirement.lockedUntil(fmtEur(g.corpus), esc(g.unlockYear))}${i === all.length - 1 ? lockedTip : ''}</span>`,
      )
    : [];
  const balanceLine = corpus
    ? `<div class="proj-balance"><span><strong>${fmtEur(liquid)}</strong> ${retired && startMonth === latestMonth ? t.retirement.availableToday(fmtMon(latestMonth)) : t.retirement.availableIn(fmtMon(startMonth))}</span>${lockedParts.join('')}</div>`
    : '';

  const isPct = dd.strategy === 'pct';
  const withdrawalLabel = isPct ? t.retirement.rate : t.retirement.monthlyWithdrawal;
  const withdrawalUnit = isPct ? t.planning.perYear : t.planning.perMonth;

  // Warn when within ±20% of break-even, in this zone, €/month changes cause nonlinear outcomes.
  const nearBreakEven =
    !isPct &&
    breakEvenMonthly > 0 &&
    withdrawal > 0 &&
    Math.abs(withdrawal - breakEvenMonthly) / breakEvenMonthly < 0.2;

  const strategyBtn = (id: DecumulationStrategy) =>
    `<button class="btn btn-sm btn-ghost${dd.strategy === id ? ' active' : ''}" type="button" data-dd-strategy="${id}" aria-pressed="${dd.strategy === id}">${DD_STRATEGY_LABELS[id]}</button>`;
  const statusBtn = (value: boolean, label: string) =>
    `<button class="btn btn-sm btn-ghost${retired === value ? ' active' : ''}" type="button" data-dd-retired="${value}" aria-pressed="${retired === value}">${label}</button>`;
  const resetBtn = (id: string, title: string) =>
    `<button id="${id}" class="btn btn-sm btn-ghost proj-reset" type="button" title="${title}" aria-label="${title}">↺</button>`;

  _setPanelHtml(
    el,
    `
      <div class="range-toggle segmented u-mb-4" id="dd-status-toggle" role="group" aria-label="${t.retirement.status}">
        ${statusBtn(false, t.retirement.working)}${statusBtn(true, t.retirement.retired)}
      </div>
      ${
        plannedDateReached
          ? `<p class="proj-warn" role="note">${t.retirement.plannedReached(fmtMon(dd.retirementDate))}</p>`
          : ''
      }
      ${answerHtml ? `<div class="proj-answer" id="nw-dd-answer">${answerHtml}</div>` : ''}
      ${
        liquid > 0 && withdrawal > 0
          ? `<div class="proj-stats">
              <div class="proj-stat">
                <span class="proj-stat-label">${retired ? t.retirement.next : t.retirement.first}</span>
                <span class="proj-stat-value">${t.planning.amountPerMonth(fmtEur(firstMonthWithdrawal))}</span>
                <span class="proj-stat-sub">${esc(withdrawalCaption)}</span>
              </div>
              ${
                liquid > 0 && dd.returnPct > 0 && !isPct
                  ? `<div class="proj-stat">
                      <span class="proj-stat-label">${t.retirement.breakEven}${infoTip(t.retirement.breakEvenTip)}</span>
                      <span class="proj-stat-value">${breakEvenMonthly > 0 ? t.planning.amountPerMonth(fmtEur(breakEvenMonthly)) : t.retirement.none}</span>
                      <span class="proj-stat-sub">${breakEvenMonthly <= 0 ? t.retirement.belowInflation : withdrawal > breakEvenMonthly ? t.retirement.more : t.retirement.less}</span>
                    </div>`
                  : ''
              }
            </div>`
          : ''
      }
      <div class="proj-controls">
        <div class="proj-field">
          <label class="form-label" for="dd-retirement-date">${retired ? t.retirement.retiredSince : t.retirement.start}</label>
          <input id="dd-retirement-date" class="form-input" type="month"
                 value="${retired ? since : dd.retirementDate}"
                 ${retired ? `min="${earliestSince}" max="${currentMonth()}"` : `min="${shiftMonth(latestMonth, 1)}"`}
                 aria-label="${retired ? t.retirement.retiredSince : t.retirement.startDate}">
        </div>
        <div class="proj-field proj-field-wide">
          <span class="form-label" id="dd-strategy-label">${t.retirement.strategy}${infoTip(t.retirement.strategyTip)}</span>
          <div class="range-toggle segmented" id="dd-strategy-toggle" role="group" aria-labelledby="dd-strategy-label">
            ${strategyBtn('fixed')}${strategyBtn('four-pct')}${strategyBtn('pct')}
          </div>
        </div>
        <div class="proj-field">
          <label class="form-label" for="dd-withdrawal">${withdrawalLabel}</label>
          <div class="proj-input-row">
            ${suffixed(`<input id="dd-withdrawal" data-number="${isPct ? 'decimal' : 'money'}" class="form-input" type="text" inputmode="decimal" value="${formatNumberInput(withdrawal, isPct ? 'decimal' : 'money')}" aria-label="${withdrawalLabel} (${withdrawalUnit})">`, withdrawalUnit)}
            ${manualWithdrawal != null ? resetBtn('dd-withdrawal-reset', retired && isPct ? t.retirement.resetPlan : t.retirement.resetSuggested) : ''}
          </div>
        </div>
        <div class="proj-field">
          <label class="form-label" for="dd-return">${t.retirement.returnLabel}</label>
          <div class="proj-input-row">
            ${suffixed(`<input id="dd-return" data-number="decimal" class="form-input" type="text" inputmode="decimal" value="${formatNumberInput(dd.returnPct, 'decimal')}" aria-label="${t.retirement.returnAria}">`, t.planning.perYear)}
            ${dd.returnPctManual ? resetBtn('dd-return-reset', t.retirement.resetReturn) : ''}
          </div>
          ${dd.returnPctManual ? '' : `<span class="proj-hint">${t.retirement.fromAccounts}</span>`}
        </div>
      </div>
      ${nearBreakEven ? `<p class="proj-warn" role="note">${t.retirement.nearBreakEven}</p>` : ''}
      ${
        liquid > 0 && withdrawal > 0
          ? `${balanceLine}
            <div class="chart-wrap chart-h-lg chart-zoomable"><div id="c-nw-decumulation" class="chart-host" role="img" aria-label="${t.retirement.chartLabel}"></div></div>`
          : `<p class="u-ink-3 note">
              ${
                liquid <= 0
                  ? plannedDateReached
                    ? ''
                    : retired
                      ? t.retirement.noMoney
                      : t.retirement.laterDate
                  : t.retirement.enterAmount
              }
             </p>`
      }
      <p class="note planning-caveat">${nw._inflationRate > 0 ? t.retirement.preTaxReal(nw._inflationRate) : t.retirement.preTax}</p>
      <details class="inline-details">
        <summary>${t.retirement.limitsTitle}</summary>
        <ul class="proj-limits">
          <li>${t.retirement.limitPreTax}</li>
          <li>${t.retirement.limitSequence}</li>
          ${retired ? `<li>${t.retirement.limitRetired}</li>` : ''}
          <li>${t.retirement.limitLocked}</li>
        </ul>
      </details>
    `,
  );

  if (ddSeries.length > 0 && liquid > 0) {
    _renderDecumulationChart(ddSeries, ddRealSeries, liquid, endMonth);
  } else {
    disposeChart('c-nw-decumulation');
  }

  // Bind controls (only once per render; old listeners are discarded with innerHTML replacement)
  const dateInput = document.getElementById('dd-retirement-date') as HTMLInputElement | null;
  const withdrawalInput = document.getElementById('dd-withdrawal') as HTMLInputElement | null;
  const returnInput = document.getElementById('dd-return') as HTMLInputElement | null;
  const strategyToggle = document.getElementById('dd-strategy-toggle') as HTMLElement | null;

  const rerender = () => _renderDecumulationCard(snaps, accounts);
  // Leaving a field by pressing one of the card's buttons fires `change` before the
  // click. Replacing the card at that point would swallow the click.
  let pressing = false;
  el.querySelectorAll<HTMLButtonElement>('button:not(.info-tip)').forEach((button) =>
    button.addEventListener('pointerdown', () => {
      pressing = true;
      const release = () =>
        setTimeout(() => {
          pressing = false;
          // Still there if the press did not end in a click that redrew the card.
          if (button.isConnected) rerender();
        });
      window.addEventListener('pointerup', release, { once: true });
    }),
  );
  const rerenderUnlessPressing = () =>
    queueMicrotask(() => {
      if (!pressing) rerender();
    });

  const keys = retired ? DD_RETIRED_WITHDRAWAL_KEYS : DD_WITHDRAWAL_KEYS;
  const setRetired = (value: boolean) => {
    if (value === dd.retired) return;
    dd.retired = value;
    _persistDrawdownSetting('dd_retired', value ? '1' : null);
    if (value) {
      dd.retiredSince = dd.retirementDate <= currentMonth() ? dd.retirementDate : latestMonth;
      _persistDrawdownSetting('dd_retired_since', dd.retiredSince);
    } else {
      // Switching back is the undo, so nothing of the retirement is kept.
      dd.retiredSince = '';
      _persistDrawdownSetting('dd_retired_since', null);
      nw._ddRetiredWithdrawal = {};
      for (const key of Object.values(DD_RETIRED_WITHDRAWAL_KEYS))
        _persistDrawdownSetting(key, null);
    }
    renderNW(snaps);
  };
  el.querySelectorAll<HTMLButtonElement>('[data-dd-retired]').forEach((btn) =>
    btn.addEventListener('click', () => setRetired(btn.dataset.ddRetired === 'true')),
  );
  const saveManualWithdrawal = (value: string): boolean => {
    const v = parseNumberInput(value, isPct ? 'decimal' : 'money');
    if (!isFinite(v) || v <= 0 || (isPct && v > 100)) return false;
    withdrawalInput?.removeAttribute('aria-invalid');
    typed[dd.strategy] = v;
    _persistDrawdownSetting(keys[dd.strategy], String(v));
    return true;
  };

  dateInput?.addEventListener('change', () => {
    const v = dateInput.value.trim();
    const valid = retired ? v >= earliestSince && v <= currentMonth() : v > latestMonth;
    if (/^\d{4}-\d{2}$/.test(v) && valid) {
      if (retired) dd.retiredSince = v;
      else dd.retirementDate = v;
      _persistDrawdownSetting(retired ? 'dd_retired_since' : 'dd_retirement_date', v);
      rerender();
    } else {
      // Show the date the figures are still based on, not the one that was ignored.
      dateInput.value = retired ? since : dd.retirementDate;
    }
  });

  withdrawalInput?.addEventListener('change', () => {
    if (!saveManualWithdrawal(withdrawalInput.value)) {
      withdrawalInput.setAttribute('aria-invalid', 'true');
      return;
    }
    rerenderUnlessPressing();
  });

  document.getElementById('dd-withdrawal-reset')?.addEventListener('click', () => {
    delete typed[dd.strategy];
    _persistDrawdownSetting(keys[dd.strategy], null);
    rerender();
  });

  returnInput?.addEventListener('change', () => {
    const v = parseNumberInput(returnInput.value, 'decimal');
    if (isFinite(v) && v >= 0) {
      returnInput.removeAttribute('aria-invalid');
      dd.returnPct = Math.min(v, 20);
      dd.returnPctManual = true;
      _persistDrawdownSetting('dd_return_pct', String(dd.returnPct));
      rerenderUnlessPressing();
    } else {
      returnInput.setAttribute('aria-invalid', 'true');
    }
  });

  const resetReturnBtn = document.getElementById('dd-return-reset') as HTMLButtonElement | null;
  resetReturnBtn?.addEventListener('click', () => {
    dd.returnPctManual = false;
    dd.returnPct = 0; // will be re-derived on next render
    _persistDrawdownSetting('dd_return_pct', null);
    rerender();
  });

  strategyToggle?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-dd-strategy]') as HTMLElement | null;
    if (!btn) return;
    const newStrategy = btn.dataset.ddStrategy as DecumulationStrategy;
    if (newStrategy === dd.strategy) return;
    if (withdrawalInput && !saveManualWithdrawal(withdrawalInput.value)) {
      withdrawalInput.setAttribute('aria-invalid', 'true');
      return;
    }
    dd.strategy = newStrategy;
    _persistDrawdownSetting('dd_strategy', dd.strategy);
    rerender();
  });

  // Re-bind any infoTips rendered in this card (needed on every re-render)
  attachInfoTips(el);
}
