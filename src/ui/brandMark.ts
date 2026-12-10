/**
 * Wealth Tracker symbol, direction A1 "Soft Tonal" (docs/design/brand/final/logo-a1-soft-tonal.svg).
 * Geometry is the approved A1 artwork. Fills come from the --logo-1, --logo-2 and --logo-gold
 * tokens so the same markup works on light and dark surfaces; the tonal pair is intentionally close.
 */
const PATHS: readonly [string, string][] = [
  ['a', 'M79 123L86 123L96.1 108.5L30.2 16.1L2 15Z'],
  ['b', 'M109 90L89 60L83 59L54 17L30.2 16.1L96.1 108.5Z'],
  ['a', 'M101 22L91 40L117 77L128 64L169 122L185 122.8L108.8 16L99 16Z'],
  ['b', 'M189 123L204 103L147 20L142 16L108.8 16L185 122.8Z'],
  ['a', 'M204 46L193 60L192 65L211 92L227.5 69L211.1 46Z'],
  ['b', 'M211.1 46L227.5 69L244 46Z'],
  ['g', 'M184 33L260 33L284 2L210 2L204 7Z'],
];

/** Inline SVG. Decorative by default; pass a label when the mark is the only name of its control. */
export function brandMarkSvg(opts: { className?: string; label?: string } = {}): string {
  const cls = `brand-mark${opts.className ? ` ${opts.className}` : ''}`;
  const a11y = opts.label ? `role="img" aria-label="${opts.label}"` : 'aria-hidden="true"';
  const body = PATHS.map(([k, d]) => `<path class="bm-${k}" d="${d}"/>`).join('');
  return `<svg class="${cls}" viewBox="0 0 286 125" focusable="false" ${a11y}>${body}</svg>`;
}
