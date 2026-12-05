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
} from '../utils';
import { getACCTSList } from '../constants';
import {
  getAccounts,
  getContributionBudgetAmount,
  getContributionInterval,
  getGoals,
  getSettings,
  getNumberSetting,
  setSetting,
  setSettings,
} from '../store/config';
import { annualizeContrib, INTERVAL_LABELS } from '../model/contributions';
import { isAccountOpenNow } from '../model/accounts';
import { cagrPerAccount } from '../model/insights';
import {
  formatMonthsEta,
  forecastMultiAccountSeries,
  forecastMonthsToTargetMulti,
} from '../model/forecast';
import type { AccountForecastInput, DecumulationStrategy } from '../model/forecast';
import type { Snapshot, Account, GoalMilestone } from '../types';
import { SCENARIOS_ICON, SCENARIOS_OFF_ICON } from './icons';
import { infoTip, attachInfoTips } from '../ui/infoTip';
import {
  addMonths,
  axisTooltip,
  keepChartHosts,
  drillHint,
  fmtEurCompact,
  monthTimeAxis,
  monthToTime,
  nearestMonth,
  horizonLabel,
  horizonMonths,
  renderChart,
  timeToMonth,
  toRgba,
} from './charts';
import { drillToSnapshot } from './drill';
import { renderPropertyOverview } from './properties';
import { _ensureRetirementDate, _renderDecumulationCard } from './networth/decumulation';

export type Pt = [number, number];
let _fcMonths = 60; // visible forecast horizon (follows the chart zoom)
export let _inflationRate = 0; // annual inflation % for real-return forecast overlay
let _lastSnaps: Snapshot[] = [];
let _lastAccounts: Account[] = [];
let _activeGoalIdx = 0; // which goal tab is selected in the consolidated goals card
type ForecastScenario = {
  id: 'optimistic' | 'pessimistic';
  label: string;
  returnDeltaPct: number;
  contribDeltaAmt: number; // €/month at portfolio level
  color: string;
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

function _saveScenarioToStorage(scenario: ForecastScenario): void {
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
      color: 'rgba(45,170,90,0.95)',
    },
    {
      id: 'pessimistic',
      label: 'Pessimistic',
      returnDeltaPct: pes.returnDeltaPct,
      contribDeltaAmt: pes.contribDeltaAmt,
      color: 'rgba(220,95,95,0.95)',
    },
  ];
}
let _scenarios: ForecastScenario[] = _defaultForecastScenarios();

// ── Decumulation card state ──────────────────────────────
export const dd = {
  retirementDate: '', // e.g. "2060-01"; empty = not set
  strategy: 'fixed' as DecumulationStrategy,
  returnPct: 0, // annual return % during retirement; 0 = derive from accounts on each render
  returnPctManual: false, // true once user has edited the return-rate input
};
// Typed withdrawal per strategy (€/month for fixed/four-pct, annual % for pct). Strategies
// without a typed value use the suggestion derived from the balance at retirement.
export let _ddManualWithdrawal: Partial<Record<DecumulationStrategy, number>> = {};
export const DD_WITHDRAWAL_KEYS: Record<DecumulationStrategy, string> = {
  fixed: 'dd_withdrawal_fixed',
  'four-pct': 'dd_withdrawal_four_pct',
  pct: 'dd_withdrawal_pct',
};
// Stage fast planning edits synchronously so a reload cannot outrun IndexedDB.
const DD_PENDING_SETTING_PREFIX = 'wealth-tracker-pending-drawdown-';
const DD_UNSET_SETTING = '__unset__';
let _stateLoaded = false; // tracks whether persisted settings have been loaded into module state
let _planningTab: 'forecast' | 'drawdown' = 'forecast'; // active tab in the combined planning card
let _showScenarioComparison = false; // forecast comparison panel + scenario lines visibility

/** Load persisted drawdown + inflation settings from the Settings store (runs once). */
function _loadPersistedState(): void {
  if (_stateLoaded) return;
  _stateLoaded = true;
  const s = getSettings();
  const pendingSettings = [
    'dd_retirement_date',
    'dd_strategy',
    ...Object.values(DD_WITHDRAWAL_KEYS),
    'dd_return_pct',
  ];
  for (const key of pendingSettings) {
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
  if (isFinite(infl) && infl >= 0) _inflationRate = Math.min(infl, 20);
  const ddDate = (s['dd_retirement_date'] || '').trim();
  if (/^\d{4}-\d{2}$/.test(ddDate)) dd.retirementDate = ddDate;
  const ddStrat = (s['dd_strategy'] || '').trim() as DecumulationStrategy;
  if (ddStrat === 'fixed' || ddStrat === 'four-pct' || ddStrat === 'pct') dd.strategy = ddStrat;
  _ddManualWithdrawal = {};
  for (const [strategy, key] of Object.entries(DD_WITHDRAWAL_KEYS)) {
    const v = Number(s[key]);
    if (isFinite(v) && v > 0 && (strategy !== 'pct' || v <= 100))
      _ddManualWithdrawal[strategy as DecumulationStrategy] = v;
  }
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

function _isPrimaryInvestmentAccount(a: Account): boolean {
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
    const annualContrib = isAccountOpenNow(a) ? personalContribAnnual + extraContribAnnual : 0;
    const contribInterval = isPrimaryInvestment ? globalContribInterval : accountContribInterval;
    return { current, annualContrib, annualReturnPct, contribInterval };
  });
}

