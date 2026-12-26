import { describe, expect, it } from 'vitest';
import { describeChanges } from './describe';
import type { Change, Rows } from './merge';

function shown(table: string, field: string, before: unknown, after: unknown, row = {}) {
  const key = table === 'settings' ? 'snapshot_import_mappings' : 'x';
  const rows: Rows = new Map([[`${table}\u0000x`, { table, key, fields: row }]]);
  const change = { id: 'c', table, key, field, before, after } as Change;
  const [{ was, now }] = describeChanges([change], rows, rows);
  return `${was} -> ${now}`;
}

describe('describing values stored as JSON', () => {
  it('lists only the holding details that changed, by name', () => {
    const result = shown(
      'holdings',
      'details',
      '{"assetClass":"equity","region":"developed"}',
      '{"assetClass":"equity","region":"emerging"}',
      { kind: 'fund' },
    );
    expect(result).toBe('Region Developed -> Region Emerging');
  });

  it('tells two drift alert thresholds apart', () => {
    const alerts = (driftThresholdPct: number) => JSON.stringify({ driftThresholdPct });
    const rows: Rows = new Map();
    const change = {
      id: 'c',
      table: 'settings',
      key: 'alerts',
      field: 'value',
      before: alerts(7),
      after: alerts(10),
    } as Change;
    expect(describeChanges([change], rows, rows)[0]).toMatchObject({ was: '7%', now: '10%' });
  });

  it.each([
    ['accounts', 'closed_periods_json', '[]', '[{"closedFromMonth":"2026-03"}]'],
    ['goal', 'milestones', undefined, [{ targetAmount: '1000', targetDate: '2027-01' }]],
    ['property', 'mortgageTerms', { annualRate: 2 }, { annualRate: 3 }],
    ['property', 'mortgageTerms', undefined, { annualRate: 2, monthlyPayment: 900 }],
    ['settings', 'value', undefined, '{"version":1,"mappings":{}}'],
    ['goal', 'milestones', [null], []],
  ])('never shows raw JSON for %s %s', (table, field, before, after) => {
    const result = shown(table, field, before, after);
    expect(result).not.toMatch(/[{}[\]"]/);
  });
});
