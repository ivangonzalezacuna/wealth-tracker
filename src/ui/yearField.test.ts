// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { bindYearField, yearFieldHtml } from './yearField';

function mount(value: string): HTMLInputElement {
  document.body.innerHTML = `<div id="host">${yearFieldHtml('yf', value, 'e.g. 2055')}</div>`;
  const input = document.querySelector<HTMLInputElement>('#yf')!;
  bindYearField(input, [2025, 2100]);
  return input;
}

describe('yearField', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens a year grid on the calendar button and writes the picked year', () => {
    const input = mount('2055');
    const seen: string[] = [];
    input.addEventListener('input', () => seen.push(input.value));
    document.querySelector<HTMLButtonElement>('.year-field-btn')!.click();
    expect(document.querySelector('[data-year="2055"]')!.getAttribute('aria-pressed')).toBe('true');
    document.querySelector<HTMLButtonElement>('[data-year="2058"]')!.click();
    expect(input.value).toBe('2058');
    expect(seen).toEqual(['2058']);
    expect(document.querySelector('.year-grid-pop')).toBeNull();
  });

  it('pages through the years within the allowed range', () => {
    mount('');
    document.querySelector<HTMLButtonElement>('.year-field-btn')!.click();
    const first = () => document.querySelector('.year-grid-head strong')!.textContent;
    const before = first();
    document.querySelector<HTMLButtonElement>('[data-page="1"]')!.click();
    expect(first()).not.toBe(before);
    expect(document.querySelector<HTMLButtonElement>('[data-page="-1"]')!.disabled).toBe(false);
  });

  it('closes on a second click of the button', () => {
    mount('2040');
    const button = document.querySelector<HTMLButtonElement>('.year-field-btn')!;
    button.click();
    button.click();
    expect(document.querySelector('.year-grid-pop')).toBeNull();
  });
});