function _accountGroupLabel(a: Account): string {
  return (a.group || '').trim() || 'Unspecified';
}

function _buildForecastGroupSummary(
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

function _clampScenarioReturnDelta(v: number): number {
  if (!isFinite(v)) return 0;
  return Math.max(-30, Math.min(30, v));
}

function _clampScenarioContributionDelta(v: number): number {
  if (!isFinite(v)) return 0;
  return Math.max(-5000, Math.min(5000, v));
}

function _applyScenarioToAccountInputs(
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

/** Renders milestones section for a goal progress card using infoTip for note icons. */
function _renderMilestonesSection(
  milestones: GoalMilestone[],
  liquidTotal: number,
  target: number,
  accountInputs: AccountForecastInput[],
): string {
  const valid = [...milestones]
    .filter((ms) => {
      const amt = parseFloat((ms.targetAmount || '').replace(/\./g, '').replace(',', '.'));
      return isFinite(amt) && amt > 0 && amt < target;
    })
    .sort((a, b) => {
      const na = parseFloat(a.targetAmount.replace(/\./g, '').replace(',', '.'));
      const nb = parseFloat(b.targetAmount.replace(/\./g, '').replace(',', '.'));
      return na - nb;
    });
  if (valid.length === 0) return '';

  const rows = valid
    .map((ms) => {
      const msAmt = parseFloat((ms.targetAmount || '').replace(/\./g, '').replace(',', '.'));
      const reached = liquidTotal >= msAmt;
      const validDate = ms.targetDate && /^\d{4}-\d{2}$/.test(ms.targetDate) ? ms.targetDate : null;
      let etaOrStatus: string;
      if (reached) {
        etaOrStatus = `<span class="pos">Reached</span>`;
      } else {
        const etaMonths = forecastMonthsToTargetMulti(accountInputs, msAmt);
        if (etaMonths !== null) {
          const d = new Date();
          d.setMonth(d.getMonth() + etaMonths, 1);
          const etaStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          if (validDate) {
            etaOrStatus =
              etaStr <= validDate
                ? `<span class="pos">On track</span> (ETA ${fmtMon(etaStr)})`
                : `<span class="neg">Behind</span> (ETA ${fmtMon(etaStr)})`;
          } else {
            etaOrStatus = `ETA ${fmtMon(etaStr)}`;
          }
        } else {
          etaOrStatus = `<span class="note">No ETA</span>`;
        }
      }
      return `<div class="row ms-row">
        <div class="row-label ms-label">${fmtEur(msAmt)}${validDate ? ` · ${fmtMon(validDate)}` : ''}${ms.label ? infoTip(ms.label) : ''}</div>
        <div class="row-val ms-val"><span class="ms-status">${etaOrStatus}</span></div>
      </div>`;
    })
    .join('');

  const reachedCount = valid.filter(
    (ms) => liquidTotal >= parseFloat(ms.targetAmount.replace(/\./g, '').replace(',', '.')),
  ).length;
  return `<details class="inline-details goal-milestones">
    <summary>Milestones<span class="inline-details-sub">${reachedCount} of ${valid.length} reached</span></summary>
    ${rows}
  </details>`;
}

/** Re-renders only the goal progress cards using latest cached state. */
function _renderGoalCards(): void {
  const snaps = _lastSnaps;
  const accounts = _lastAccounts;
  if (snaps.length === 0) return;
  const s = snaps[snaps.length - 1];

  // Exclude accounts that are locked and whose unlock year is still in the future.
  // Locked pension/AVD funds cannot be used to meet a near-term liquid goal.
  const currentYear = new Date().getFullYear();
  const liquidAccounts = accounts.filter(
    (a) => !a.locked || (a.lockedUntil ? parseInt(a.lockedUntil, 10) <= currentYear : false),
  );
  const liquidTotal = liquidAccounts.reduce((sum, a) => sum + ((s[a.id || ''] as number) || 0), 0);
  const allTotal = snapTotal(s);
  const lockedTotal = allTotal - liquidTotal;
  const accountInputs = _buildAccountForecastInputs(s, liquidAccounts);

  const goalEl = document.getElementById('nw-goal');
  if (!goalEl) return;
  const goals = getGoals();
  if (goals.length === 0) {
    goalEl.innerHTML = '';
    return;
  }

  // Build per-goal panel HTML; skip reached or invalid goals.
  const panels: Array<{ title: string; html: string }> = [];

  for (const goal of goals) {
    const rawNW = (goal.targetNetWorth || '').replace(/\./g, '').replace(',', '.');
    const target = parseFloat(rawNW);
    if (isNaN(target) || target <= 0) continue;
    if (liquidTotal >= target) continue;

    const pctComplete = Math.min(100, Math.round((liquidTotal / target) * 100));
    const remaining = Math.max(0, target - liquidTotal);
    const etaMonths = forecastMonthsToTargetMulti(accountInputs, target);
    const targetDate = (goal.targetDate || '').trim();
    const validTargetDate = /^\d{4}-\d{2}$/.test(targetDate) ? targetDate : null;

    let etaText = '';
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
          : `<span class="neg">Behind schedule</span> (ETA ${etaFormatted}, ${etaDateFmt}; target was ${fmtMon(validTargetDate)})`;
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
    const lockedNote =
      lockedTotal > 0
        ? `<p class="note" style="margin-top:4px">Counted now leaves out ${fmtEur(lockedTotal)} in locked accounts (such as pensions) until their unlock year.</p>`
        : '';
    const panelHtml = `
      <div class="goal-stats">
        <div class="goal-stat"><span class="goal-stat-label">Counted now</span><span class="goal-stat-val">${fmtEur(liquidTotal)}</span></div>
        <div class="goal-stat"><span class="goal-stat-label">Target</span><span class="goal-stat-val">${fmtEur(target)}</span></div>
        <div class="goal-stat"><span class="goal-stat-label">Remaining</span><span class="goal-stat-val">${fmtEur(remaining)}</span></div>
      </div>
      <div class="goal-progress">
        <div class="goal-progress-bar" style="position:relative;height:8px;background:var(--surface-3);border-radius:var(--radius-xs);overflow:hidden">
          <div style="width:${pctComplete}%;height:100%;background:${pctComplete >= 100 ? 'var(--pos)' : isOnTrack === false ? 'var(--warn)' : 'var(--brand)'};border-radius:var(--radius-xs);transition:width .3s"></div>
          ${(goal.milestones ?? [])
            .map((ms) => {
              const msAmt = parseFloat(
                (ms.targetAmount || '').replace(/\./g, '').replace(',', '.'),
              );
              if (!isFinite(msAmt) || msAmt <= 0 || msAmt >= target) return '';
              const msPos = Math.min(100, Math.round((msAmt / target) * 100));
              return `<div style="position:absolute;top:0;left:${msPos}%;width:2px;height:100%;background:var(--ink-3);transform:translateX(-50%)" title="${esc(ms.label || fmtEur(msAmt))}"></div>`;
            })
            .join('')}
        </div>
        <div class="goal-progress-label">${fmtPctVal(Math.min(100, (liquidTotal / target) * 100))} complete</div>
      </div>
      <p class="goal-eta"><span class="goal-stat-label">Estimated date${infoTip('Estimated dates assume your current return and contribution settings.')}</span> ${etaText}${_inflationRate > 0 ? ' <span class="note">ETA is in nominal terms; inflation is not factored in.</span>' : ''}</p>
      ${lockedNote}
      ${_renderMilestonesSection(goal.milestones ?? [], liquidTotal, target, accountInputs)}`;
    panels.push({ title, html: panelHtml });
  }

  if (panels.length === 0) {
    goalEl.innerHTML = '';
    return;
  }

  // Clamp active index in case goals were added/removed.
  _activeGoalIdx = Math.min(_activeGoalIdx, panels.length - 1);

  if (panels.length === 1) {
    // Single goal: plain card, no tab strip.
    goalEl.innerHTML = `
      <div class="card" style="margin-bottom:.75rem">
        <div class="card-title">${panels[0].title}</div>
        ${panels[0].html}
      </div>`;
  } else {
    // Multiple goals: single card with a tab strip at the top.
    const tabs = panels
      .map(
        (p, i) =>
          `<button class="btn btn-sm btn-ghost${i === _activeGoalIdx ? ' active' : ''}" data-goal-tab="${i}">${p.title}</button>`,
      )
      .join('');
    goalEl.innerHTML = `
      <div class="card" style="margin-bottom:.75rem" id="nw-goal-card">
        <div class="card-title">Goals</div>
        <div class="range-toggle segmented" id="nw-goal-tabs" style="margin-bottom:.75rem;flex-wrap:wrap">${tabs}</div>
        <div id="nw-goal-panel">${panels[_activeGoalIdx].html}</div>
      </div>`;

    document.getElementById('nw-goal-tabs')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-goal-tab]') as HTMLElement | null;
      if (!btn) return;
      _activeGoalIdx = parseInt(btn.dataset.goalTab!);
      _renderGoalCards();
    });
  }
  attachInfoTips(goalEl);
}

