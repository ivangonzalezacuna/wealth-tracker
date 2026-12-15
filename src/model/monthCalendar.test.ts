import { describe, expect, it } from 'vitest';
import {
  dueMonths,
  lastLoggableMonth,
  missingMonths,
  monthRunLabel,
  monthStrip,
  shiftMonth,
  stripYearRange,
} from './monthCalendar';

const DEC_2026 = new Date(2026, 11, 6);
const states = (dates: string[], year: number, now = DEC_2026) =>
  monthStrip(dates, year, now).map((c) => c.state);

describe('lastLoggableMonth', () => {
  it('is the previous calendar month, across the year boundary', () => {
    expect(lastLoggableMonth(DEC_2026)).toBe('2026-11');
    expect(lastLoggableMonth(new Date(2027, 0, 1))).toBe('2026-12');
  });
});

describe('dueMonths', () => {
  it('is empty without history or when last month is logged', () => {
    expect(dueMonths([], DEC_2026)).toEqual([]);
    expect(dueMonths(['2026-10', '2026-11'], DEC_2026)).toEqual([]);
  });
  it('lists the run after the latest snapshot up to last month', () => {
    expect(dueMonths(['2026-09', '2026-10'], DEC_2026)).toEqual(['2026-11']);
    expect(dueMonths(['2026-06', '2026-08'], DEC_2026)).toEqual(['2026-09', '2026-10', '2026-11']);
  });
  it('crosses year boundaries and ignores older gaps', () => {
    expect(dueMonths(['2025-01', '2025-11'], new Date(2026, 1, 3))).toEqual(['2025-12', '2026-01']);
  });
});

describe('monthStrip', () => {
  it('marks logged months, the next open month and months not yet reachable', () => {
    const dates = [
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ];
    expect(states(dates, 2026)).toEqual([...Array(10).fill('logged'), 'next', 'inactive']);
  });
  it('marks every month still to log after the latest snapshot', () => {
    const s = states(['2026-03', '2026-05', '2026-08'], 2026);
    expect(s[3]).toBe('empty');
    expect(s.slice(8)).toEqual(['next', 'next', 'next', 'inactive']);
  });
  it('shows unlogged months between first and latest as plain empty cells', () => {
    const dates = ['2025-01', '2025-02', '2025-04', '2025-12', '2026-11'];
    const s = states(dates, 2025);
    expect(s[0]).toBe('logged');
    expect(s[2]).toBe('empty');
    expect(s[3]).toBe('logged');
    expect(s[4]).toBe('empty');
  });
  it('keeps months before the first snapshot inactive', () => {
    expect(states(['2026-06', '2026-07'], 2026).slice(0, 6)).toEqual(
      Array(6)
        .fill('inactive')
        .map((v, i) => (i === 5 ? 'logged' : v)),
    );
    expect(states(['2026-06'], 2025)).toEqual(Array(12).fill('inactive'));
  });
  it('labels cells and never opens the current or later months', () => {
    const cells = monthStrip(['2026-01'], 2026, DEC_2026);
    expect(cells[0]).toEqual({ month: '2026-01', label: 'Jan', state: 'logged' });
    expect(cells[11].state).toBe('inactive');
    expect(cells[10].state).toBe('next');
  });
});

describe('stripYearRange', () => {
  it('spans first snapshot year to the year of the last loggable month', () => {
    expect(stripYearRange([], DEC_2026)).toBeNull();
    expect(stripYearRange(['2024-03', '2026-10'], DEC_2026)).toEqual({ first: 2024, last: 2026 });
    expect(stripYearRange(['2024-03'], new Date(2027, 0, 5))).toEqual({ first: 2024, last: 2026 });
  });
});

describe('missingMonths', () => {
  it('lists the months between the first and last snapshot that have none', () => {
    expect(missingMonths(['2025-07-31', '2025-11-30', '2026-02-28'])).toEqual([
      '2025-08',
      '2025-09',
      '2025-10',
      '2025-12',
      '2026-01',
    ]);
    expect(missingMonths(['2026-01-31'])).toEqual([]);
    expect(missingMonths(['2026-01-31', '2026-02-28'])).toEqual([]);
  });

  it('labels runs of months', () => {
    expect(monthRunLabel('2025-08', '2025-10')).toBe('Aug to Oct 2025');
    expect(monthRunLabel('2026-04', '2026-04')).toBe('Apr 2026');
    expect(monthRunLabel('2025-11', '2026-02')).toBe('Nov 2025 to Feb 2026');
  });
});

describe('shiftMonth', () => {
  it('returns an unreadable month unchanged', () => {
    expect(shiftMonth('abc', 1)).toBe('abc');
  });
});
