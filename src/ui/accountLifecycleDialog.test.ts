/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../types';
import { accountLifecycleDialog } from './accountLifecycleDialog';

const source: Account = {
  id: 'old',
  label: 'Original name',
  moneyType: 'investment',
  isPrimaryInvestment: true,
  contribAmount: 100,
  extraContrib: 50,
  locked: true,
  annualReturnPct: 7,
};
const field = (selector: string) => document.querySelector<HTMLInputElement>(selector)!;
function confirm() {
  field('#lifecycle-confirm').checked = true;
  document.querySelector<HTMLButtonElement>('.js-submit')!.click();
}
afterEach(() => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('account lifecycle review', () => {
  it('requires explicit primary choice and stages budget stop without mutating input', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15'));
    const pending = accountLifecycleDialog({
      accounts: [source],
      accountIndex: 0,
      mode: 'close',
      snapshots: [{ date: '2026-09', old: 0 }],
    });
    confirm();
    expect(field('#lifecycle-error').textContent).toContain('replacement primary');
    field('#lifecycle-primary').value = 'stop';
    confirm();
    const result = await pending;
    expect(result?.settingsPatch).toEqual({ monthly_contrib_budget: '0' });
    expect(result?.accounts[0]).toMatchObject({
      id: 'old',
      label: 'Original name',
      locked: true,
      annualReturnPct: 7,
      contribAmount: 0,
      extraContrib: 0,
      isPrimaryInvestment: false,
      closedPeriods: [{ closedFromMonth: '2026-09' }],
    });
    expect(source.contribAmount).toBe(100);
    expect(source.closedPeriods).toBeUndefined();
  });

  it('blocks current-month closure, missing zero and source holding values', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15'));
    const pending = accountLifecycleDialog({
      accounts: [{ ...source, isPrimaryInvestment: false }],
      accountIndex: 0,
      mode: 'close',
      snapshots: [{ date: '2026-09', old: 0, 'position:old:IE00B4L5Y983': 10 }],
    });
    expect(field('#lifecycle-error').textContent).toContain('holding');
    expect(field('#lifecycle-error').textContent).toContain('Sep 2026');
    expect(document.querySelector<HTMLButtonElement>('[data-month="2026-10"]')!.disabled).toBe(
      true,
    );
    expect(document.querySelector<HTMLButtonElement>('.js-submit')!.disabled).toBe(true);
    expect(document.querySelector<HTMLAnchorElement>('.js-snapshots')!.getAttribute('href')).toBe(
      '#log/snapshots',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await pending).toBeNull();
  });

  it('reopens the same record without contributions or changing another primary', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15'));
    const closed = {
      ...source,
      isPrimaryInvestment: false,
      contribAmount: 0,
      extraContrib: 0,
      closedPeriods: [{ closedFromMonth: '2026-01' }],
    };
    const other = {
      id: 'other',
      label: 'Other',
      moneyType: 'investment',
      isPrimaryInvestment: true,
    };
    const pending = accountLifecycleDialog({
      accounts: [closed, other],
      accountIndex: 0,
      mode: 'reopen',
      snapshots: [{ date: '2026-01', old: 0 }],
    });

    expect(document.body.textContent).toContain('replacement account');
    confirm();
    const result = await pending;
    expect(result?.accounts[0].closedPeriods).toEqual([
      { closedFromMonth: '2026-01', reopenedFromMonth: '2026-10' },
    ]);
    expect(result?.accounts[1]).toBe(other);
    expect(result?.accounts[0].contribAmount).toBe(0);
    expect(closed.closedPeriods[0]).not.toHaveProperty('reopenedFromMonth');
  });

  it('requires reviewed and validated date corrections', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15'));
    const account = {
      ...source,
      isPrimaryInvestment: false,
      contribAmount: 0,
      extraContrib: 0,
      closedPeriods: [{ closedFromMonth: '2026-01', reopenedFromMonth: '2026-04' }],
    };
    const pending = accountLifecycleDialog({
      accounts: [account],
      accountIndex: 0,
      mode: 'correct',
      snapshots: [
        { date: '2026-01', old: 0 },
        { date: '2026-02', old: 0 },
      ],
    });
    field('[data-close="0"]').value = '2026-02';
    confirm();
    const result = await pending;
    expect(result?.accounts[0].closedPeriods?.[0].closedFromMonth).toBe('2026-02');
    expect(account.closedPeriods[0].closedFromMonth).toBe('2026-01');
  });

  it('offers only months that can be closed and defaults to the latest one', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15'));
    const pending = accountLifecycleDialog({
      accounts: [{ ...source, isPrimaryInvestment: false }],
      accountIndex: 0,
      mode: 'close',
      snapshots: [
        { date: '2026-01', old: 100.25 },
        { date: '2026-02', old: 0 },
        { date: '2026-03', old: 0 },
      ],
    });
    const month = (value: string) =>
      document.querySelector<HTMLButtonElement>(`[data-month="${value}"]`)!;
    expect(field('#lifecycle-month').value).toBe('2026-03');
    expect(month('2026-01').disabled).toBe(true);
    month('2026-02').click();
    expect(field('#lifecycle-month').value).toBe('2026-02');
    expect(month('2026-02').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('#lifecycle-blockers')!.textContent).toContain('Zero balance');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await pending).toBeNull();
  });
});