/**
 * Renders the Net Worth tab: lead KPI (with MoM delta), per-account KPI tiles,
 * YoY/CAGR tiles, the history chart, growth-breakdown chart, and goal progress.
 */
/** Resets module-level tab state. Exposed only for unit test teardown. */
export function _resetPlanningTabForTest(): void {
  _planningTab = 'forecast';
  _scenarios = [
    {
      id: 'optimistic',
      label: 'Optimistic',
      returnDeltaPct: 2,
      contribDeltaAmt: 200,
      color: 'rgba(45,170,90,0.95)',
    },
    {
      id: 'pessimistic',
      label: 'Pessimistic',
      returnDeltaPct: -2,
      contribDeltaAmt: -200,
      color: 'rgba(220,95,95,0.95)',
    },
  ];
  _showScenarioComparison = false;
  // Re-read persisted settings on the next render, as after a page reload.
  _stateLoaded = false;
  _inflationRate = 0;
  dd.retirementDate = '';
  dd.strategy = 'fixed';
  _ddManualWithdrawal = {};
  for (const key of [
    'dd_retirement_date',
    'dd_strategy',
    ...Object.values(DD_WITHDRAWAL_KEYS),
    'dd_return_pct',
  ]) {
    sessionStorage.removeItem(DD_PENDING_SETTING_PREFIX + key);
  }
  dd.returnPct = 0;
  dd.returnPctManual = false;
}

