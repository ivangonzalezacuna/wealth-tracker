import { describe, it, expect } from 'vitest';
import type { Account, Holding } from '../types';
import * as changes from './configChanges';

const { renderChange } = changes;
const diffAccounts = (...args: Parameters<typeof changes.diffAccounts>) =>
  changes.diffAccounts(...args).map(renderChange);
const diffHoldings = (...args: Parameters<typeof changes.diffHoldings>) =>
  changes.diffHoldings(...args).map(renderChange);
const diffSettings = (...args: Parameters<typeof changes.diffSettings>) =>
  changes.diffSettings(...args).map(renderChange);

const account: Account = { id: 'a1', label: 'Broker', moneyType: 'investment', contribAmount: 100 };
const holding: Holding = {
  isin: 'IE00B4L5Y983',
  name: 'World',
  shortName: 'WLD',
  color: '#000000',
  active: true,
  targetPct: 80,
  foldInto: '',
  order: 0,
  kind: 'fund',
  acc: true,
  assetClass: 'equity',
  region: 'global',
  ter: 0.2,
};

describe('diffAccounts', () => {
  it('reports one row per changed field with old and new values', () => {
    expect(diffAccounts([account], [{ ...account, contribAmount: 150 }])).toEqual([
      { area: 'Accounts', label: 'Broker contribution', before: '100\u00a0€', after: '150\u00a0€' },
    ]);
  });

  it('reports added and removed accounts', () => {
    const other = { ...account, id: 'a2', label: 'Bank' };
    expect(diffAccounts([account], [other]).map((c) => c.label)).toEqual([
      'Account added: Bank',
      'Account removed: Broker',
    ]);
  });

  it('reports nothing for an unchanged save', () => {
    expect(diffAccounts([account], [{ ...account, order: 3 }])).toEqual([]);
  });
});

describe('diffHoldings', () => {
  it('compares targets and kind details', () => {
    expect(diffHoldings([holding], [{ ...holding, targetPct: 70, ter: 0.12 }])).toEqual([
      { area: 'Holdings', label: 'WLD target', before: '80%', after: '70%' },
      expect.objectContaining({ area: 'Holdings', before: '0,2 %/yr', after: '0,12 %/yr' }),
    ]);
  });
});

describe('diffSettings', () => {
  it('treats an unset key as its default', () => {
    expect(diffSettings({}, { riskFreeRate: '2' })).toEqual([]);
    expect(diffSettings({}, { riskFreeRate: '3' })).toEqual([
      { area: 'Planning', label: 'Risk-free rate', before: '2%', after: '3%' },
    ]);
  });

  it('breaks goals down by goal', () => {
    const goals = (amount: string) =>
      JSON.stringify([{ label: 'House', targetNetWorth: amount, targetDate: '2030-01' }]);
    expect(diffSettings({ goals: goals('1000') }, { goals: goals('2000') })).toEqual([
      { area: 'Planning', label: 'House target', before: '1.000\u00a0€', after: '2.000\u00a0€' },
    ]);
  });

  it('reads a renamed goal as a rename', () => {
    const goals = (label: string) => JSON.stringify([{ label, targetNetWorth: '1000' }]);
    expect(diffSettings({ goals: goals('Car') }, { goals: goals('Van') })).toEqual([
      { area: 'Planning', label: 'Car name', before: 'Car', after: 'Van' },
    ]);
  });

  it('skips internal keys and names a backup download', () => {
    expect(diffSettings({}, { ui_collapse_state: '{}' })).toEqual([]);
    expect(diffSettings({}, { last_backup_at: '2026-01-01' })).toEqual([
      { area: 'Backup', label: 'Backup downloaded' },
    ]);
  });
});

describe('stored rows', () => {
  it('keeps language-dependent values raw', () => {
    expect(changes.diffSettings({}, { costBasisMethod: 'fifo' })).toEqual([
      {
        area: 'Planning',
        text: ['setting', 'costBasisMethod'],
        before: ['method', 'avgco'],
        after: ['method', 'fifo'],
      },
    ]);
  });
});
