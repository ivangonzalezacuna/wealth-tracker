import { describe, expect, it } from 'vitest';
import type { Account, NamedGoal, Snapshot } from '../types';
import {
  firstMonthReached,
  goalAccounts,
  goalStartMonth,
  validateGoalLabels,
  validateMilestones,
} from './goals';

describe('validateGoalLabels', () => {
  it('accepts unique goal labels', () => {
    const goals: NamedGoal[] = [
      { label: 'Financial independence', targetNetWorth: '500000', targetDate: '2035-01' },
      { label: 'House deposit', targetNetWorth: '100000', targetDate: '' },
    ];
    expect(validateGoalLabels(goals)).toBeNull();
  });

  it('rejects duplicate labels after trimming and lowercasing', () => {
    const goals: NamedGoal[] = [
      { label: 'Financial independence', targetNetWorth: '500000', targetDate: '2035-01' },
      { label: '  financial independence  ', targetNetWorth: '600000', targetDate: '' },
    ];
    expect(validateGoalLabels(goals)).toContain('Duplicate goal name');
  });

  it('ignores blank labels', () => {
    const goals: NamedGoal[] = [
      { label: '', targetNetWorth: '500000', targetDate: '' },
      { label: '   ', targetNetWorth: '600000', targetDate: '' },
    ];
    expect(validateGoalLabels(goals)).toBeNull();
  });
});

describe('validateMilestones', () => {
  const target = '500000';

  it('accepts valid milestones below the target', () => {
    const milestones = [
      { targetAmount: '100000', label: 'First 100k' },
      { targetAmount: '250000', label: 'Halfway' },
    ];
    expect(validateMilestones(milestones, target)).toBeNull();
  });

  it('accepts an empty milestones list', () => {
    expect(validateMilestones([], target)).toBeNull();
  });

  it('rejects a milestone with amount equal to the goal target', () => {
    expect(validateMilestones([{ targetAmount: '500000' }], target)).toContain(
      'less than the goal target',
    );
  });

  it('rejects a milestone with amount greater than the goal target', () => {
    expect(validateMilestones([{ targetAmount: '600000' }], target)).toContain(
      'less than the goal target',
    );
  });

  it('rejects a milestone with a non-positive amount', () => {
    expect(validateMilestones([{ targetAmount: '0' }], target)).toContain('positive number');
  });

  it('rejects a milestone with a non-numeric amount', () => {
    expect(validateMilestones([{ targetAmount: 'abc' }], target)).toContain('positive number');
  });

  it('rejects duplicate milestone amounts', () => {
    expect(
      validateMilestones([{ targetAmount: '100000' }, { targetAmount: '100000' }], target),
    ).toContain('duplicate amount');
  });

  it('accepts German-formatted amounts', () => {
    expect(validateMilestones([{ targetAmount: '100.000,00' }], '500.000')).toBeNull();
  });

  it('identifies the correct milestone index in the error message', () => {
    const err = validateMilestones([{ targetAmount: '100000' }, { targetAmount: 'bad' }], target);
    expect(err).toContain('Milestone 2');
  });

  it('allows milestones when goal target is not yet set', () => {
    expect(validateMilestones([{ targetAmount: '100000' }], '')).toBeNull();
  });
});

describe('when a goal is reached', () => {
  const accounts = [
    { id: 'cash', moneyType: 'cash' },
    { id: 'etf', moneyType: 'investment' },
  ] as Account[];
  const history: Snapshot[] = [
    { date: '2011-11', cash: 91000 },
    { date: '2026-11', cash: 73000, etf: 200000 },
  ];
  const cashOnly = goalAccounts({ counts: 'cash' }, accounts);
  const reached = (snaps: Snapshot[], amount: number, counted = cashOnly) =>
    firstMonthReached(snaps, counted, amount, '2026-11');

  it('starts at the latest snapshot', () => {
    expect(goalStartMonth(history)).toBe('2026-11');
  });

  it('ignores months before the goal, including history imported later', () => {
    expect(reached(history, 90000)).toBeNull();
    expect(reached([{ date: '2020-01', cash: 500000 }, ...history], 90000)).toBeNull();
  });

  it('is reached right away when the start month already meets it', () => {
    expect(reached(history, 70000)).toBe('2026-11');
  });

  it('stays reached after spending, until the entry is corrected', () => {
    const spent = { date: '2027-04', cash: 40000 };
    expect(reached([...history, { date: '2027-03', cash: 75000 }, spent], 75000)).toBe('2027-03');
    expect(reached([...history, { date: '2027-03', cash: 57000 }, spent], 75000)).toBeNull();
    expect(reached([...history, { date: '2027-03', cash: 75000 }, spent], 80000)).toBeNull();
  });

  it('counts only what the goal says, by the account type today', () => {
    expect(reached(history, 200000)).toBeNull();
    expect(reached(history, 200000, goalAccounts({}, accounts))).toBe('2026-11');
    const moved = accounts.map((a) => ({ ...a, moneyType: 'investment' }));
    expect(reached(history, 70000, goalAccounts({ counts: 'cash' }, moved))).toBeNull();
  });
});
