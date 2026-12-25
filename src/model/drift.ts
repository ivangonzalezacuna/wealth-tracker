import { t } from '../i18n';
import type { Holding, EtfPosition, ContribInterval } from '../types';
import { INTERVAL_PER_YEAR } from './contributions';

export interface DriftEntry {
  isin: string;
  name: string;
  shortName: string;
  color: string;
  targetPct: number;
  actualPct: number;
  driftPct: number;
  actualValue: number;
  targetValue: number;
  deltaValue: number;
  valuationMode: 'cost' | 'market';
}

/** Held positions without a target show at 0%. */
export function computeDrift(
  holdings: Holding[],
  positions: Record<string, EtfPosition>,
  totalValue: number,
  snapEtfValues?: Record<string, number>,
): DriftEntry[] {
  if (totalValue <= 0) return [];

  const activeHoldings = holdings.filter((h) => h.active);
  const activeWithTarget = activeHoldings.filter((h) => (h.targetPct ?? 0) > 0);
  if (activeWithTarget.length === 0) return [];
  const totalTargetPct = activeWithTarget.reduce((sum, h) => sum + (h.targetPct ?? 0), 0);
  if (totalTargetPct <= 0) return [];

  const result: DriftEntry[] = [];
  const handledIsins = new Set<string>();

  for (const h of activeWithTarget) {
    handledIsins.add(h.isin);
    const targetPct = ((h.targetPct ?? 0) / totalTargetPct) * 100;

    const pos = positions[h.isin];
    const snapVal = snapEtfValues?.[h.isin];
    const actualValue = snapVal !== undefined ? snapVal : pos ? pos.cost : 0;
    const actualPct = totalValue > 0 ? (actualValue / totalValue) * 100 : 0;

    const driftPct = actualPct - targetPct;
    const targetValue = (totalValue * targetPct) / 100;
    const deltaValue = actualValue - targetValue;

    result.push({
      isin: h.isin,
      name: h.name || (pos ? pos.name : '') || '',
      shortName: h.shortName,
      color: h.color,
      targetPct: Math.round(targetPct * 10) / 10,
      actualPct: Math.round(actualPct * 10) / 10,
      driftPct: Math.round(driftPct * 10) / 10,
      actualValue,
      targetValue,
      deltaValue,
      valuationMode: snapVal !== undefined ? 'market' : 'cost',
    });
  }

  for (const [isin, pos] of Object.entries(positions)) {
    if (handledIsins.has(isin)) continue;
    if (pos.exited || pos.shares < 1e-6) continue;

    const snapVal = snapEtfValues?.[isin];
    const actualValue = snapVal !== undefined ? snapVal : pos.cost;
    if (actualValue <= 0) continue;

    const actualPct = (actualValue / totalValue) * 100;

    result.push({
      isin,
      name: pos.name || '',
      shortName: pos.shortName,
      color: pos.color,
      targetPct: 0,
      actualPct: Math.round(actualPct * 10) / 10,
      driftPct: Math.round(actualPct * 10) / 10,
      actualValue,
      targetValue: 0,
      deltaValue: actualValue,
      valuationMode: snapVal !== undefined ? 'market' : 'cost',
    });
  }

  result.sort((a, b) => {
    const aLegacy = a.targetPct === 0 ? 1 : 0;
    const bLegacy = b.targetPct === 0 ? 1 : 0;
    if (aLegacy !== bLegacy) return aLegacy - bLegacy;
    if (aLegacy === 0) {
      if (b.targetPct !== a.targetPct) return b.targetPct - a.targetPct;
    } else {
      if (b.actualPct !== a.actualPct) return b.actualPct - a.actualPct;
    }
    return a.shortName.localeCompare(b.shortName);
  });
  return result;
}

export function maxDrift(entries: DriftEntry[]): number {
  if (entries.length === 0) return 0;
  return Math.max(...entries.map((e) => Math.abs(e.driftPct)));
}

type DriftLevel = 'ok' | 'moderate' | 'high';

interface DriftStatus {
  level: DriftLevel;
  label: string;
  color: string;
  threshold: number;
  highThreshold: number;
}

const DRIFT_LABEL: Record<DriftLevel, string> = t.drift.status;
const DRIFT_COLOR: Record<DriftLevel, string> = {
  ok: 'var(--pos)',
  moderate: 'var(--warn)',
  high: 'var(--neg)',
};

export function driftStatus(drift: number, thresholdPct: number | undefined): DriftStatus {
  const threshold = thresholdPct && thresholdPct > 0 ? thresholdPct : 5;
  const highThreshold = threshold * 2;
  const abs = Math.abs(drift);
  const level: DriftLevel = abs > highThreshold ? 'high' : abs > threshold ? 'moderate' : 'ok';
  return { level, label: DRIFT_LABEL[level], color: DRIFT_COLOR[level], threshold, highThreshold };
}

