// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderMonthStrip } from './monthStrip';

const now = new Date(2026, 11, 6); // last loggable month: 2026-11

function setup(dates: string[], readOnly = false) {
  const host = document.createElement('div');
  const onAdd = vi.fn();
  const onReveal = vi.fn();
  renderMonthStrip(host, dates, { onAdd, onReveal, readOnly, now });
  return { host, onAdd, onReveal };
}

describe('renderMonthStrip', () => {
  it('hides itself without snapshots', () => {
    const { host } = setup([]);
    expect(host.hidden).toBe(true);
  });

  it('renders 12 cells for the latest year', () => {
    const { host } = setup(['2025-10', '2026-09']);
    expect(host.querySelectorAll('.month-cell')).toHaveLength(12);
    expect(host.querySelector('.month-strip-year')?.textContent).toBe('2026');
  });

  it('opens the dialog on an empty month and reveals a logged one', () => {
    const { host, onAdd, onReveal } = setup(['2025-10', '2026-09']);
    host.querySelector<HTMLElement>('[data-month="2026-11"]')!.click();
    expect(onAdd).toHaveBeenCalledWith('2026-11');
    host.querySelector<HTMLElement>('[data-month="2026-09"]')!.click();
    expect(onReveal).toHaveBeenCalledWith('2026-09');
  });

  it('does not add in read-only mode', () => {
    const { host, onAdd } = setup(['2025-10', '2026-09'], true);
    host.querySelector<HTMLElement>('[data-month="2026-11"]')!.click();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('moves between years and roves focus with arrows', () => {
    const { host } = setup(['2025-10', '2026-09']);
    host.querySelectorAll<HTMLElement>('.month-strip-nav')[0].click();
    expect(host.querySelector('.month-strip-year')?.textContent).toBe('2025');
    const first = host.querySelector<HTMLElement>('.month-cell[tabindex="0"]')!;
    expect(first.dataset.month).toBe('2025-10');
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(host.querySelector<HTMLElement>('.month-cell[tabindex="0"]')!.dataset.month).toBe(
      '2025-11',
    );
  });
});
