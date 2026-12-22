import { formatNumberInput, parseNumberInput } from '../number';
import { missingMonths, monthRange, monthRunLabel, shiftMonth } from '../model/monthCalendar';
import { shortAccountType } from '../model/accountTypes';
import { parseGoalAmount } from '../model/goals';
import {
  snapTotal,
  fmtEur,
  fmtEur2,
  fmtMon,
  fmtEurSigned,
  fmtPctSigned,
  fmtPctVal,
  esc,
  safeColor,
  currentMonth,
  showNote,
  missingMonthsNote,
  OVERDRAWN_BADGE,
} from '../utils';
import {
  getAccounts,
  getACCTS,
  getContributionBudgetAmount,
  getContributionInterval,
  getGoals,
  getNumberSetting,
  getSettings,
  setSetting,
  setSettings,
} from '../store/config';
import { annualizeContrib } from '../model/contributions';
import { isAccountClosedInMonth, isAccountOpenNow } from '../model/accounts';
import {
  formatMonthsEta,
  forecastMultiAccountSeries,
  forecastMonthsToTargetMulti,
} from '../model/forecast';
import type { AccountForecastInput, DecumulationStrategy } from '../model/forecast';
import type { Snapshot, Account, GoalMilestone, Settings } from '../types';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import {
  axisTooltip,
  keepChartHosts,
  drillHint,
  fmtEurCompact,
  monthTimeAxis,
  monthToTime,
  nearestMonth,
  renderChart,
  gappedLine,
} from './charts';
import { drillToSnapshot } from './drill';
import { renderPropertyOverview } from './properties';
import { _renderDecumulationCard } from './networth/decumulation';
import { nw } from './networth/state';
import { suffixed } from '../ui/dialogParts';
import { _renderForecastChart } from './networth/forecast';

export type Pt = [number, number];
export type ForecastScenario = {
  id: 'optimistic' | 'pessimistic';
  label: string;
  returnDeltaPct: number;
  contribDeltaAmt: number; // €/month at portfolio level
};
const _SCN_STORAGE_KEY: Record<'optimistic' | 'pessimistic', string> = {
  optimistic: 'wt_scn_optimistic',
  pessimistic: 'wt_scn_pessimistic',
};

function _loadScenarioFromStorage(
  id: 'optimistic' | 'pessimistic',
  defaults: { returnDeltaPct: number; contribDeltaAmt: number },
): { returnDeltaPct: number; contribDeltaAmt: number } {
  try {
    const raw = localStorage.getItem(_SCN_STORAGE_KEY[id]);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      const p = parsed as Record<string, unknown>;
      const ret =
        typeof p['returnDeltaPct'] === 'number' ? p['returnDeltaPct'] : defaults.returnDeltaPct;
      const contrib =
        typeof p['contribDeltaAmt'] === 'number' ? p['contribDeltaAmt'] : defaults.contribDeltaAmt;
      return { returnDeltaPct: ret, contribDeltaAmt: contrib };
    }
  } catch {
    // ignore
  }
  return defaults;
}

export function _saveScenarioToStorage(scenario: ForecastScenario): void {
  try {
    localStorage.setItem(
      _SCN_STORAGE_KEY[scenario.id],
      JSON.stringify({
        returnDeltaPct: scenario.returnDeltaPct,
        contribDeltaAmt: scenario.contribDeltaAmt,
      }),
    );
  } catch {
    // ignore
  }
}

function _defaultForecastScenarios(): ForecastScenario[] {
  const optDefaults = { returnDeltaPct: 2, contribDeltaAmt: 200 };
  const pesDefaults = { returnDeltaPct: -2, contribDeltaAmt: -200 };
  const opt = _loadScenarioFromStorage('optimistic', optDefaults);
  const pes = _loadScenarioFromStorage('pessimistic', pesDefaults);
  return [
    {
      id: 'optimistic',
      label: 'Optimistic',
      returnDeltaPct: opt.returnDeltaPct,
      contribDeltaAmt: opt.contribDeltaAmt,
    },
    {
      id: 'pessimistic',
      label: 'Pessimistic',
      returnDeltaPct: pes.returnDeltaPct,
      contribDeltaAmt: pes.contribDeltaAmt,
    },
  ];
}
nw._scenarios = _defaultForecastScenarios();

// Decumulation card state
export const dd = {
  retirementDate: '', // e.g. "2060-01"; empty = not set
  strategy: 'fixed' as DecumulationStrategy,
  returnPct: 0, // annual return % during retirement; 0 = derive from accounts on each render
  returnPctManual: false, // true once user has edited the return-rate input
  retired: false,
  retiredSince: '', // e.g. "2026-03"; kept apart from retirementDate so switching back restores the plan
};
// Typed withdrawal per strategy (€/month for fixed/four-pct, annual % for pct). Strategies
// without a typed value use the suggestion derived from the balance at retirement.
export const DD_WITHDRAWAL_KEYS: Record<DecumulationStrategy, string> = {
  fixed: 'dd_withdrawal_fixed',
  'four-pct': 'dd_withdrawal_four_pct',
  pct: 'dd_withdrawal_pct',
};
// The same once retired, so that switching back leaves the plan's amounts as they were.
export const DD_RETIRED_WITHDRAWAL_KEYS: Record<DecumulationStrategy, string> = {
  fixed: 'dd_retired_withdrawal_fixed',
  'four-pct': 'dd_retired_withdrawal_four_pct',
  pct: 'dd_retired_withdrawal_pct',
};
// Stage fast planning edits synchronously so a reload cannot outrun IndexedDB.
const DD_PENDING_SETTING_PREFIX = 'wealth-tracker-pending-drawdown-';
const DD_UNSET_SETTING = '__unset__';