export function renderNW(snaps: Snapshot[]): void {
  renderPropertyOverview();
  _loadPersistedState();
  const ACCTS = getACCTSList();
  const has = snaps.length > 0;
  document.getElementById('nw-empty')!.style.display = has ? 'none' : 'block';
  document.getElementById('nw-content')!.style.display = has ? 'block' : 'none';
  if (!has) return;

  const s = snaps[snaps.length - 1];
  const total = snapTotal(s);
  _lastSnaps = snaps;
  const prev = snaps.length > 1 ? snaps[snaps.length - 2] : null;
  const prevT = prev ? snapTotal(prev) : null;
  const chg = prevT !== null ? total - prevT : null;
  const chgPct = chg !== null && prevT && prevT > 0 ? (chg / prevT) * 100 : null;
  const activeA = ACCTS.filter((a) => ((s[a.key] as number) || 0) > 0);
  const accounts = getAccounts();
  _lastAccounts = accounts;

  // Per-account CAGR map (keyed by accountId)
  const acctCagrMap = new Map(cagrPerAccount(snaps, accounts).map((r) => [r.accountId, r]));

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
  `;

  const chartA = ACCTS.filter((a) => snaps.some((sn) => ((sn[a.key] as number) || 0) > 0));

  // Chart title + history chart
  document.getElementById('nw-chart-title')!.textContent =
    snaps.length === 1
      ? 'Account breakdown: ' +
        fmtMon(snaps[0].date) +
        ' (add more snapshots to see growth over time)'
      : 'Net worth over time';

  if (snaps.length === 1) _renderNWBreakdownChart(s, chartA);
  else _renderNWHistChart(snaps, chartA);

  const bkA = ACCTS.filter((a) => ((s[a.key] as number) || 0) > 0);

  let det = bkA
    .map((a) => {
      const val = (s[a.key] as number) || 0;
      const acctCagr = acctCagrMap.get(a.key);
      const currency = acctCurrencyMap.get(a.key) || 'EUR';
      const meta = [`${fmtPctVal(total > 0 ? (val / total) * 100 : 0)} of total`];
      if (currency !== 'EUR') meta.push(`in ${esc(currency)}`);
      const cagr =
        acctCagr && acctCagr.cagrValue !== null
          ? ` · balance ${acctCagr.cagrValue >= 0 ? 'up' : 'down'} ${fmtPctVal(Math.abs(acctCagr.cagrValue * 100))} a year, deposits included`
          : '';
      return `<div class="row nw-acct-row">
        <div class="row-label"><span class="nw-acct-swatch" style="background:${safeColor(a.color)}" aria-hidden="true"></span><span class="nw-acct-text"><span class="nw-acct-name">${esc(a.label)}</span><span class="nw-acct-meta">${meta.join(' · ')}${cagr}</span></span></div>
        <div class="row-val">${fmtEur2(val)}</div></div>`;
    })
    .join('');
  // Previous-snapshot change sits under the total so the card does not need a separate row.
  const totalChange = prev
    ? `<span class="nw-acct-meta">vs ${fmtMon(prev.date)} <span class="${total - prevT! >= 0 ? 'pos' : 'neg'}">${fmtEurSigned(total - prevT!, 2)}</span></span>`
    : '';
  det += `<div class="row nw-acct-row" style="border-top:1px solid var(--line-2);margin-top:4px">
    <div class="row-label"><span class="nw-acct-text"><span class="nw-acct-name" style="font-weight:500">Total</span>${totalChange}</span></div>
    <div class="row-val" style="font-weight:500">${fmtEur2(total)}</div></div>`;
  if (s.notes) det += `<p class="note mt-2">${esc(s.notes)}</p>`;
  document.getElementById('nw-detail')!.innerHTML = det;
  const detailTitle = document.getElementById('nw-detail-title');
  if (detailTitle)
    detailTitle.innerHTML = `Accounts · ${fmtMon(s.date)} snapshot${infoTip('Yearly growth of each balance, shown after 12 months. It includes money you added or took out, so it is not your investment return.')}`;

  // Goal progress cards (one per named goal)
  _renderGoalCards();

  // Forecast + retirement planning card (tabbed)
  _renderPlanningCard(snaps, accounts);

  attachInfoTips(document.getElementById('networth')!);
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
  const times = snaps.map((sn) => monthToTime(sn.date));
  const notes = new Map(
    snaps.map((sn, i) => [times[i], String(sn.notes || '').trim()] as [number, string]),
  );
  const totalName = 'Total net worth';
  const months = snaps.map((sn) => sn.date);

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
        order: 'seriesAsc',
        formatter: axisTooltip({
          value: (v) => fmtEur2(v),
          note: (axisValue) => {
            const note = notes.get(Number(axisValue));
            return note ? `Note: ${note}` : null;
          },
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
          data: snaps.map((sn, i) => [times[i], snapTotal(sn)]),
          showSymbol: false,
          smooth: 0.3,
          lineStyle: { width: 2.5, color: t.brand },
          itemStyle: { color: t.brand },
          emphasis: { focus: 'series' },
          markPoint: {
            symbol: 'circle',
            symbolSize: 7,
            itemStyle: { color: t.brand, borderColor: t.surface, borderWidth: 1.5 },
            label: { show: false },
            data: snaps
              .map((sn, i) => ({ sn, t: times[i] }))
              .filter(({ t: time }) => notes.get(time))
              .map(({ sn, t: time }) => ({ name: 'Note', coord: [time, snapTotal(sn)] })),
          },
        },
        ...(chartA.length > 1 ? chartA : []).map((a) => ({
          name: a.label,
          type: 'line' as const,
          data: snaps.map((sn, i) => [times[i], (sn[a.key] as number) || 0]),
          showSymbol: false,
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
      drill: { resolve: (v) => nearestMonth(v, months), select: drillToSnapshot },
    },
  );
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
    _inflationRate > 0
      ? 'Inflation-adjusted projection shown as dashed line on charts.'
      : 'Set above 0 to overlay an inflation-adjusted projection on all charts.';
  const inflTip = `${inflHint} Applies to Forecast and Retirement withdrawals.`;

  // Built once, then updated in place so the active chart host survives re-renders.
  if (!el.querySelector('#nw-planning-card')) {
    el.innerHTML = `
    <div class="card" id="nw-planning-card">
      <div class="card-title">Projections</div>
      <div class="proj-head">
        <div class="range-toggle segmented" id="nw-planning-tabs" role="tablist" aria-label="Projections">
          <button class="btn btn-sm btn-ghost" role="tab" aria-controls="nw-fc-panel" data-planning-tab="forecast">Forecast</button>
          <button class="btn btn-sm btn-ghost" role="tab" aria-controls="nw-dd-panel" data-planning-tab="drawdown">Retirement withdrawals</button>
        </div>
        <div class="proj-inflation">
          <label for="nw-forecast-inflation">Inflation</label>
          <input id="nw-forecast-inflation" class="planning-input" type="number" inputmode="decimal" min="0" max="20" step="0.1"
                 aria-label="Annual inflation rate for real-return projection">
          <span class="proj-unit">%/yr</span>${infoTip(inflTip)}
        </div>
      </div>
      <div id="nw-fc-panel" role="tabpanel"></div>
      <div id="nw-dd-panel" role="tabpanel"></div>
    </div>`;
    attachInfoTips(el);

    // Shared inflation input: on change, update state and re-render the active tab
    const inflInput = el.querySelector<HTMLInputElement>('#nw-forecast-inflation')!;
    inflInput.addEventListener('change', () => {
      const v = parseFloat(inflInput.value);
      _inflationRate = isFinite(v) && v >= 0 ? Math.min(v, 20) : 0;
      void setSetting('nw_inflation_rate', String(_inflationRate));
      _renderGoalCards();
      _renderPlanningCard(_lastSnaps, _lastAccounts);
    });

    el.querySelector('#nw-planning-tabs')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-planning-tab]') as HTMLElement | null;
      if (!btn) return;
      const tab = btn.dataset.planningTab as 'forecast' | 'drawdown';
      if (tab === _planningTab) return;
      _planningTab = tab;
      _renderPlanningCard(_lastSnaps, _lastAccounts);
    });
  }

  el.querySelectorAll<HTMLElement>('[data-planning-tab]').forEach((btn) => {
    const active = btn.dataset.planningTab === _planningTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const inflInput = el.querySelector<HTMLInputElement>('#nw-forecast-inflation')!;
  if (document.activeElement !== inflInput) inflInput.value = String(_inflationRate);
  const tip = el.querySelector<HTMLElement>('.proj-inflation .info-tip');
  if (tip) {
    tip.dataset.tip = inflTip;
    tip.setAttribute('aria-label', inflTip);
  }

  const fcPanel = el.querySelector<HTMLElement>('#nw-fc-panel')!;
  const ddPanel = el.querySelector<HTMLElement>('#nw-dd-panel')!;
  fcPanel.hidden = _planningTab !== 'forecast';
  ddPanel.hidden = _planningTab !== 'drawdown';
  // Only the active tab is drawn; clearing the hidden one disposes its chart.
  const inactive = _planningTab === 'forecast' ? ddPanel : fcPanel;
  if (inactive.hasChildNodes()) keepChartHosts(inactive, () => (inactive.innerHTML = ''));

  if (_planningTab === 'forecast') {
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

// ── Forecast chart ──

const FORECAST_MAX_MONTHS = 600;

function _forecastGroupSummaryHtml(groupSummaryRows: string): string {
  const onlyUnspecified =
    groupSummaryRows.split('</tr>').filter((r) => r.trim()).length === 1 &&
    groupSummaryRows.includes('>Unspecified<');
  return groupSummaryRows && !onlyUnspecified
    ? `<div class="proj-sub">Grouped forecast summary (current → ${esc(horizonLabel(_fcMonths))})</div>
       <table class="proj-table"><thead><tr><th scope="col">Group</th><th scope="col" class="num">Now</th><th scope="col" class="num">Projected</th></tr></thead><tbody>${groupSummaryRows}</tbody></table>`
    : '';
}

function _renderForecastChart(snaps: Snapshot[], accounts: Account[]): void {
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
      '<p class="note" style="color:var(--ink-3)">Configure return rates or contributions in Settings \u2192 Accounts to see a forecast.</p>',
    );
    return;
  }

  const latestDate = latestSnap.date;
  const forecastMonths = _fcMonths;
  const baselineSeries = forecastMultiAccountSeries(accountInputs, FORECAST_MAX_MONTHS, latestDate);
  const scenarioSeries = _showScenarioComparison
    ? _scenarios.map((scenario) => ({
        scenario,
        series: forecastMultiAccountSeries(
          _applyScenarioToAccountInputs(accountInputs, accounts, scenario),
          FORECAST_MAX_MONTHS,
          latestDate,
        ),
      }))
    : [];

  // Inflation-adjusted (real) series
  const realSeries = _deflateByInflation(baselineSeries, _inflationRate);
  const showReal = _inflationRate > 0;

  // Last 12 months of actual data, then forecast series that start at the latest actual point.
  const historySlice = snaps.slice(-12);
  const histPoints = historySlice.map((sn) => [monthToTime(sn.date), snapTotal(sn)] as Pt);
  const anchor = histPoints[histPoints.length - 1];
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

  const DEADLINE_COLORS = ['#e8961e', '#c050c8', '#1ebeb4', '#dc3c3c'];
  const goalDeadlines: Array<{
    title: string;
    time: number;
    color: string;
    targetNW: number | null;
  }> = [];
  getGoals().forEach((g, gi) => {
    const dl = (g.targetDate || '').trim();
    if (!/^\d{4}-\d{2}$/.test(dl)) return;
    const rawNW = (g.targetNetWorth || '').replace(/\./g, '').replace(',', '.');
    const targetNW = parseFloat(rawNW);
    // Skip goals already reached
    if (!isNaN(targetNW) && targetNW > 0 && snapTotal(latestSnap) >= targetNW) return;
    const time = monthToTime(dl);
    if (time < histStart || time > horizonEnd) return;
    goalDeadlines.push({
      title: g.label || `Goal ${gi + 1}`,
      time,
      color: DEADLINE_COLORS[gi % DEADLINE_COLORS.length],
      targetNW: isNaN(targetNW) || targetNW <= 0 ? null : targetNW,
    });
  });

  // Build per-account configuration summary
  const acctSummaryLines = accounts
    .map((a, idx) => {
      const inp = accountInputs[idx];
      const retStr = `${a.annualReturnPct ?? 0}%/yr`;
      let contribStr: string;
      if (!isAccountOpenNow(a)) {
        contribStr = 'closed, contributions paused';
      } else if (_isPrimaryInvestmentAccount(a)) {
        contribStr =
          inp.annualContrib > 0
            ? `${fmtEur(globalContribAmount)} ${esc(globalContribIntervalLabel)} (from Holdings)`
            : 'no contributions configured';
      } else {
        const amt = a.contribAmount ?? 0;
        const extra = a.extraContrib ?? 0;
        const interval = a.contribInterval || 'monthly';
        const personalStr =
          amt > 0
            ? `${fmtEur(amt)} ${esc((INTERVAL_LABELS[interval] || interval).toLowerCase())}`
            : 'no contributions';
        contribStr = extra > 0 ? `${personalStr} + ${fmtEur(extra)} extra` : personalStr;
      }
      return `<tr><th scope="row">${esc(a.label || 'Account')}</th><td class="num">${esc(retStr)}</td><td>${contribStr}</td></tr>`;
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
    `${scenario.returnDeltaPct >= 0 ? '+' : ''}${scenario.returnDeltaPct.toFixed(1)} pp/yr, ${fmtEurSigned(scenario.contribDeltaAmt, 0)}/mo`;

  const answerHtml = (months: number): string => {
    const idx = Math.max(0, Math.min(months, baselinePoints.length - 1));
    const [time, value] = baselinePoints[idx];
    const delta = value - anchor[1];
    const real = realPoints?.[idx]?.[1];
    return `<div class="proj-answer-label">Net worth in ${esc(fmtMon(timeToMonth(time)))}</div>
      <div class="proj-answer-row"><span class="proj-answer-value">${fmtEur(value)}</span>
        <span class="proj-answer-delta ${delta >= 0 ? 'pos' : 'neg'}">${fmtEurSigned(delta, 0)} vs today</span></div>
      ${real != null ? `<div class="proj-answer-sub">${fmtEur(real)} in today's euros</div>` : ''}`;
  };

  _setPanelHtml(
    forecastEl,
    `
      <div class="proj-answer-head">
        <div class="proj-answer" id="nw-fc-answer" aria-live="polite">${answerHtml(forecastMonths)}</div>
        <button
          id="nw-scenario-toggle"
          class="btn btn-sm btn-ghost scenario-toggle-btn${_showScenarioComparison ? ' active' : ''}"
          type="button"
          aria-pressed="${_showScenarioComparison}"
          aria-expanded="${_showScenarioComparison}"
        >
          ${_showScenarioComparison ? SCENARIOS_OFF_ICON : SCENARIOS_ICON}<span>Compare scenarios</span>
        </button>
      </div>
      <div class="forecast-scenario-card"${_showScenarioComparison ? '' : ' hidden'}>
        <div class="forecast-scenario-grid">
          <span class="forecast-scenario-head">What-if${infoTip("Editable what-if assumptions, not probabilities or guaranteed best/worst cases. The return change is added to every account's yearly return (percentage points). The monthly contribution change is applied to your main investment account.")}</span>
          <span class="forecast-scenario-head">Return ± pp/yr</span>
          <span class="forecast-scenario-head">Monthly ± €</span>
          ${_scenarios
            .map(
              (scenario) => `
                <span class="forecast-scenario-label"><i class="proj-swatch" style="background:${safeColor(scenario.color)}"></i>${esc(scenario.label)}</span>
                <input id="nw-scn-${scenario.id}-ret" class="form-input form-input-sm" type="number" inputmode="decimal" min="-30" max="30" step="0.1" value="${scenario.returnDeltaPct}" aria-label="${esc(scenario.label)} return change, percentage points per year">
                <input id="nw-scn-${scenario.id}-contrib" class="form-input form-input-sm" type="number" inputmode="decimal" min="-5000" max="5000" step="10" value="${scenario.contribDeltaAmt}" aria-label="${esc(scenario.label)} monthly contribution change, euros">`,
            )
            .join('')}
        </div>
      </div>
      <div class="chart-wrap chart-h-lg chart-zoomable"><div id="c-nw-forecast" class="chart-host" role="img" aria-label="Net worth forecast chart"></div></div>
      <p class="note planning-caveat">Illustration only: fixed yearly returns, before taxes, fees and FX.</p>
      <details class="inline-details">
        <summary>How this forecast works</summary>
        <div class="proj-details">
          <div class="proj-sub">Per account (Settings \u2192 Accounts)</div>
          <table class="proj-table"><thead><tr><th scope="col">Account</th><th scope="col" class="num">Return</th><th scope="col">Contributions</th></tr></thead><tbody>${acctSummaryLines}</tbody></table>
          <div id="nw-fc-group-summary">${_forecastGroupSummaryHtml(groupSummaryLines)}</div>
        </div>
      <ul class="proj-limits">
          <li>Each account grows at one fixed yearly return. Real markets can end far below this line, so try a lower return too.</li>
          <li>Contributions are added as often as you set them, counted by month.</li>
          <li>Trading costs and taxes are not included.</li>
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
      .map((d) => (d.targetNW !== null ? `${d.title}: target ${fmtEur(d.targetNW)}` : d.title));
    if (showRetirement && timeToMonth(retirementTime) === month) notes.push('Retirement starts');
    return notes.length ? notes.join(' · ') : null;
  };

  renderChart(
    'c-nw-forecast',
    (ctx) => {
      const t = ctx.tokens;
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
            name: 'Actual',
            type: 'line',
            z: 4,
            data: histPoints,
            showSymbol: false,
            smooth: 0.3,
            lineStyle: { width: 2.5, color: t.brand },
            itemStyle: { color: t.brand },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'solid', color: t.line2, width: 1 },
              label: {
                // With a single snapshot "Today" sits on the y-axis; the Forecast label marks it.
                show: histPoints.length > 1,
                formatter: 'Today',
                color: t.ink3,
                fontSize: 10,
                position: 'insideEndTop',
              },
              data: [{ xAxis: today }],
            },
          },
          {
            name: 'Baseline (nominal)',
            type: 'line',
            z: 3,
            data: baselinePoints,
            showSymbol: false,
            smooth: 0.3,
            lineStyle: { width: 2, type: [5, 3], color: t.brand },
            itemStyle: { color: t.brand },
            areaStyle:
              optimistic && pessimistic
                ? undefined
                : { origin: 'start', color: toRgba(t.brand, 0.07) },
            markArea: {
              silent: true,
              itemStyle: { color: toRgba(t.brand, 0.03) },
              label: { show: true, position: 'insideTopLeft', color: t.ink4, fontSize: 10 },
              data: [[{ name: 'Forecast', xAxis: today }, { xAxis: horizonEnd }]],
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
                              name: 'Retirement',
                              xAxis: retirementTime,
                              lineStyle: { color: t.ink3, type: [2, 3], width: 1 },
                              label: markerLabel('Retirement', t.ink3),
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
                      name: `${d.title}: ${fmtEur(d.targetNW!)} by ${fmtMon(timeToMonth(d.time))}`,
                      coord: [d.time, d.targetNW!],
                      itemStyle: { color: d.color, borderColor: t.surface, borderWidth: 1.5 },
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
                  areaStyle: { color: toRgba(t.brand, 0.1) },
                },
              ]
            : []),
          ...scenarioPoints.map(({ scenario, points }) => ({
            name: scenario.label,
            type: 'line' as const,
            data: points,
            showSymbol: false,
            smooth: 0.3,
            lineStyle: { width: 1.25, color: scenario.color },
            itemStyle: { color: scenario.color },
          })),
          ...(realPoints
            ? [
                {
                  name: `Real (${_inflationRate}% inflation)`,
                  type: 'line' as const,
                  data: realPoints,
                  showSymbol: false,
                  smooth: 0.3,
                  lineStyle: { width: 1.5, type: [3, 3], color: t.ink4 },
                  itemStyle: { color: t.ink4 },
                },
              ]
            : []),
        ],
      };
    },
    {
      zoom: true,
      xAxisType: 'time',
      window: { startValue: histStart, endValue: addMonths(today, _fcMonths) },
      valueFormatter: fmtEur2,
      // The headline and grouped summary follow the zoom window's end (whole years past today).
      onZoom: ({ endValue }) => {
        const months = horizonMonths(today, endValue, FORECAST_MAX_MONTHS);
        if (months === _fcMonths) return;
        _fcMonths = months;
        const answerEl = document.getElementById('nw-fc-answer');
        if (answerEl) answerEl.innerHTML = answerHtml(_fcMonths);
        const summaryEl = document.getElementById('nw-fc-group-summary');
        if (summaryEl)
          summaryEl.innerHTML = _forecastGroupSummaryHtml(
            _buildForecastGroupSummary(latestSnap, latestDate, _fcMonths, accounts, accountInputs),
          );
      },
    },
  );

  const scenarioToggle = document.getElementById('nw-scenario-toggle') as HTMLButtonElement | null;
  scenarioToggle?.addEventListener('click', () => {
    _showScenarioComparison = !_showScenarioComparison;
    _renderForecastChart(_lastSnaps, _lastAccounts);
  });
  if (_showScenarioComparison) {
    _scenarios.forEach((scenario) => {
      const retInput = document.getElementById(
        `nw-scn-${scenario.id}-ret`,
      ) as HTMLInputElement | null;
      const contribInput = document.getElementById(
        `nw-scn-${scenario.id}-contrib`,
      ) as HTMLInputElement | null;
      retInput?.addEventListener('change', () => {
        const parsed = parseFloat(retInput.value);
        scenario.returnDeltaPct = _clampScenarioReturnDelta(parsed);
        _saveScenarioToStorage(scenario);
        _renderForecastChart(_lastSnaps, _lastAccounts);
      });
      contribInput?.addEventListener('change', () => {
        const parsed = parseFloat(contribInput.value);
        scenario.contribDeltaAmt = _clampScenarioContributionDelta(parsed);
        _saveScenarioToStorage(scenario);
        _renderForecastChart(_lastSnaps, _lastAccounts);
      });
    });
  }

  // The panel re-renders on its own (scenario toggle/edits), so bind its infoTips every time.
  attachInfoTips(forecastEl);
}
