/** Money fields read "12.345" as a grouped thousand. Shares, rates and percentages never group. */
export type NumberKind = 'money' | 'decimal';

export const UNCLEAR_NUMBER = 'Not clear. Use a comma only for cents, e.g. 1234,56.';

/** One to three digits, a separator and exactly three more: could be grouping or decimals. */
const LOOKS_GROUPED = /^[1-9]\d{0,2}[.,]\d{3}$/;

function grouped(text: string, separator: '.' | ',' | ' '): string | null {
  const [head, ...groups] = text.split(separator);
  const valid = /^[1-9]\d{0,2}$/.test(head) && groups.every((group) => /^\d{3}$/.test(group));
  return valid ? head + groups.join('') : null;
}

/** Reads a hand-typed number. Returns NaN when empty, malformed or ambiguous. */
export function parseNumberInput(raw: string, kind: NumberKind): number {
  const trimmed = raw.replace(/€/g, '').trim();
  const sign = /^[-−]/.test(trimmed) ? -1 : 1;
  let text = trimmed.replace(/^[+\-−]\s*/, '');
  if (!/^[\d.,\s]+$/.test(text) || !/\d/.test(text)) return NaN;

  const dot = text.lastIndexOf('.');
  const comma = text.lastIndexOf(',');
  let decimal: '.' | ',' | '' = '';
  if (dot >= 0 && comma >= 0) decimal = dot > comma ? '.' : ',';
  else if (comma >= 0) decimal = ',';
  else if (dot >= 0 && text.indexOf('.') === dot) decimal = '.';

  const single = dot < 0 || comma < 0;
  if (single && kind === 'money' && LOOKS_GROUPED.test(text)) {
    if (decimal === ',') return NaN;
    decimal = '';
  }

  // "13.0000" is a grouped amount with a digit added, not 13.
  if (kind === 'money' && /^[1-9]\d{0,2}\.\d{4,}$/.test(text)) return NaN;

  const parts = decimal ? text.split(decimal) : [text];
  if (parts.length > 2) return NaN;
  const [integer, fraction = ''] = parts;
  if (!/^\d*$/.test(fraction)) return NaN;

  text = integer;
  const separators = [...new Set(integer.match(/[.,\s]/g) ?? [])];
  if (separators.length > 1) return NaN;
  if (separators.length === 1) {
    const separator = /\s/.test(separators[0]) ? ' ' : (separators[0] as '.' | ',');
    const joined = grouped(integer.replace(/\s/g, ' '), separator);
    if (joined === null) return NaN;
    text = joined;
  }
  const value = Number(`${text || '0'}.${fraction || '0'}`);
  return Number.isFinite(value) ? sign * value : NaN;
}

/** Adds thousands dots to a plain "1234,5"; anything else is returned as it was typed. */
export function groupThousands(text: string): string {
  return text.replace(/^([-−+]?)([1-9]\d{3,})(?=(,\d*)?$)/, (_, sign: string, digits: string) => {
    return sign + digits.replace(/\B(?=(\d{3})+$)/g, '.');
  });
}

/** Equal for two spellings of one number ("0.2" and "0,20"), so only real edits count. */
export function numberKey(text: string, kind: NumberKind): string {
  const value = parseNumberInput(text, kind);
  return Number.isNaN(value) ? text.trim() : String(value);
}

/** Typed text in the app's spelling: decimal comma, money grouped, digits kept. */
export function tidyNumber(text: string, kind: NumberKind): string {
  const trimmed = text.trim();
  if (Number.isNaN(parseNumberInput(trimmed, kind))) return text;
  // "13.000" is thirteen thousand in a money field, and already in shape.
  if (kind === 'money' && LOOKS_GROUPED.test(trimmed.replace(/^[-−+]/, ''))) return trimmed;
  const comma = trimmed.replace(/^([-−+]?\d*)\.(\d+)$/, '$1,$2');
  return kind === 'money' ? groupThousands(comma) : comma;
}

/** Pre-fill text for a number input: decimal comma, money grouped, and reads back unchanged. */
export function formatNumberInput(value: number | undefined | null, kind: NumberKind): string {
  if (value == null || !Number.isFinite(value)) return '';
  let text = String(value);
  if (text.includes('e')) text = value.toFixed(10).replace(/\.?0+$/, '');
  text = text.replace('.', ',');
  if (kind !== 'money') return text;
  return groupThousands(LOOKS_GROUPED.test(text.replace('-', '')) ? `${text}0` : text);
}

export function numberError(raw: string): string {
  return /^[-+−]?[\d.,\s€]*\d[\d.,\s€]*$/.test(raw.trim())
    ? UNCLEAR_NUMBER
    : 'Enter a number, for example 1234,56.';
}

/** Message for a text field that holds a number, or '' when it is empty or acceptable. */
export function numberFieldError(
  raw: string,
  kind: NumberKind,
  min = -Infinity,
  max = Infinity,
): string {
  if (!raw.trim()) return '';
  const value = parseNumberInput(raw, kind);
  if (Number.isNaN(value)) return numberError(raw);
  if (value < min) return `Must be at least ${formatNumberInput(min, 'decimal')}.`;
  return value > max ? `Must be at most ${formatNumberInput(max, 'decimal')}.` : '';
}