const DD_SETTING_KEYS = [
  'dd_retirement_date',
  'dd_strategy',
  ...Object.values(DD_WITHDRAWAL_KEYS),
  'dd_return_pct',
  'dd_retired',
  'dd_retired_since',
  ...Object.values(DD_RETIRED_WITHDRAWAL_KEYS),
];

function _readWithdrawals(
  s: Settings,
  keys: Record<DecumulationStrategy, string>,
): Partial<Record<DecumulationStrategy, number>> {
  const result: Partial<Record<DecumulationStrategy, number>> = {};
  for (const [strategy, key] of Object.entries(keys)) {
    const v = Number(s[key]);
    if (isFinite(v) && v > 0 && (strategy !== 'pct' || v <= 100))
      result[strategy as DecumulationStrategy] = v;
  }
  return result;
}

/** Load persisted drawdown + inflation settings from the Settings store (runs once). */
function _loadPersistedState(): void {
  if (nw._stateLoaded) return;
  nw._stateLoaded = true;
  const s = getSettings();
  for (const key of DD_SETTING_KEYS) {
    const pending = sessionStorage.getItem(DD_PENDING_SETTING_PREFIX + key);
    if (pending === null) continue;
    const saved = pending === DD_UNSET_SETTING ? undefined : pending;
    if (s[key] === saved) {
      sessionStorage.removeItem(DD_PENDING_SETTING_PREFIX + key);
    } else {
      _persistDrawdownSetting(key, saved ?? null);
      if (saved === undefined) delete s[key];
      else s[key] = saved;
    }
  }

  const infl = getNumberSetting('nw_inflation_rate', NaN);
  if (isFinite(infl) && infl >= 0) nw._inflationRate = Math.min(infl, 20);
  const ddDate = (s['dd_retirement_date'] || '').trim();
  if (/^\d{4}-\d{2}$/.test(ddDate)) dd.retirementDate = ddDate;
  const ddStrat = (s['dd_strategy'] || '').trim() as DecumulationStrategy;
  if (ddStrat === 'fixed' || ddStrat === 'four-pct' || ddStrat === 'pct') dd.strategy = ddStrat;
  nw._ddManualWithdrawal = _readWithdrawals(s, DD_WITHDRAWAL_KEYS);
  nw._ddRetiredWithdrawal = _readWithdrawals(s, DD_RETIRED_WITHDRAWAL_KEYS);
  dd.retired = s['dd_retired'] === '1';
  const since = (s['dd_retired_since'] || '').trim();
  if (/^\d{4}-\d{2}$/.test(since)) dd.retiredSince = since;
  // The old single value did not record its unit (€ or %), so it cannot be trusted.
  if (s['dd_withdrawal_param'] != null) void setSettings({ dd_withdrawal_param: null });
  const ddRet = Number(s['dd_return_pct']);
  if (isFinite(ddRet) && ddRet > 0) {
    dd.returnPct = Math.min(ddRet, 20);
    dd.returnPctManual = true;
  }
}

export function _persistDrawdownSetting(key: string, value: string | null): void {
  const storageKey = DD_PENDING_SETTING_PREFIX + key;
  const pending = value ?? DD_UNSET_SETTING;
  sessionStorage.setItem(storageKey, pending);
  const write = value === null ? setSettings({ [key]: null }) : setSetting(key, value);
  void write.then(() => {
    if (sessionStorage.getItem(storageKey) === pending) sessionStorage.removeItem(storageKey);
  });
}

/** Apply annual inflation to convert a nominal forecast series to real values. */
export function _deflateByInflation(
  series: Array<{ month: string; value: number }>,
  inflationPct: number,
): Array<{ month: string; value: number }> {
  if (inflationPct === 0) return series;
  return series.map((p, i) => ({
    month: p.month,
    value: Math.round(p.value / Math.pow(1 + inflationPct / 100, (i + 1) / 12)),
  }));
}

export function _isPrimaryInvestmentAccount(a: Account): boolean {
  return !!a.isPrimaryInvestment && (a.moneyType || '').toLowerCase() === 'investment';
}

export function _buildAccountForecastInputs(
  snap: Snapshot,
  accounts: Account[],
): AccountForecastInput[] {
  const globalContribInterval = getContributionInterval();
  const globalContribAmount = getContributionBudgetAmount();
  return accounts.map((a) => {
    const current = (snap[a.id || ''] as number) || 0;
    const annualReturnPct = a.annualReturnPct || 0;
    const accountContribInterval = a.contribInterval || 'monthly';
    const isPrimaryInvestment = _isPrimaryInvestmentAccount(a);
    const personalContribAnnual = isPrimaryInvestment
      ? annualizeContrib(globalContribAmount, globalContribInterval)
      : annualizeContrib(a.contribAmount || 0, accountContribInterval);
    const extraContribAnnual = annualizeContrib(a.extraContrib || 0, accountContribInterval);
    const annualContrib =
      !dd.retired && isAccountOpenNow(a) ? personalContribAnnual + extraContribAnnual : 0;
    const contribInterval = isPrimaryInvestment ? globalContribInterval : accountContribInterval;
    return { current, annualContrib, annualReturnPct, contribInterval };
  });
}

