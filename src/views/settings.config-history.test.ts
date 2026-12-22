/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach } from 'vitest';
import type { ConfigHistoryEntry } from '../db';
import { historyDialog } from '../ui/historyDialog';
import { historyItems, renderConfigHistoryCard } from './settings/history';

const entry = (id: number, entity: string, summary: string): ConfigHistoryEntry => ({
  id,
  timestamp: '2026-01-15T10:45:00.000Z',
  source: 'web',
  entity,
  summary,
});

const change = (id: number, area: string, label: string) =>
  entry(id, area, JSON.stringify({ label, before: '1 €', after: '2 €' }));

describe('historyItems', () => {
  it('rewords rows stored as plain text and drops internal ones', () => {
    const items = historyItems([
      entry(5, 'Settings', 'costBasisMethod = fifo'),
      entry(4, 'Settings', 'last_backup_at = 2026-01-15T10:45:00.000Z'),
      entry(3, 'Accounts', 'updated 3 accounts'),
      entry(2, 'Settings', 'ui_collapse_state = {}'),
      entry(1, 'Restore', 'restored from backup'),
    ]);
    expect(items.map((i) => [i.area, i.label, i.after])).toEqual([
      ['Planning', 'Cost-basis method', 'FIFO'],
      ['Backup', 'Backup downloaded', undefined],
      ['Accounts', '3 accounts saved', undefined],
      ['Backup', 'Restored from backup', undefined],
    ]);
  });
});

describe('renderConfigHistoryCard', () => {
  it('renders an empty state, collapsed', () => {
    const html = renderConfigHistoryCard([]);
    expect(html).toContain('No changes recorded yet.');
    expect(html).toContain('Change history');
    expect(html).toContain('collapsed');
  });

  it('shows the latest three changes and offers the rest', () => {
    const html = renderConfigHistoryCard(
      [4, 3, 2, 1].map((n) => change(n, 'Accounts', `Change ${n}`)),
    );
    expect(html).toContain('Change 2');
    expect(html).not.toContain('Change 1');
    expect(html).toContain('Latest 3 of 4 changes');
    expect(html).toContain('btn-view-history');
  });

  it('escapes stored text', () => {
    const html = renderConfigHistoryCard([entry(1, '<script>', '"><img/>')]);
    expect(html).not.toContain('<img/>');
  });
});

describe('historyDialog', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('lists every change by month and filters by area', () => {
    historyDialog(
      historyItems([change(2, 'Accounts', 'Broker name'), change(1, 'Planning', 'Inflation')]),
    );
    const rows = document.querySelector('.js-history-rows')!;
    expect(rows.textContent).toContain('January 2026');
    expect(document.querySelector('[data-area="Other"]')).toBeNull();
    document.querySelector<HTMLButtonElement>('[data-area="Planning"]')!.click();
    expect(rows.textContent).toContain('Inflation');
    expect(rows.textContent).not.toContain('Broker name');
  });
});
