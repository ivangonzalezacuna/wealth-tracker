/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupSummary } from '../backup/exportImport';
import { restoreDialog } from './restoreDialog';

const summary: BackupSummary = {
  accounts: 3,
  holdings: 1,
  snapshots: 19,
  transactions: 14,
  properties: 0,
  latestSnapshot: 'Dec 2026',
};

function open(onExport = vi.fn(async () => {}), developmentFile = false) {
  return restoreDialog({
    fileName: 'backup.json',
    exportedAt: new Date('2026-12-10T18:22:00.000Z'),
    device: summary,
    file: { ...summary, snapshots: 18 },
    developmentFile,
    onExport,
  });
}

const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();

describe('restoreDialog', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('marks only the values that differ and hides empty properties', () => {
    void open();
    const changed = [...document.querySelectorAll('.is-changed')].map((el) => el.textContent);
    expect(changed).toEqual(['18']);
    expect(document.querySelector('.restore-table')!.textContent).not.toContain('Properties');
    expect(document.querySelector('.js-restore-dev')).toBeNull();
  });

  it('warns about a development file', () => {
    void open(undefined, true);
    expect(document.querySelector('.js-restore-dev')).not.toBeNull();
  });

  it('stays open after exporting the current data', async () => {
    const onExport = vi.fn(async () => {});
    void open(onExport);
    click('.js-export');
    await vi.waitFor(() =>
      expect(document.querySelector('.js-export-status')!.textContent).toBe('Backup downloaded.'),
    );
    expect(onExport).toHaveBeenCalledOnce();
    expect(document.querySelector('.restore-overlay')).not.toBeNull();
  });

  it.each([
    ['.js-restore-ok', true],
    ['.js-restore-cancel', false],
  ])('resolves %s as %s', async (selector, expected) => {
    const result = open();
    click(selector);
    expect(await result).toBe(expected);
  });
});