function _accountGroupLabel(a: Account): string {
  return (a.group || '').trim() || 'Unspecified';
}

export function _buildForecastGroupSummary(
  latestSnap: Snapshot,
  latestDate: string,
  forecastMonths: number,
  accounts: Account[],
  accountInputs: AccountForecastInput[],
): string {
  if (accounts.length === 0) return '';
  const grouped = new Map<string, { current: number; projected: number }>();
  const groups = [...new Set(accounts.map(_accountGroupLabel))];
  for (const group of groups) {
    const idxs = accounts
      .map((a, idx) => ({ a, idx }))
      .filter(({ a }) => _accountGroupLabel(a) === group)
      .map(({ idx }) => idx);
    const current = idxs.reduce((sum, idx) => {
      const key = accounts[idx]?.id || '';
      return sum + (((latestSnap[key] as number) || 0) ?? 0);
    }, 0);
    const grpInputs = idxs.map((idx) => accountInputs[idx]).filter(Boolean);
    const grpSeries =
      grpInputs.length > 0 ? forecastMultiAccountSeries(grpInputs, forecastMonths, latestDate) : [];
    const projected =
      grpSeries.length > 0 ? grpSeries[grpSeries.length - 1].value : Math.round(current);
    grouped.set(group, { current, projected });
  }
  return [...grouped.entries()]
    .sort((a, b) => b[1].projected - a[1].projected)
    .map(
      ([group, values]) =>
        `<tr><th scope="row">${esc(group)}</th><td class="num">${fmtEur(values.current)}</td><td class="num">${fmtEur(values.projected)}</td></tr>`,
    )
    .join('');
}

export function _clampScenarioReturnDelta(v: number): number {
  if (!isFinite(v)) return 0;
  return Math.max(-30, Math.min(30, v));
}

export function _clampScenarioContributionDelta(v: number): number {
  if (!isFinite(v)) return 0;
  return Math.max(-5000, Math.min(5000, v));
}

export function _applyScenarioToAccountInputs(
  accountInputs: AccountForecastInput[],
  accounts: Account[],
  scenario: ForecastScenario,
): AccountForecastInput[] {
  const adjusted = accountInputs.map((a) => ({
    ...a,
    annualReturnPct: Math.max(-100, Math.min(100, a.annualReturnPct + scenario.returnDeltaPct)),
  }));

  if (adjusted.length === 0 || scenario.contribDeltaAmt === 0) return adjusted;

  const annualDelta = scenario.contribDeltaAmt * 12;
  const idx = accounts.findIndex((a) => _isPrimaryInvestmentAccount(a) && isAccountOpenNow(a));
  if (idx < 0) return adjusted;
  adjusted[idx] = {
    ...adjusted[idx],
    annualContrib: Math.max(0, adjusted[idx].annualContrib + annualDelta),
  };
  return adjusted;
}

