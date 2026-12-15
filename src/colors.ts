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

function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** The colour a new account or holding gets: of 24 candidates, the one furthest from every colour in use. */
export function nextColor(used: (string | undefined)[]): string {
  const taken = used.filter((c): c is string => /^#[0-9a-f]{6}$/i.test(c ?? '')).map(lab);
  let best = '';
  let bestGap = -1;
  for (let i = 0; i < 24; i++) {
    const color = seriesHex((255 + i * 137.508) % 360);
    const [l, a, b] = lab(color);
    const gap = Math.min(
      Infinity,
      ...taken.map(([tl, ta, tb]) => Math.hypot(l - tl, a - ta, b - tb)),
    );
    if (gap > bestGap) [best, bestGap] = [color, gap];
  }
  return best;
}
