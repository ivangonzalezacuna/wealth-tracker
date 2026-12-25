/** The search box above every list: markup, events and matching. */
import { t } from '../i18n';
import { esc } from '../utils';

export function searchHtml(o: {
  id: string;
  placeholder: string;
  ariaLabel: string;
  value?: string;
}): string {
  return `<span class="filter-search"><input type="search" id="${esc(o.id)}" class="form-input form-input-sm" placeholder="${esc(o.placeholder)}" aria-label="${esc(o.ariaLabel)}" value="${esc(o.value ?? '')}" autocomplete="off"><button type="button" class="filter-clear" data-clear-search aria-label="${t.common.clearSearch}">&times;</button></span>`;
}

/** Every word of the query must appear in the fields, in any order. */
export function matchesQuery(fields: readonly (string | undefined)[], query: string): boolean {
  const text = fields.join(' ').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

type Binding = {
  onQuery: (value: string) => void;
  delayMs: number;
  timer?: ReturnType<typeof setTimeout>;
};
const _bindings = new Map<string, Binding>();
let _listening = false;

/** Call on every render; a pending search survives and reaches the latest handler. */
export function bindSearch(id: string, onQuery: (value: string) => void, delayMs = 0): void {
  if (!_listening) listen();
  _bindings.set(id, Object.assign(_bindings.get(id) ?? {}, { onQuery, delayMs }));
}

/** Set the text from code, dropping pending typing. */
export function setSearch(id: string, value: string): void {
  clearTimeout(_bindings.get(id)?.timer);
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (input && input.value !== value) input.value = value;
}

function apply(input: HTMLInputElement): void {
  const binding = _bindings.get(input.id);
  if (!binding) return;
  clearTimeout(binding.timer);
  if (!binding.delayMs || !input.value) binding.onQuery(input.value);
  else binding.timer = setTimeout(() => binding.onQuery(input.value), binding.delayMs);
}

/** Delegated on the document, so views can rebuild their markup. */
function listen(): void {
  _listening = true;
  document.addEventListener('input', (e) => apply(e.target as HTMLInputElement), true);
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest?.('[data-clear-search]');
    const input = button?.parentElement?.querySelector('input');
    if (!input) return;
    input.value = '';
    apply(input);
    input.focus();
  });
  // Captured, so the first Escape empties the box before a dialog can close.
  document.addEventListener(
    'keydown',
    (e) => {
      const input = e.target as HTMLInputElement;
      if (e.key !== 'Escape' || !_bindings.has(input.id) || !input.value) return;
      e.preventDefault();
      e.stopPropagation();
      input.value = '';
      apply(input);
    },
    true,
  );
}