/** Whole months from `from` to `to` (both YYYY-MM); negative when `to` is earlier. */
export function _monthDiff(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

function _monthsLabel(months: number, suffix = ''): string {
  const m = Math.max(0, Math.round(months));
  const y = Math.floor(m / 12);
  const rest = m % 12;
  const text =
    m === 0
      ? 'on the month'
      : [y ? `${y} yr` : '', rest ? `${rest} mo` : ''].filter(Boolean).join(' ');
  return suffix && m > 0 ? `${text} ${suffix}` : text;
}

/** Renders milestones section for a goal progress card using infoTip for note icons. */
function _renderMilestonesSection(
  milestones: GoalMilestone[],
  liquidTotal: number,
  target: number,
  accountInputs: AccountForecastInput[],
  firstMet: (amount: number) => string | null,
): string {
  const valid = [...milestones]
    .filter((ms) => {
      const amt = parseGoalAmount(ms.targetAmount);
      return isFinite(amt) && amt > 0 && amt < target;
    })
    .sort((a, b) => {
      const na = parseGoalAmount(a.targetAmount);
      const nb = parseGoalAmount(b.targetAmount);
      return na - nb;
    });
  if (valid.length === 0) return '';

  const items = valid
    .map((ms) => {
      const msAmt = parseGoalAmount(ms.targetAmount);
      const reached = liquidTotal >= msAmt;
      const validDate = ms.targetDate && /^\d{4}-\d{2}$/.test(ms.targetDate) ? ms.targetDate : null;
      let status: string;
      if (reached) {
        status = `<span class="pos">Reached</span>`;
      } else {
        const etaMonths = forecastMonthsToTargetMulti(accountInputs, msAmt);
        if (etaMonths !== null) {
          const d = new Date();
          d.setMonth(d.getMonth() + etaMonths, 1);
          const etaStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          if (validDate) {
            const diff = _monthDiff(validDate, etaStr);
            status =
              diff <= 0
                ? `<span class="pos">${fmtMon(etaStr)} · ${_monthsLabel(-diff, 'early')}</span>`
                : `<span class="neg">${fmtMon(etaStr)} · ${_monthsLabel(diff, 'late')}</span>`;
          } else {
            status = `ETA ${fmtMon(etaStr)} · in ${_monthsLabel(etaMonths)}`;
          }
        } else {
          status = `<span class="note">No ETA</span>`;
        }
      }
      const metIn = reached ? firstMet(msAmt) : null;
      return `<li class="goal-ms${reached ? ' is-reached' : ''}">
        <span class="goal-ms-dot" aria-hidden="true"></span>
        <span class="goal-ms-amt">${fmtEur(msAmt)}${ms.label ? infoTip(ms.label) : ''}</span>
        <span class="goal-ms-status">${status}${metIn ? ` · ${fmtMon(metIn)}` : ''}</span>
      </li>`;
    })
    .join('');
  return `<ul class="goal-ms-list" aria-label="Milestones">${items}</ul>`;
}

/** Re-renders only the goal progress cards using latest cached state. */
function _renderGoalCards(): void {
  const snaps = nw._lastSnaps;
  const accounts = nw._lastAccounts;
  if (snaps.length === 0) return;
  const s = snaps[snaps.length - 1];

  // Exclude accounts that are locked and whose unlock year is still in the future.
  // Locked pension/AVD funds cannot be used to meet a near-term liquid goal.
  const currentYear = new Date().getFullYear();
  const liquidAccounts = accounts.filter(
    (a) => !a.locked || (a.lockedUntil ? parseInt(a.lockedUntil, 10) <= currentYear : false),
  );
  const liquidIn = (snap: Snapshot): number =>
    liquidAccounts.reduce((sum, a) => sum + ((snap[a.id || ''] as number) || 0), 0);
  const liquidTotal = liquidIn(s);
  const allTotal = snapTotal(s);
  const lockedTotal = allTotal - liquidTotal;
  const accountInputs = _buildAccountForecastInputs(s, liquidAccounts);
  // The first month end at which today's liquid accounts held the amount.
  const firstMet = (amount: number): string | null =>
    snaps.find((snap) => liquidIn(snap) >= amount)?.date ?? null;

  const goalEl = document.getElementById('nw-goal');
  if (!goalEl) return;
  const goals = getGoals();
  if (goals.length === 0) {
    goalEl.innerHTML = '';
    return;
  }

  // One block per goal; skip invalid ones.
  const panels: string[] = [];

  for (const goal of goals) {
    const target = parseGoalAmount(goal.targetNetWorth);
    if (isNaN(target) || target <= 0) continue;
    if (liquidTotal >= target) {
      const met = firstMet(target);
      panels.push(`<section class="goal-block">
        <div class="goal-head"><h3>${goal.label ? esc(goal.label) : 'Goal'}</h3><strong class="pos">Reached</strong></div>
        <div class="goal-progress" aria-hidden="true"><div class="goal-progress-bar"><div class="goal-progress-fill" style="width:100%;background:var(--pos)"></div></div></div>
        <p class="note">${fmtEur(target)} goal${met ? ` · first met ${fmtMon(met)}` : ''} · now ${fmtEur(liquidTotal)}</p>
      </section>`);
      continue;
    }

    const ratio = Math.max(0, Math.min(100, (liquidTotal / target) * 100));
    const pctComplete = Math.round(ratio);
    const remaining = Math.max(0, target - liquidTotal);
    const etaMonths = forecastMonthsToTargetMulti(accountInputs, target);
    const targetDate = (goal.targetDate || '').trim();
    const validTargetDate = /^\d{4}-\d{2}$/.test(targetDate) ? targetDate : null;

    let etaText: string;
    let isOnTrack: boolean | null = null;
    if (etaMonths !== null) {
      const etaFormatted = formatMonthsEta(etaMonths);
      const etaDate = new Date();
      etaDate.setMonth(etaDate.getMonth() + etaMonths, 1);
      const etaDateStr = `${etaDate.getFullYear()}-${String(etaDate.getMonth() + 1).padStart(2, '0')}`;
      const etaDateFmt = fmtMon(etaDateStr);
      if (validTargetDate) {
        isOnTrack = etaDateStr <= validTargetDate;
        etaText = isOnTrack
          ? `<span class="pos">On track for ${fmtMon(validTargetDate)}</span> (ETA ${etaFormatted}, ${etaDateFmt})`
          : `<span class="neg">Behind schedule</span> (ETA ${etaFormatted}, ${etaDateFmt}; target ${validTargetDate < currentMonth() ? 'was ' : ''}${fmtMon(validTargetDate)})`;
      } else {
        etaText = `ETA ${etaFormatted} (${etaDateFmt})`;
      }
    } else {
      const hasGrowthPotential = accountInputs.some(
        (a) => a.annualContrib > 0 || a.annualReturnPct > 0,
      );
      etaText = hasGrowthPotential
        ? '<span class="neg">Target not reachable within the 100-year forecast horizon. Consider increasing contributions or return rate.</span>'
        : 'Unable to estimate (set contributions or return rate)';
    }

    const title = goal.label ? esc(goal.label) : 'Goal';
    const etaLine = `<p class="note goal-eta">${etaText}</p>`;
    const pct = fmtPctVal(ratio);
    const barColor = isOnTrack === false ? 'var(--warn)' : 'var(--brand)';
    const ticks = (goal.milestones ?? [])
      .map((ms) => {
        const msAmt = parseGoalAmount(ms.targetAmount);
        if (!isFinite(msAmt) || msAmt <= 0 || msAmt >= target) return '';
        const msPos = Math.min(100, (msAmt / target) * 100);
        return `<span class="goal-tick${liquidTotal >= msAmt ? ' is-reached' : ''}" style="left:${msPos}%" title="${esc(ms.label || fmtEur(msAmt))}"></span>`;
      })
      .join('');
    panels.push(`<section class="goal-block">
      <div class="goal-head"><h3>${title}</h3><strong>${pct}<span class="sr-only"> complete</span></strong></div>
      <div class="goal-progress" aria-hidden="true">
        <div class="goal-progress-bar"><div class="goal-progress-fill" style="width:${pctComplete}%;background:${barColor}"></div>${ticks}</div>
      </div>
      <p class="note">${fmtEur(liquidTotal)} of ${fmtEur(target)} · ${fmtEur(remaining)} to go</p>
      ${etaLine}
      ${_renderMilestonesSection(goal.milestones ?? [], liquidTotal, target, accountInputs, firstMet)}
    </section>`);
  }

  if (panels.length === 0) {
    goalEl.innerHTML = '';
    return;
  }

  const monthly = Math.round(accountInputs.reduce((sum, a) => sum + a.annualContrib, 0) / 12);
  const assumption =
    monthly > 0
      ? `your planned ${fmtEur(monthly)} a month and expected returns`
      : 'your expected returns and no monthly contributions';
  const nominal = nw._inflationRate > 0 ? ' Dates ignore inflation.' : '';
  const foot = [
    goals.some((g) => parseGoalAmount(g.targetNetWorth) > liquidTotal)
      ? `Estimates assume ${assumption}.${nominal}`
      : '',
    lockedTotal > 0
      ? `Locked accounts (${fmtEur(lockedTotal)}) are not counted until their unlock year.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  goalEl.innerHTML = `<div class="card" id="nw-goal-card"><div class="card-title">Goals</div>${panels.join('')}${foot ? `<p class="note goal-foot">${foot}</p>` : ''}</div>`;
  attachInfoTips(goalEl);
}

/**
 * Renders the Net Worth tab: lead KPI (with MoM delta), per-account KPI tiles,
 * YoY/CAGR tiles, the history chart, growth-breakdown chart, and goal progress.
 */
/** Resets module-level tab state. Exposed only for unit test teardown. */
export function resetPlanningTabForTests(): void {
  nw._planningTab = 'forecast';
  nw._scenarios = [
    {
      id: 'optimistic',
      label: 'Optimistic',
      returnDeltaPct: 2,
      contribDeltaAmt: 200,
    },
    {
      id: 'pessimistic',
      label: 'Pessimistic',
      returnDeltaPct: -2,
      contribDeltaAmt: -200,
    },
  ];
  nw._showScenarioComparison = false;
  forgetPlanningSettings();
  for (const key of DD_SETTING_KEYS) {
    sessionStorage.removeItem(DD_PENDING_SETTING_PREFIX + key);
  }
}

/** Makes the next render read the planning settings again, after the stored data was replaced. */
export function forgetPlanningSettings(): void {
  nw._stateLoaded = false;
  nw._inflationRate = 0;
  dd.retirementDate = '';
  dd.strategy = 'fixed';
  nw._ddManualWithdrawal = {};
  nw._ddRetiredWithdrawal = {};
  dd.returnPct = 0;
  dd.returnPctManual = false;
  dd.retired = false;
  dd.retiredSince = '';
}

export function renderNW(snaps: Snapshot[]): void {
  renderPropertyOverview();
  _loadPersistedState();
  const ACCTS = getACCTS();
  const has = snaps.length > 0;
  document.getElementById('nw-empty')!.style.display = has ? 'none' : 'block';
  document.getElementById('nw-content')!.style.display = has ? 'block' : 'none';
  if (!has) return;

  const s = snaps[snaps.length - 1];
  const total = snapTotal(s);
  nw._lastSnaps = snaps;
  const prev = snaps.length > 1 ? snaps[snaps.length - 2] : null;
  const prevT = prev ? snapTotal(prev) : null;
  const chg = prevT !== null ? total - prevT : null;
  const chgPct = chg !== null && prevT && prevT > 0 ? (chg / prevT) * 100 : null;
  const activeA = ACCTS.filter((a) => ((s[a.key] as number) || 0) > 0);
  const accounts = getAccounts();
  nw._lastAccounts = accounts;

  // Currency map for non-EUR indicator in per-account KPIs
  const acctCurrencyMap = new Map(
    accounts.map((a) => [a.id || a.key || '', (a.currency || 'EUR').trim().toUpperCase()]),
  );

  document.getElementById('nw-kpis')!.innerHTML = `
    <div class="kpi kpi-lead">
      <div class="kpi-label">Net worth</div>
      <div class="kpi-val">${fmtEur2(total)}</div>
      <div class="kpi-sub">${
        chg !== null
          ? fmtEurSigned(chg, 2) +
            (chgPct !== null ? ' (' + fmtPctSigned(chgPct) + ')' : '') +
            ' vs ' +
            fmtMon(prev!.date)
          : fmtMon(s.date)
      }</div>
    </div>
    ${(() => {
      const accts = getAccounts();
      const locked = activeA.reduce((sum, a) => {
        const acc = accts.find((x) => x.id === a.key);
        return sum + (acc?.locked ? (s[a.key] as number) || 0 : 0);
      }, 0);
      if (locked <= 0) return '';
      const liquid = total - locked;
      const lockedYears = accts
        .filter((x) => x.locked && x.lockedUntil)
        .map((x) => x.lockedUntil!)
        .sort();
      const firstUnlock = lockedYears[0];
      const lastUnlock = lockedYears[lockedYears.length - 1];
      const lockedSub = firstUnlock
        ? firstUnlock === lastUnlock
          ? `unlocks ${firstUnlock}`
          : `unlocks ${firstUnlock}-${lastUnlock}`
        : `${fmtPctVal(total > 0 ? (locked / total) * 100 : 0)} of total`;
      return `
      <div class="kpi">
        <div class="kpi-label">Liquid${infoTip('Accounts not marked as locked in Settings → Accounts. Investments can still take time to sell and their value can change, so this is not the same as cash ready to spend.')}</div>
        <div class="kpi-val">${fmtEur2(liquid)}</div>
        <div class="kpi-sub">${fmtPctVal(total > 0 ? (liquid / total) * 100 : 0)} of total</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Locked${infoTip('Accounts marked as locked in Settings → Accounts, such as pensions. Goals start counting them after their configured unlock year.')}</div>
        <div class="kpi-val">${fmtEur2(locked)}</div>
        <div class="kpi-sub">${lockedSub}</div>
      </div>`;
    })()}
    <div class="nw-split" aria-hidden="true">${ACCTS.filter((a) => ((s[a.key] as number) || 0) > 0)
      .sort((x, y) => ((s[y.key] as number) || 0) - ((s[x.key] as number) || 0))
      .map(
        (a) =>
          `<span style="flex-grow:${(s[a.key] as number) || 0};background:${safeColor(a.color)}"></span>`,
      )
      .join('')}</div>
  `;

  const chartA = ACCTS.filter((a) => snaps.some((sn) => ((sn[a.key] as number) || 0) > 0));

  // Chart title + history chart
  document.getElementById('nw-chart-title')!.textContent =
    snaps.length === 1
      ? 'Account breakdown: ' +
        fmtMon(snaps[0].date) +
        ' (add more snapshots to see growth over time)'
      : 'Net worth over time';

  showNote('nw-gap-warn', gapWarning(snaps));
  if (snaps.length === 1) _renderNWBreakdownChart(s, chartA);
  else _renderNWHistChart(snaps, chartA);

  const bkA = ACCTS.filter((a) => s[a.key]).sort(
    (x, y) => ((s[y.key] as number) || 0) - ((s[x.key] as number) || 0),
  );

  const accountById = new Map(getAccounts().map((x) => [x.id, x]));
  const yearAgoMonth = `${Number(s.date.slice(0, 4)) - 1}${s.date.slice(4)}`;
  const yearBefore = snaps.find((snap) => snap.date === yearAgoMonth);
  const positive = bkA.reduce((sum, a) => sum + Math.max(0, (s[a.key] as number) || 0), 0);
  let det = bkA
    .map((a) => {
      const val = (s[a.key] as number) || 0;
      const currency = acctCurrencyMap.get(a.key) || 'EUR';
      const account = accountById.get(a.key);
      const pct = val > 0 ? (val / positive) * 100 : 0;
      const meta = account?.locked
        ? [`Locked${account.lockedUntil ? ` to ${esc(account.lockedUntil)}` : ''}`]
        : [account?.moneyType && shortAccountType(account.moneyType), account?.institution]
            .filter(Boolean)
            .map((v) => esc(v!));
      if (currency !== 'EUR') meta.push(`in ${esc(currency)}`);
      const before = (yearBefore?.[a.key] as number) || 0;
      const change = val - before;
      const changeHtml = before
        ? `<span class="${change >= 0 ? 'pos' : 'neg'}">${change >= 0 ? '+' : '-'}${fmtEur2(Math.abs(change))} in 12 mo</span>`
        : '';
      const detail = [val > 0 ? fmtPctVal(pct) : '', changeHtml].filter(Boolean).join(' · ');
      return `<div class="row nw-acct-row">
        <div class="row-label"><span class="nw-acct-swatch" style="background:${safeColor(a.color)}" aria-hidden="true"></span><span class="nw-acct-text"><span class="nw-acct-name">${esc(a.label)}${val < 0 ? OVERDRAWN_BADGE : ''}</span><span class="nw-acct-meta">${meta.join(' · ')}</span></span></div>
        <div class="row-val${val < 0 ? ' neg' : ''}">${fmtEur2(val)}<span class="nw-acct-meta">${detail}</span></div>
        <span class="nw-acct-share" aria-hidden="true"><span style="width:${pct.toFixed(1)}%;background:${safeColor(a.color)}"></span></span></div>`;
    })
    .join('');
  if (s.notes) det += `<p class="note u-mt-3">${esc(s.notes)}</p>`;
  document.getElementById('nw-detail')!.innerHTML = det;
  const detailTitle = document.getElementById('nw-detail-title');
  if (detailTitle)
    detailTitle.innerHTML = `Accounts · ${fmtMon(s.date)} snapshot${infoTip('Change in each balance since the same month a year earlier. It includes money you added or took out, so it is not your investment return.')}`;

  // Goal progress cards (one per named goal)
  _renderGoalCards();

  // Forecast + retirement planning card (tabbed)
  _renderPlanningCard(snaps, accounts);

  attachInfoTips(document.getElementById('networth')!);
}

/** Names the missing months while there are few enough runs to read. */
function gapWarning(snaps: Snapshot[]): string {
  const missing = missingMonths(snaps.map((s) => s.date));
  if (!missing.length) return '';
  const runs: string[][] = [];
  for (const m of missing) {
    const run = runs[runs.length - 1];
    if (run && shiftMonth(run[run.length - 1]!, 1) === m) run.push(m);
    else runs.push([m]);
  }
  const names =
    runs.length <= 3
      ? ` (${runs.map((r) => monthRunLabel(r[0]!, r[r.length - 1]!)).join(', ')})`
      : '';
  return missingMonthsNote(missing.length, names, 'the line skips {them}');
}

// ── History chart (total + per-account lines) ──

type ChartAccount = { key: string; label: string; color: string };

function _renderNWBreakdownChart(s: Snapshot, chartA: ChartAccount[]): void {
  renderChart(
    'c-nw-hist',
    ({ tokens: t, width }) => ({
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        valueFormatter: (v) => fmtEur2(Number(v)),
      },
      grid: { left: 4, right: 52, top: 36, bottom: 4, containLabel: true },
      xAxis: { type: 'value', axisLabel: { formatter: fmtEurCompact } },
      yAxis: {
        type: 'category',
        inverse: true,
        data: chartA.map((a) => a.label),
        axisTick: { show: false },
        axisLabel: {
          color: t.ink2,
          fontSize: 12,
          // Long account names would otherwise squeeze the bars on narrow screens.
          width: width > 0 ? Math.max(90, Math.round(width * 0.38)) : 180,
          overflow: 'truncate',
        },
      },
      series: [
        {
          name: 'Value',
          label: {
            show: true,
            position: 'right',
            color: t.ink2,
            fontSize: 11,
            formatter: (p: { value: unknown }) => fmtEurCompact(Number(p.value)),
          },
          type: 'bar',
          barMaxWidth: 28,
          data: chartA.map((a) => ({
            value: (s[a.key] as number) || 0,
            itemStyle: { color: safeColor(a.color), borderRadius: [0, 4, 4, 0] },
          })),
        },
      ],
    }),
    { valueFormatter: fmtEur2 },
  );
}

function _renderNWHistChart(snaps: Snapshot[], chartA: ChartAccount[]): void {
  const notes = new Map(
    snaps.map((sn) => [monthToTime(sn.date), String(sn.notes || '').trim()] as [number, string]),
  );
  const totalName = 'Total net worth';
  const byMonth = new Map(snaps.map((sn) => [sn.date.slice(0, 7), sn]));
  const calendar = monthRange(snaps[0]!.date, snaps[snaps.length - 1]!.date);
  const line = (value: (sn: Snapshot) => number) =>
    gappedLine(calendar, (m) => {
      const sn = byMonth.get(m);
      return sn ? value(sn) : null;
    });

  renderChart(
    'c-nw-hist',
    ({ tokens: t, touch }) => ({
      legend: {
        data: [totalName, ...(chartA.length > 1 ? chartA : []).map((a) => a.label)],
        // Total stays visible: it is the reference line for every account.
        selector: false,
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        formatter: axisTooltip({
          value: (v) => fmtEur2(v),
          lead: totalName,
          sort: (a, b) => b - a,
          note: (axisValue) => notes.get(Number(axisValue)),
          footnote: (axisValue) => _quietAccounts(snaps, chartA, Number(axisValue)),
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
          name: totalName,
          type: 'line',
          z: 3,
          showSymbol: false,
          ...line(snapTotal),
          smooth: 0.3,
          lineStyle: { width: 2.5, color: t.brand },
          itemStyle: { color: t.brand },
          emphasis: { focus: 'series' },
        },
        ...(chartA.length > 1 ? chartA : []).map((a) => ({
          name: a.label,
          type: 'line' as const,
          showSymbol: false,
          ...line((sn) => (sn[a.key] as number) || 0),
          smooth: 0.3,
          lineStyle: { width: 1.25, color: safeColor(a.color) },
          itemStyle: { color: safeColor(a.color) },
          emphasis: { focus: 'series' as const },
        })),
      ],
    }),
    {
      zoom: true,
      xAxisType: 'time',
      valueFormatter: fmtEur2,
      drill: {
        resolve: (v) => byMonth.get(nearestMonth(v, calendar) ?? '')?.date ?? null,
        select: drillToSnapshot,
      },
    },
  );
}

/** Accounts the history tooltip leaves out: closed that month, or open but back at 0. */
function _quietAccounts(snaps: Snapshot[], chartA: ChartAccount[], time: number): string | null {
  const i = snaps.findIndex((sn) => monthToTime(sn.date) === time);
  if (i < 0) return null;
  const month = snaps[i].date.slice(0, 7);
  const accounts = new Map(getAccounts().map((a) => [a.id, a]));
  const closed: string[] = [];
  const empty: string[] = [];
  for (const { key, label } of chartA) {
    const account = accounts.get(key);
    if (account && isAccountClosedInMonth(account, month)) {
      if (account.closedPeriods?.some((p) => p.closedFromMonth === month)) closed.push(label);
    } else if (!snaps[i][key] && snaps.slice(0, i).some((sn) => sn[key])) {
      empty.push(label);
    }
  }
  const parts: string[] = [];
  if (closed.length) parts.push(`Closed this month: ${closed.join(', ')}`);
  if (empty.length) {
    parts.push(`${empty.length > 2 ? `${empty.length} accounts` : empty.join(', ')} at 0 €`);
  }
  return parts.join(' · ') || null;
}

// ── Combined planning card (Forecast + Retirement drawdown) ──

function _renderPlanningCard(snaps: Snapshot[], accounts: Account[]): void {
  const el = document.getElementById('nw-planning');
  if (!el) return;

  if (snaps.length === 0) {
    keepChartHosts(el, () => (el.innerHTML = ''));
    return;
  }

  const inflHint =
    nw._inflationRate > 0
      ? 'Inflation-adjusted projection shown as dashed line on charts.'
      : 'Set above 0 to overlay an inflation-adjusted projection on all charts.';
  const inflTip = `${inflHint} Applies to Forecast and Retirement withdrawals.`;

  // Built once, then updated in place so the active chart host survives re-renders.
  if (!el.querySelector('#nw-planning-card')) {
    el.innerHTML = `
    <div class="card" id="nw-planning-card">
      <div class="proj-head">
        <div class="card-title">Projection</div>
        <div class="range-toggle segmented" id="nw-planning-tabs" role="tablist" aria-label="Projections">
          <button class="btn btn-sm btn-ghost" role="tab" aria-controls="nw-fc-panel" data-planning-tab="forecast">Forecast</button>
          <button class="btn btn-sm btn-ghost" role="tab" aria-controls="nw-dd-panel" data-planning-tab="drawdown">Retirement</button>
        </div>
      </div>
      <div id="nw-fc-panel" role="tabpanel"></div>
      <div id="nw-dd-panel" role="tabpanel"></div>
      <div class="proj-inflation">
        <label for="nw-forecast-inflation">Inflation adjustment</label>
        ${suffixed(`<input id="nw-forecast-inflation" data-number="decimal" class="form-input form-input-sm" type="text" inputmode="decimal" aria-label="Annual inflation rate for real-return projection">`, '%/yr')}${infoTip(inflTip)}
      </div>
    </div>`;
    attachInfoTips(el);

    // Shared inflation input: on change, update state and re-render the active tab
    const inflInput = el.querySelector<HTMLInputElement>('#nw-forecast-inflation')!;
    inflInput.addEventListener('change', () => {
      const v = parseNumberInput(inflInput.value, 'decimal');
      nw._inflationRate = isFinite(v) && v >= 0 ? Math.min(v, 20) : 0;
      void setSetting('nw_inflation_rate', String(nw._inflationRate));
      _renderGoalCards();
      _renderPlanningCard(nw._lastSnaps, nw._lastAccounts);
    });

    el.querySelector('#nw-planning-tabs')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-planning-tab]') as HTMLElement | null;
      if (!btn) return;
      const tab = btn.dataset.planningTab as 'forecast' | 'drawdown';
      if (tab === nw._planningTab) return;
      nw._planningTab = tab;
      _renderPlanningCard(nw._lastSnaps, nw._lastAccounts);
    });
  }

  // The forecast only shows growth from saving, which ends at retirement.
  if (dd.retired) nw._planningTab = 'drawdown';
  el.querySelector<HTMLElement>('[data-planning-tab="forecast"]')!.hidden = dd.retired;

  el.querySelectorAll<HTMLElement>('[data-planning-tab]').forEach((btn) => {
    const active = btn.dataset.planningTab === nw._planningTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const inflInput = el.querySelector<HTMLInputElement>('#nw-forecast-inflation')!;
  if (document.activeElement !== inflInput)
    inflInput.value = formatNumberInput(nw._inflationRate, 'decimal');
  const tip = el.querySelector<HTMLElement>('.proj-inflation .info-tip');
  if (tip) {
    tip.dataset.tip = inflTip;
    tip.setAttribute('aria-label', inflTip);
  }

  const fcPanel = el.querySelector<HTMLElement>('#nw-fc-panel')!;
  const ddPanel = el.querySelector<HTMLElement>('#nw-dd-panel')!;
  fcPanel.hidden = nw._planningTab !== 'forecast';
  ddPanel.hidden = nw._planningTab !== 'drawdown';
  // Only the active tab is drawn; clearing the hidden one disposes its chart.
  const inactive = nw._planningTab === 'forecast' ? ddPanel : fcPanel;
  if (inactive.hasChildNodes()) keepChartHosts(inactive, () => (inactive.innerHTML = ''));

  if (nw._planningTab === 'forecast') {
    _renderForecastChart(snaps, accounts);
  } else {
    _renderDecumulationCard(snaps, accounts);
  }
}

/** Rewrite a panel, keeping its chart host and the `<details>` the user opened. */
export function _setPanelHtml(panel: HTMLElement, html: string): void {
  const openDetails = new Set(
    [...panel.querySelectorAll<HTMLDetailsElement>('details[open]')].map(_detailsKey),
  );
  keepChartHosts(panel, () => (panel.innerHTML = html));
  if (openDetails.size === 0) return;
  panel.querySelectorAll<HTMLDetailsElement>('details').forEach((d) => {
    if (openDetails.has(_detailsKey(d))) d.open = true;
  });
}

function _detailsKey(d: HTMLDetailsElement): string {
  return d.id || d.querySelector('summary')?.textContent?.trim() || '';
}
