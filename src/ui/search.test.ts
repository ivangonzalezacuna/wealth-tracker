/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bindSearch, matchesQuery, searchHtml, setSearch } from './search';

const input = () => document.getElementById('q') as HTMLInputElement;
const type = (value: string) => {
  input().value = value;
  input().dispatchEvent(new Event('input'));
};

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = searchHtml({ id: 'q', placeholder: 'Search', ariaLabel: 'Search' });
});
afterEach(() => vi.useRealTimers());

it('matches every word in any order, ignoring case and extra spaces', () => {
  const fields = ['iShares Core MSCI World', 'IWDA', undefined];
  expect(matchesQuery(fields, '  world   ishares ')).toBe(true);
  expect(matchesQuery(fields, 'world emerging')).toBe(false);
});

describe('bindSearch', () => {
  it('waits for a pause, but applies an emptied box at once', () => {
    const onQuery = vi.fn();
    bindSearch('q', onQuery, 150);
    type('a');
    type('ab');
    vi.advanceTimersByTime(149);
    expect(onQuery).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    type('abc');
    document.querySelector<HTMLButtonElement>('[data-clear-search]')!.click();
    vi.runAllTimers();
    expect(onQuery.mock.calls).toEqual([['ab'], ['']]);
    expect(document.activeElement).toBe(input());
  });

  it('keeps pending typing when a re-render binds again', () => {
    const latest = vi.fn();
    bindSearch('q', vi.fn(), 150);
    type('abc');
    bindSearch('q', latest, 150);
    vi.runAllTimers();
    expect(latest).toHaveBeenCalledWith('abc');
  });

  it('drops pending typing when the text is set from code', () => {
    const onQuery = vi.fn();
    bindSearch('q', onQuery, 150);
    type('typed');
    setSearch('q', 'set');
    vi.runAllTimers();
    expect(onQuery).not.toHaveBeenCalled();
    expect(input().value).toBe('set');
  });

  it('empties on Escape before anything around it sees the key', () => {
    const outer = vi.fn();
    bindSearch('q', vi.fn());
    document.addEventListener('keydown', outer);
    const press = () =>
      input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    type('abc');
    press();
    expect(input().value).toBe('');
    expect(outer).not.toHaveBeenCalled();
    press();
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outer);
  });
});
