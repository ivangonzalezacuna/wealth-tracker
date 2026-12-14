/** Colour literals needed in TypeScript (chart options and colour inputs cannot read CSS tokens). */
export const DEFAULT_ITEM_COLOR = '#888888';
export const ON_FILL_COLOR = '#fff';

/** OKLCH at a fixed lightness and chroma, readable on the light and the dark theme. */
function seriesHex(hue: number): string {
  const L = 0.62;
  const a = 0.13 * Math.cos((hue * Math.PI) / 180);
  const b = 0.13 * Math.sin((hue * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const channel = (v: number) => {
    const srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, srgb)) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${linear.map(channel).join('')}`;
}

/** The colour a new account or holding gets: the first golden-angle step no other item has. */
export function nextColor(used: (string | undefined)[]): string {
  const taken = new Set(used.map((c) => c?.toLowerCase()));
  let color: string;
  let i = 0;
  do {
    color = seriesHex((255 + i++ * 137.508) % 360);
  } while (taken.has(color) && i <= used.length);
  return color;
}
