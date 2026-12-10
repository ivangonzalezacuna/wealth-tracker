// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  revealActiveChip,
  bindChipGroup,
  bindFilterStatus,
  bindSearchClear,
  chipGroupHtml,
  renderFilterStatus,
  searchHtml,
  setChipValue,
} from './filterBar';

describe('filterBar', () => {
  it('renders chips with counts and pressed state', () => {
    document.body.innerHTML = chipGroupHtml({
      id: 'g',
      ariaLabel: 'Status',
      attr: 'filter',
      value: 'held',
      chips: [
        { value: 'held', label: 'Held', count: 3 },
        { value: 'all', label: 'All', count: 1200 },
      ],
    });
    const group = document.getElementById('g')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.classList.contains('filter-chips')).toBe(true);
    expect(group.textContent).toBe('Held 3All 1.200');
    const [held, all] = group.querySelectorAll('button');
    expect(held.getAttribute('aria-pressed')).toBe('true');
    expect(all.getAttribute('aria-pressed')).toBe('false');
    setChipValue(group, 'filter', 'all');
    expect(held.getAttribute('aria-pressed')).toBe('false');
    expect(all.classList.contains('active')).toBe(true);
  });

  it('binds chip clicks once and survives re-renders', () => {
    document.body.innerHTML = '<div id="g"></div>';
    const group = document.getElementById('g')!;
    const pick = vi.fn();
    bindChipGroup(group, 'tx-type', pick);
    bindChipGroup(group, 'tx-type', pick);
    group.innerHTML = '<button data-tx-type="BUY"><span>Buy</span></button>';
    group.querySelector('span')!.click();
    expect(pick).toHaveBeenCalledTimes(1);
    expect(pick).toHaveBeenCalledWith('BUY');
  });

  it('scrolls to the strip edges when focusing the first or last chip', () => {
    document.body.innerHTML = chipGroupHtml({
      id: 'g',
      ariaLabel: 'Status',
      attr: 'filter',
      value: 'all',
      chips: [
        { value: 'all', label: 'All' },
        { value: 'held', label: 'Held' },
        { value: 'closed', label: 'Closed' },
      ],
    });
    const group = document.getElementById('g')!;
    Object.defineProperty(group, 'scrollWidth', { value: 500 });
    bindChipGroup(group, 'filter', vi.fn());
    const buttons = group.querySelectorAll('button');
    buttons[2].focus();
    expect(group.scrollLeft).toBe(500);
    buttons[0].focus();
    expect(group.scrollLeft).toBe(0);
  });

  it('clears the search input and fires input', () => {
    document.body.innerHTML = `<div id="bar">${searchHtml({ id: 's', value: 'abc', placeholder: 'Search', ariaLabel: 'Search' })}</div>`;
    const input = document.getElementById('s') as HTMLInputElement;
    const onInput = vi.fn();
    input.addEventListener('input', onInput);
    bindSearchClear(document.getElementById('bar'));
    (document.querySelector('[data-clear-search]') as HTMLButtonElement).click();
    expect(input.value).toBe('');
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(input);
  });

  it('shows the status line only while filtering', () => {
    document.body.innerHTML = '<div id="st" hidden></div>';
    const el = document.getElementById('st')!;
    const clear = vi.fn();
    bindFilterStatus(el, clear);
    renderFilterStatus(el, { shown: 2, total: 9, noun: 'rows', active: true, note: 'From chart' });
    expect(el.hidden).toBe(false);
    expect(el.textContent).toBe('From chart2 of 9 rowsClear filters');
    (el.querySelector('[data-clear-filters]') as HTMLButtonElement).click();
    expect(clear).toHaveBeenCalledTimes(1);
    renderFilterStatus(el, { shown: 9, total: 9, noun: 'rows', active: false });
    expect(el.hidden).toBe(true);
    expect(el.innerHTML).toBe('');
  });
});

describe('revealActiveChip', () => {
  it('scrolls the picked chip clear of the fade at either edge', () => {
    const group = document.createElement('div');
    group.innerHTML = '<button>1</button><button class="active">12</button>';
    const rect = (l: number, r: number) =>
      ({ left: l, right: r, top: 0, bottom: 0, width: r - l, height: 0 }) as DOMRect;
    group.getBoundingClientRect = () => rect(0, 200);
    (group.querySelector('.active') as HTMLElement).getBoundingClientRect = () => rect(190, 230);
    group.scrollLeft = 0;
    revealActiveChip(group);
    expect(group.scrollLeft).toBe(62);
  });
});
