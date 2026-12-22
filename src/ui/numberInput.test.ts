/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import './numberInput';

describe('number fields', () => {
  let input: HTMLInputElement;
  const onInput = vi.fn();
  const type = (value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const focus = async () => {
    input.focus();
    await Promise.resolve();
  };

  beforeEach(() => {
    document.body.innerHTML = '<input data-number="money" value="13.000">';
    input = document.querySelector('input')!;
    onInput.mockClear();
    input.addEventListener('input', onInput);
  });

  it('drops the dots while editing and groups again on leaving', async () => {
    await focus();
    expect(input.value).toBe('13000');
    type(`${input.value}0`);
    input.blur();
    expect(input.value).toBe('130.000');
  });

  it('puts an unedited value back without reporting an edit', async () => {
    await focus();
    input.blur();
    expect(input.value).toBe('13.000');
    expect(onInput).not.toHaveBeenCalled();
  });

  it('writes a typed dot as the decimal comma', () => {
    input.dataset.number = 'decimal';
    type('0.2');
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(input.value).toBe('0,2');
  });

  it('keeps everything selected after select()', async () => {
    input.select();
    await focus();
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 5]);
  });

  it('keeps the caret between the same digits', async () => {
    input.setSelectionRange(3, 3);
    await focus();
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 2]);
  });
});
