import { describe, expect, it } from 'vitest';
import { pointChanges, type DataShape } from './restorePoints';

const now: DataShape = {
  accounts: 2,
  holdings: 3,
  snapshots: 4,
  transactions: 5,
  parts: 'a,h,s,t,c',
};

describe('pointChanges', () => {
  it('says nothing changed when every part matches', () => {
    expect(pointChanges(now, now)).toEqual([]);
  });

  it('counts what the point has more or less of, and names what was edited', () => {
    const point = { ...now, accounts: 3, transactions: 3, parts: 'x,h,y,z,w' };
    expect(pointChanges(point, now)).toEqual([
      { area: 'accounts', delta: 1 },
      { area: 'snapshots', delta: 0 },
      { area: 'transactions', delta: -2 },
      { area: 'settings', delta: 0 },
    ]);
  });
});
