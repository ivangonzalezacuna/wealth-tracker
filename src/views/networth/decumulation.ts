import { formatNumberInput, parseNumberInput } from '../../number';
import { nw } from './state';
import { fmtEur, fmtEur2, fmtMon, esc, currentMonth } from '../../utils';
import { shiftMonth } from '../../model/monthCalendar';
import {
  forecastMultiAccountSeries,
  decumulationSeries,
  decumulationDuration,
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
    ? `Portfolio balance (real, ${nw._inflationRate}% inflation)`
    : 'Portfolio balance';
  const balance = (ddRealSeries ?? ddSeries).map((p, i) => [times[i], p.value] as Pt);
  const last = times[times.length - 1];
  const depletion = endMonth ? monthToTime(endMonth) : null;
  // The empty stretch ends early if locked money arrives after it.
  const refill = endMonth ? ddSeries.find((p) => p.month > endMonth && p.value > 0) : undefined;
  const depletedEnd = refill ? monthToTime(refill.month) : last;

  renderChart(
    'c-nw-decumulation',
    ({ tokens: t }) => ({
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
          lineStyle: { width: 2, color: t.brand },
          itemStyle: { color: t.brand },
          areaStyle: { color: toRgba(t.brand, 0.08) },
          markArea:
            depletion !== null && depletion < last
              ? {
                  silent: true,
                  itemStyle: { color: toRgba(t.neg, 0.07) },
                  // Centred in the empty zone: the top is taken by the starting-balance label.
                  label: { show: true, position: 'inside', color: t.neg, fontSize: 10 },
                  data: [[{ name: 'Depleted', xAxis: depletion }, { xAxis: depletedEnd }]],
                }
              : undefined,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: [4, 4], color: t.ink3, width: 1 },
            label: {
              formatter: `Starting balance ${fmtEurCompact(startingCorpus)}`,
              color: t.ink3,
              fontSize: 10,
              position: 'insideEndTop',
            },
            data: [{ yAxis: startingCorpus }],
          },
        },
        ...(ddRealSeries
          ? [
              {
                name: 'Portfolio balance (nominal)',
                type: 'line' as const,
                data: ddSeries.map((p, i) => [times[i], p.value] as Pt),
                showSymbol: false,
                smooth: 0.3,
                lineStyle: { width: 1.25, type: [5, 3], color: t.ink3 },
                itemStyle: { color: t.ink3 },
              },
            ]
          : []),
        {
          name: 'Monthly withdrawal',
          type: 'line',
          yAxisIndex: 1,
          data: ddSeries.map((p, i) => [times[i], p.withdrawal] as Pt),
          showSymbol: false,
          smooth: 0.3,
          lineStyle: { width: 1.25, color: t.warn },
          itemStyle: { color: t.warn },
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
    const lastsTip = infoTip(
      'When the projected liquid balance reaches zero. "40+ years" means it does not run out within the 40-year model, which is not a guarantee that it never will.',
    );
    if (endMonth) {
      const [ey, em] = endMonth.split('-').map(Number);
      const [ry, rm] = (retired ? since : dd.retirementDate).split('-').map(Number);
      const totalMonths = (ey - ry) * 12 + (em - rm);
      answerHtml = `<div class="proj-answer-row"><span class="proj-answer-value neg">Runs out ${fmtMon(endMonth)}</span>
          <span class="proj-answer-delta">${Math.floor(totalMonths / 12)}y ${totalMonths % 12}m ${retired ? `after retiring in ${fmtMon(since)}` : 'after retiring'}${lastsTip}</span></div>`;
      const later = unlocks.find((u) => u.month > endMonth!);
      if (later) {
        answerHtml += `<p class="note">More money unlocks in ${fmtMon(later.month)}, after this gap.</p>`;
      }
    } else {
      answerHtml = `<div class="proj-answer-row"><span class="proj-answer-value pos">Lasts 40+ years</span>
          <span class="proj-answer-delta">${retired ? `retired since ${fmtMon(since)}` : `after retiring in ${fmtMon(dd.retirementDate)}`}${lastsTip}</span></div>`;
    }
  }

  const firstMonthWithdrawal = ddSeries.length > 0 ? ddSeries[0].withdrawal : 0;
  const withdrawalCaption =
    dd.strategy === 'pct'
      ? retired
        ? 'next 12 months; shrinks as balance falls'
        : 'first year; shrinks as balance falls'
      : dd.strategy === 'four-pct'
        ? nw._inflationRate > 0
          ? `rises ${nw._inflationRate}% each year`
          : 'set inflation above to index it'
        : 'same amount every month';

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

  const lockedTip = infoTip(
    'Money still locked at retirement (e.g. pensions) joins the withdrawal simulation in January of its unlock year, grown at its own return and without further contributions.',
  );
  const lockedParts = corpus
    ? corpus.lockedGroups.map(
        (g, i, all) =>
          `<span class="proj-balance-locked">${fmtEur(g.corpus)} locked until ${esc(g.unlockYear)}${i === all.length - 1 ? lockedTip : ''}</span>`,
      )
    : [];
  const balanceLine = corpus
    ? `<div class="proj-balance"><span><strong>${fmtEur(liquid)}</strong> available ${retired && startMonth === latestMonth ? `today (${fmtMon(latestMonth)})` : `in ${fmtMon(startMonth)}`}</span>${lockedParts.join('')}</div>`
    : '';

  const isPct = dd.strategy === 'pct';
  const withdrawalLabel = isPct ? 'Withdrawal rate' : 'Monthly withdrawal';
  const withdrawalUnit = isPct ? '%/yr' : '€/mo';

  // Warn when within ±20% of break-even, in this zone, €/month changes cause nonlinear outcomes.
  const nearBreakEven =
    !isPct &&
    breakEvenMonthly > 0 &&
    withdrawal > 0 &&
    Math.abs(withdrawal - breakEvenMonthly) / breakEvenMonthly < 0.2;

  const strategyBtn = (id: DecumulationStrategy, label: string) =>
    `<button class="btn btn-sm btn-ghost${dd.strategy === id ? ' active' : ''}" type="button" data-dd-strategy="${id}" aria-pressed="${dd.strategy === id}">${label}</button>`;
  const statusBtn = (value: boolean, label: string) =>
    `<button class="btn btn-sm btn-ghost${retired === value ? ' active' : ''}" type="button" data-dd-retired="${value}" aria-pressed="${retired === value}">${label}</button>`;
  const resetBtn = (id: string, title: string) =>
    `<button id="${id}" class="btn btn-sm btn-ghost proj-reset" type="button" title="${title}" aria-label="${title}">↺</button>`;

  _setPanelHtml(
    el,
    `
      <div class="range-toggle segmented u-mb-4" id="dd-status-toggle" role="group" aria-label="Status">
        ${statusBtn(false, 'Still working')}${statusBtn(true, 'Already retired')}
      </div>
      ${
        plannedDateReached
          ? `<p class="proj-warn" role="note">Your planned start, ${fmtMon(dd.retirementDate)}, has been reached. If you have retired, switch to Already retired. If not, choose a later start.</p>`
          : ''
      }
      ${answerHtml ? `<div class="proj-answer" id="nw-dd-answer">${answerHtml}</div>` : ''}
      ${
        liquid > 0 && withdrawal > 0
          ? `<div class="proj-stats">
              <div class="proj-stat">
                <span class="proj-stat-label">${retired ? 'Next withdrawal' : 'First withdrawal'}</span>
                <span class="proj-stat-value">${fmtEur(firstMonthWithdrawal)}/mo</span>
                <span class="proj-stat-sub">${esc(withdrawalCaption)}</span>
              </div>
              ${
                liquid > 0 && dd.returnPct > 0 && !isPct
                  ? `<div class="proj-stat">
                      <span class="proj-stat-label">Break-even${infoTip('Model estimate of the monthly amount where projected growth exactly offsets withdrawals. Above it the balance declines; below it, the balance grows. For an inflation-linked withdrawal it is the starting amount that growth can also raise every year. It is not a safe-spending limit, and results are very sensitive near this threshold.')}</span>
                      <span class="proj-stat-value">${breakEvenMonthly > 0 ? `${fmtEur(breakEvenMonthly)}/mo` : 'None'}</span>
                      <span class="proj-stat-sub">${breakEvenMonthly <= 0 ? 'return does not beat inflation' : withdrawal > breakEvenMonthly ? 'you withdraw more' : 'you withdraw less'}</span>
                    </div>`
                  : ''
              }
            </div>`
          : ''
      }
      <div class="proj-controls">
        <div class="proj-field">
          <label class="planning-label" for="dd-retirement-date">${retired ? 'Retired since' : 'Start'}</label>
          <input id="dd-retirement-date" class="planning-input" type="month"
                 value="${retired ? since : dd.retirementDate}"
                 ${retired ? `min="${earliestSince}" max="${currentMonth()}"` : `min="${shiftMonth(latestMonth, 1)}"`}
                 aria-label="${retired ? 'Retired since' : 'Retirement start date'}">
        </div>
        <div class="proj-field proj-field-wide">
          <span class="planning-label" id="dd-strategy-label">Strategy${infoTip('Fixed €: the same amount every month. Inflation-linked €: a starting amount raised each year by the inflation rate (the classic “4% rule”). % of balance: a fixed share of whatever is left, so income falls with the balance but never runs out.')}</span>
          <div class="range-toggle segmented" id="dd-strategy-toggle" role="group" aria-labelledby="dd-strategy-label">
            ${strategyBtn('fixed', 'Fixed €')}${strategyBtn('four-pct', 'Inflation-linked €')}${strategyBtn('pct', '% of balance')}
          </div>
        </div>
        <div class="proj-field">
          <label class="planning-label" for="dd-withdrawal">${withdrawalLabel} <span class="proj-unit">${withdrawalUnit}</span></label>
          <div class="proj-input-row">
            <input id="dd-withdrawal" class="planning-input" type="text" inputmode="decimal"
                   value="${formatNumberInput(withdrawal, isPct ? 'decimal' : 'money')}"
                   aria-label="${withdrawalLabel} (${withdrawalUnit})">
            ${manualWithdrawal != null ? resetBtn('dd-withdrawal-reset', retired && isPct ? "Reset to your plan's rate" : 'Reset to suggested (4% of balance)') : ''}
          </div>
        </div>
        <div class="proj-field">
          <label class="planning-label" for="dd-return">Return in retirement <span class="proj-unit">%/yr</span></label>
          <div class="proj-input-row">
            <input id="dd-return" class="planning-input" type="text" inputmode="decimal"
                   value="${formatNumberInput(dd.returnPct, 'decimal')}"
                   aria-label="Expected annual return in retirement (%/yr)">
            ${dd.returnPctManual ? resetBtn('dd-return-reset', 'Reset to the value-weighted return of your accounts') : ''}
          </div>
          ${dd.returnPctManual ? '' : '<span class="proj-hint">From your accounts</span>'}
        </div>
      </div>
      ${
        nearBreakEven
          ? `<p class="proj-warn" role="note">Close to break-even: small changes here make a big difference over 40 years.</p>`
          : ''
      }
      ${
        liquid > 0 && withdrawal > 0
          ? `${balanceLine}
            <div class="chart-wrap chart-h-lg chart-zoomable"><div id="c-nw-decumulation" class="chart-host" role="img" aria-label="Retirement drawdown chart"></div></div>`
          : `<p class="u-ink-3 note">
              ${
                liquid <= 0
                  ? plannedDateReached
                    ? ''
                    : retired
                      ? 'No money is available yet to withdraw from.'
                      : 'Set a retirement date that is after your latest snapshot to project the starting balance.'
                  : 'Enter a withdrawal amount to see the retirement withdrawal projection.'
              }
             </p>`
      }
      <p class="note planning-caveat">Pre-tax amounts with a fixed yearly return${nw._inflationRate > 0 ? `; balances in today's euros (${nw._inflationRate}% inflation)` : ''}.</p>
      <details class="inline-details">
        <summary>Model limitations</summary>
        <ul class="proj-limits">
          <li>Withdrawals are pre-tax, so spendable income will be lower depending on your tax situation.</li>
          <li>One fixed return every year: no sequence-of-returns risk. A market fall early in retirement would deplete the balance faster than shown.</li>
          ${retired ? `<li>The monthly withdrawal is what you take out now. Update it when your spending changes.</li>` : ''}
          <li>Locked accounts join in January of their unlock year; without an unlock year they never join. The return defaults to the value-weighted average of your configured account returns.</li>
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
