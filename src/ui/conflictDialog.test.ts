/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { conflictDialog } from './conflictDialog';

const onExport = vi.fn(async () => {});

function open(overrides: Partial<Parameters<typeof conflictDialog>[0]> = {}) {
  return conflictDialog({
    localIsEmpty: false,
    cloudModifiedTime: '2026-12-12T07:41:00.000Z',
    lastSyncedAt: '2026-12-09T19:05:00.000Z',
    lastLocalChangeAt: '2026-12-11T21:14:00.000Z',
    onExport,
    summaries: { local: Promise.resolve(null), cloud: Promise.resolve(null) },
    ...overrides,
  });
}

const find = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;

describe('conflictDialog', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('fills each card with the figures of that copy', async () => {
    const summary = {
      resetId: '',
      month: '2026-11',
      netWorth: 1234.5,
      snapshots: 1,
      transactions: 2,
    };
    void open({
      summaries: { local: Promise.resolve(summary), cloud: Promise.resolve(null) },
    });
    await vi.waitFor(() =>
      expect(find('.js-conflict-keep-local').textContent).toContain('1.234,50'),
    );
    expect(find('.js-conflict-keep-local').textContent).toContain('1 snapshot · 2 transactions');
    expect(find('.js-conflict-keep-cloud .conflict-summary').textContent).toBe(
      'Could not read this copy',
    );
  });

  it('starts with nothing picked and focus on the export action', () => {
    void open();
    expect(document.activeElement).toBe(find('.js-export'));
    expect(find('.js-conflict-ok').disabled).toBe(true);
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
  });

  it.each([
    ['keep-local', 'Keep this device'],
    ['keep-cloud', 'Keep Drive copy'],
  ] as const)('highlights %s and returns it on submit', async (choice, label) => {
    const result = open();
    find(`.js-conflict-${choice}`).click();
    expect(find(`.js-conflict-${choice}`).getAttribute('aria-pressed')).toBe('true');
    expect(find('.js-conflict-ok').textContent).toBe(label);
    find('.js-conflict-ok').click();
    expect(await result).toBe(choice);
  });

  it('restores an earlier pick', () => {
    void open({ selected: 'keep-cloud' });
    expect(find('.js-conflict-ok').textContent).toBe('Keep Drive copy');
  });

  it('blocks keeping a device with no data', () => {
    void open({ localIsEmpty: true });
    expect(find('.js-conflict-keep-local').disabled).toBe(true);
  });

  it('stays open after exporting', async () => {
    void open();
    find('.js-export').click();
    await vi.waitFor(() =>
      expect(find('.js-export-status').textContent).toBe('Backup downloaded.'),
    );
    expect(document.querySelector('.conflict-overlay')).not.toBeNull();
  });

  it('returns cancel on escape', async () => {
    const result = open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await result).toBe('cancel');
  });

  it.each(['.js-conflict-cancel', '.conflict-overlay'])(
    'returns cancel on %s and restores focus',
    async (selector) => {
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();
      const result = open();
      find(selector).click();
      expect(await result).toBe('cancel');
      expect(document.querySelector('.conflict-overlay')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(document.body.style.overflow).toBe('');
    },
  );

  it('returns cancel when a second dialog replaces the first', async () => {
    const first = open();
    void open();
    expect(await first).toBe('cancel');
  });
});