/** Percentage points. */
const ON_TARGET_DRIFT_EPS = 0.5;

interface RebalancePlanEntry {
  isin: string;
  shortName: string;
  color: string;
  targetAmt: number;
  suggestedPct: number;
  suggestedAmt: number;
  state: 'overweight' | 'on-target' | 'underweight';
  projectedDriftPct: number;
}

/** Buy-only plan. */
export function computeRebalancePlan(
  driftEntries: DriftEntry[],
  totalMonthlyBudget: number,
  totalValue: number,
  months: number,
  calibrationInterval: ContribInterval,
): RebalancePlanEntry[] {
  if (months <= 0 || totalValue <= 0 || totalMonthlyBudget <= 0) return [];

  const activeDrift = driftEntries.filter((d) => d.targetPct > 0);
  if (activeDrift.length === 0) return [];

  const totalBudget = months * totalMonthlyBudget;
  const projectedTotal = totalValue + totalBudget;
  const totalTargetPct = activeDrift.reduce((s, d) => s + d.targetPct, 0);

  const execsPerYearRaw = INTERVAL_PER_YEAR[calibrationInterval];
  const execsPerYear =
    Number.isFinite(execsPerYearRaw) && execsPerYearRaw > 0
      ? execsPerYearRaw
      : INTERVAL_PER_YEAR.monthly;
  if (execsPerYearRaw !== execsPerYear) {
    console.warn(
      `[computeRebalancePlan] Invalid calibration interval "${String(calibrationInterval)}"; falling back to monthly.`,
    );
  }
  const monthlyFromAmt = (amt: number) => (amt * execsPerYear) / 12;
  const amtFromMonthly = (monthly: number) => (monthly * 12) / execsPerYear;

  const stateOf = (d: DriftEntry): RebalancePlanEntry['state'] =>
    d.driftPct > ON_TARGET_DRIFT_EPS
      ? 'overweight'
      : d.driftPct < -ON_TARGET_DRIFT_EPS
        ? 'underweight'
        : 'on-target';

  const needToBuy = activeDrift.map((d) =>
    Math.max(0, projectedTotal * (d.targetPct / 100) - d.actualValue),
  );
  const totalNeed = needToBuy.reduce((s, n) => s + n, 0);

  const kContrib: number[] = [];
  if (totalNeed <= totalBudget + 1e-6) {
    const excess = Math.max(0, totalBudget - totalNeed);
    for (let i = 0; i < activeDrift.length; i++) {
      kContrib.push(needToBuy[i] + excess * (activeDrift[i].targetPct / totalTargetPct));
    }
  } else {
    for (let i = 0; i < activeDrift.length; i++) {
      kContrib.push(totalBudget * (needToBuy[i] / totalNeed));
    }
  }

  const result: RebalancePlanEntry[] = [];
  for (let i = 0; i < activeDrift.length; i++) {
    const d = activeDrift[i];
    const monthlySuggested = kContrib[i] / months;
    const monthlyTarget = totalMonthlyBudget * (d.targetPct / totalTargetPct);
    const suggestedAmt = Math.round(amtFromMonthly(monthlySuggested) * 100) / 100;
    const targetAmt = Math.round(amtFromMonthly(monthlyTarget) * 100) / 100;
    const suggestedPct = Math.round((monthlySuggested / totalMonthlyBudget) * 1000) / 10;

    const newValue = d.actualValue + kContrib[i];
    const newActualPct = (newValue / projectedTotal) * 100;
    const projectedDriftPct = newActualPct - d.targetPct;

    result.push({
      isin: d.isin,
      shortName: d.shortName,
      color: d.color,
      targetAmt,
      suggestedPct,
      suggestedAmt,
      state: stateOf(d),
      projectedDriftPct: Math.round(projectedDriftPct * 10) / 10,
    });
  }

  const normalizedTotal = result.reduce((sum, e) => sum + monthlyFromAmt(e.suggestedAmt), 0);
  const diffMonthly = totalMonthlyBudget - normalizedTotal;
  if (Math.abs(diffMonthly) > 1e-6 && result.length > 0) {
    const preferred =
      result.find((e) => e.state === 'underweight') ??
      result.find((e) => e.state === 'on-target') ??
      result[0];
    preferred.suggestedAmt = Math.max(
      0,
      Math.round((preferred.suggestedAmt + amtFromMonthly(diffMonthly)) * 100) / 100,
    );
    preferred.suggestedPct =
      Math.round((monthlyFromAmt(preferred.suggestedAmt) / totalMonthlyBudget) * 1000) / 10;
  }

  result.sort((a, b) => {
    const da = driftEntries.find((d) => d.isin === a.isin);
    const db = driftEntries.find((d) => d.isin === b.isin);
    if (da && db && da.targetPct !== db.targetPct) return db.targetPct - da.targetPct;
    return a.shortName.localeCompare(b.shortName);
  });

  return result;
}
