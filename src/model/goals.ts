import { t } from '../i18n';
import { formatNumberInput, numberError, parseNumberInput, UNCLEAR_NUMBER } from '../number';
import { lastLoggableMonth } from './monthCalendar';
import type { Account, GoalMilestone, NamedGoal, Snapshot } from '../types';

export function parseGoals(raw: string): NamedGoal[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((g) => g && typeof g === 'object') : [];
  } catch {
    return [];
  }
}

export function goalStartMonth(snaps: { date: string }[]): string {
  const latest = snaps.reduce((max, s) => (s.date > max ? s.date : max), '');
  return latest.slice(0, 7) || lastLoggableMonth();
}

export function parseGoalAmount(raw: string | undefined): number {
  return parseNumberInput(raw || '', 'money');
}

export function normalizeGoalAmount(raw: string): string {
  const value = parseGoalAmount(raw);
  return Number.isFinite(value) ? formatNumberInput(value, 'money').replace(/\./g, '') : raw;
}

/** Accounts a goal draws on: unlocked ones, and only cash and savings if it says so. */
export function goalAccounts(goal: Pick<NamedGoal, 'counts'>, accounts: Account[]): Account[] {
  const year = new Date().getFullYear();
  return accounts.filter(
    (a) =>
      (!a.locked || (!!a.lockedUntil && parseInt(a.lockedUntil, 10) <= year)) &&
      (goal.counts !== 'cash' || ['cash', 'savings'].includes((a.moneyType || '').toLowerCase())),
  );
}

export function accountsTotal(snap: Snapshot, accounts: Account[]): number {
  return accounts.reduce((sum, a) => sum + ((snap[a.id || ''] as number) || 0), 0);
}

/** A goal stays reached once a snapshot since its start got there, even if spent later. */
export function firstMonthReached(
  snaps: Snapshot[],
  accounts: Account[],
  amount: number,
  since = '',
): string | null {
  const met = snaps.find(
    (snap) => snap.date.slice(0, 7) >= since && accountsTotal(snap, accounts) >= amount,
  );
  return met?.date ?? null;
}

export function validateGoalLabels(goals: NamedGoal[]): string | null {
  const seen = new Set<string>();
  for (const goal of goals) {
    const normalized = normalizeGoalLabel(goal.label || '');
    if (!normalized) continue;
    if (seen.has(normalized)) {
      return t.goalError.duplicate(goal.label || '');
    }
    seen.add(normalized);
  }
  return null;
}

export function normalizeGoalLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function validateMilestones(
  milestones: GoalMilestone[],
  goalTargetNetWorth: string,
  goalTargetDate?: string,
): string | null {
  const target = parseGoalAmount(goalTargetNetWorth);
  const seen = new Set<number>();
  const hasGoalDate = Boolean(goalTargetDate?.trim());
  for (let i = 0; i < milestones.length; i++) {
    const raw = milestones[i].targetAmount || '';
    const amount = parseGoalAmount(raw);
    if (numberError(raw) === UNCLEAR_NUMBER && Number.isNaN(amount)) {
      return t.goalError.milestone(i + 1, UNCLEAR_NUMBER);
    }
    if (!isFinite(amount) || amount <= 0) {
      return t.goalError.positive(i + 1);
    }
    if (isFinite(target) && target > 0 && amount >= target) {
      return t.goalError.belowTarget(i + 1, goalTargetNetWorth);
    }
    if (seen.has(amount)) {
      return t.goalError.duplicateAmount(i + 1);
    }
    seen.add(amount);
    const msDate = milestones[i].targetDate?.trim();
    if (msDate && goalTargetDate !== undefined) {
      if (!hasGoalDate) {
        return t.goalError.dateWithoutGoalDate(i + 1);
      }
      if (msDate > goalTargetDate!) {
        return t.goalError.dateTooLate(i + 1, goalTargetDate!);
      }
    }
  }
  return null;
}
