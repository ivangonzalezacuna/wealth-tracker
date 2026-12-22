import { numberKey, tidyNumber, type NumberKind } from '../number';

/*
 * Thousands dots are only for reading. Left in while typing, "13.000" plus a 0
 * would become "13.0000" and read as 13.
 */
const GROUPED = /^[-−+]?[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/;

/** Fields shown grouped before this focus, with that text to put back if nothing is typed. */
const shown = new WeakMap<HTMLInputElement, string>();

function numberField(target: EventTarget | null): HTMLInputElement | null {
  return target instanceof HTMLInputElement && target.dataset.number ? target : null;
}

/** A field's value as change checks should compare it. */
export function inputKey(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  const kind = el.dataset.number as NumberKind | undefined;
  return kind ? numberKey(el.value, kind) : el.value;
}

function ungroup(input: HTMLInputElement): void {
  const { value, selectionStart, selectionEnd } = input;
  if (input.dataset.number !== 'money') return;
  if (document.activeElement !== input || !GROUPED.test(value)) return;
  const shift = (at: number) => at - (value.slice(0, at).split('.').length - 1);
  shown.set(input, value);
  input.value = value.replace(/\./g, '');
  input.setSelectionRange(shift(selectionStart ?? 0), shift(selectionEnd ?? 0));
}

document.addEventListener('focusin', (e) => {
  const input = numberField(e.target);
  // select() focuses before it selects, so wait until it has finished.
  if (input) queueMicrotask(() => ungroup(input));
});

// Once typed in, the field has to announce its rewritten text.
document.addEventListener(
  'input',
  (e) => {
    const input = numberField(e.target);
    if (input) shown.delete(input);
  },
  true,
);

document.addEventListener('focusout', (e) => {
  const input = numberField(e.target);
  if (!input) return;
  const untouched = shown.get(input);
  shown.delete(input);
  const next = untouched ?? tidyNumber(input.value, input.dataset.number as NumberKind);
  if (next === input.value) return;
  input.value = next;
  // Keeps drafts and previews, which compare the text, in step.
  if (untouched === undefined) input.dispatchEvent(new Event('input', { bubbles: true }));
});
