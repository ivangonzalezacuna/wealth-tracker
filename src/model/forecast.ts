import { t } from '../i18n';
import { INTERVAL_PER_YEAR } from './contributions';
import type { ContribInterval } from '../types';

export type DecumulationStrategy = 'fixed' | 'pct' | 'four-pct';

export const DD_STRATEGY_LABELS: Record<DecumulationStrategy, string> = t.retirement.strategies;

interface DecumulationPoint {
  month: string;
  value: number;
  withdrawal: number;
}

export function decumulationSeries(
  startBalance: number,
  strategy: DecumulationStrategy,
  withdrawalParam: number,
  annualReturnPct: number,
  months: number,
  startDate: string,
  annualInflationPct = 0,
  unlocks: Array<{ month: string; value: number }> = [],
): DecumulationPoint[] {
  if (startBalance <= 0 || months <= 0) return [];

  const monthlyRate = isFinite(annualReturnPct)
    ? Math.pow(1 + annualReturnPct / 100, 1 / 12) - 1
    : 0;

  // Clamped so a negative value cannot add money.
  const monthlyWithdrawalPct =
    strategy === 'pct' && isFinite(withdrawalParam) ? Math.max(0, withdrawalParam) / 100 / 12 : 0;

  const fixedMonthly =
    strategy !== 'pct' && isFinite(withdrawalParam) && withdrawalParam > 0 ? withdrawalParam : 0;

  let balance = startBalance;
  let [year, mon] = startDate.split('-').map(Number);
  let swrMonthly = fixedMonthly;
  let yearsElapsed = 0;

  const result: DecumulationPoint[] = [];

  for (let i = 0; i < months; i++) {
    mon++;
    if (mon > 12) {
      mon = 1;
      year++;
      if (strategy === 'four-pct' && annualInflationPct > 0) {
        yearsElapsed++;
        swrMonthly = fixedMonthly * Math.pow(1 + annualInflationPct / 100, yearsElapsed);
      }
    }

    balance = balance * (1 + monthlyRate);
    const month = `${year}-${String(mon).padStart(2, '0')}`;
    for (const unlock of unlocks) if (unlock.month === month) balance += unlock.value;

    const monthlyAmount = strategy === 'four-pct' ? swrMonthly : fixedMonthly;
    const rawWithdrawal = strategy === 'pct' ? balance * monthlyWithdrawalPct : monthlyAmount;
    const actualWithdrawal = Math.min(rawWithdrawal, balance);
    balance = Math.max(0, balance - actualWithdrawal);

    // Round first, to match decumulationDuration's value === 0.
    const roundedBalance = Math.round(balance);
    result.push({
      month,
      value: roundedBalance,
      withdrawal: Math.round(actualWithdrawal),
    });

    if (roundedBalance === 0 && !unlocks.some((unlock) => unlock.month > month)) {
      for (let j = i + 1; j < months; j++) {
        mon++;
        if (mon > 12) {
          mon = 1;
          year++;
        }
        result.push({
          month: `${year}-${String(mon).padStart(2, '0')}`,
          value: 0,
          withdrawal: 0,
        });
      }
      break;
    }
  }

  return result;
}

export function decumulationDuration(series: DecumulationPoint[]): string | null {
  const depleted = series.find((p) => p.value === 0);
  return depleted ? depleted.month : null;
}

export function formatMonthsEta(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return t.planning.duration(y, m);
}

export interface AccountForecastInput {
  current: number;
  annualContrib: number;
  annualReturnPct: number;
  contribInterval?: ContribInterval;
}

interface ContributionPlanState {
  amountPerExecution: number;
  executionsPerMonth: number;
  carry: number;
}

function prepareAccountInputs(accounts: AccountForecastInput[]): {
  perAccountMonthlyRate: number[];
  perAccountContributionPlans: Array<ContributionPlanState | null>;
  values: number[];
} {
  const perAccountMonthlyRate = accounts.map(
    (a) => Math.pow(1 + a.annualReturnPct / 100, 1 / 12) - 1,
  );
  for (let i = 0; i < perAccountMonthlyRate.length; i++) {
    if (!isFinite(perAccountMonthlyRate[i])) perAccountMonthlyRate[i] = 0;
  }

  return {
    perAccountMonthlyRate,
    perAccountContributionPlans: accounts.map((a) => {
      if (!isFinite(a.annualContrib) || a.annualContrib <= 0) return null;
      const interval = a.contribInterval || 'monthly';
      const executionsPerYear = INTERVAL_PER_YEAR[interval] || INTERVAL_PER_YEAR.monthly;
      const amountPerExecution = a.annualContrib / executionsPerYear;
      return {
        amountPerExecution,
        executionsPerMonth: executionsPerYear / 12,
        carry: 0,
      };
    }),
    values: accounts.map((a) => a.current),
  };
}

function advanceAccountValues(
  values: number[],
  perAccountContributionPlans: Array<ContributionPlanState | null>,
  perAccountMonthlyRate: number[],
): { values: number[]; total: number } {
  const nextValues = values.map((v, idx) => {
    let monthContrib = 0;
    const plan = perAccountContributionPlans[idx];
    if (plan) {
      plan.carry += plan.executionsPerMonth;
      const executions = Math.floor(plan.carry + 1e-9);
      if (executions > 0) {
        monthContrib += plan.amountPerExecution * executions;
        plan.carry -= executions;
      }
    }
    return (v + monthContrib) * (1 + perAccountMonthlyRate[idx]);
  });
  return {
    values: nextValues,
    total: nextValues.reduce((sum, value) => sum + value, 0),
  };
}

export function forecastMultiAccountSeries(
  accounts: AccountForecastInput[],
  months: number,
  startDate: string,
): Array<{ month: string; value: number }> {
  const {
    perAccountMonthlyRate,
    perAccountContributionPlans,
    values: initialValues,
  } = prepareAccountInputs(accounts);
  let values = initialValues;

  const result: Array<{ month: string; value: number }> = [];
  let [year, mon] = startDate.split('-').map(Number);

  for (let i = 0; i < months; i++) {
    mon++;
    if (mon > 12) {
      mon = 1;
      year++;
    }
    const next = advanceAccountValues(values, perAccountContributionPlans, perAccountMonthlyRate);
    values = next.values;
    result.push({
      month: `${year}-${String(mon).padStart(2, '0')}`,
      value: Math.round(next.total),
    });
  }

  return result;
}

export function forecastMonthsToTargetMulti(
  accounts: AccountForecastInput[],
  target: number,
): number | null {
  const current = accounts.reduce((s, a) => s + a.current, 0);
  if (current >= target || target <= 0 || current < 0) return null;
  const anyGrowthPotential = accounts.some((a) => a.annualContrib > 0 || a.annualReturnPct > 0);
  if (!anyGrowthPotential) return null;

  const {
    perAccountMonthlyRate,
    perAccountContributionPlans,
    values: initialValues,
  } = prepareAccountInputs(accounts);
  let values = initialValues;

  let months = 0;
  const maxMonths = 1200;
  let total = current;

  while (total < target && months < maxMonths) {
    const next = advanceAccountValues(values, perAccountContributionPlans, perAccountMonthlyRate);
    values = next.values;
    total = next.total;
    months++;
  }

  return months >= maxMonths ? null : months;
}
