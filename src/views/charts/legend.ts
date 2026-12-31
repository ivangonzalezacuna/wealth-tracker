import { t } from '../../i18n';
import type { ChartOption } from './core';
import { isHelperSeries } from './options';
import { chartPalette, type ChartTokens } from './theme';

interface LegendItem {
  name: string;
  color: string;
  kind: 'line' | 'dashed' | 'box';
}

interface SeriesLike {
  id?: string;
  name?: string;
  type?: string;
  color?: unknown;
  itemStyle?: { color?: unknown };
  lineStyle?: { color?: unknown; type?: unknown };
  data?: unknown[];
}

const colorOf = (c: unknown): string | null => (typeof c === 'string' && c ? c : null);

function swatchColor(s: SeriesLike, color: string): string {
  if (s.type !== 'bar') return color;
  const used = new Set(
    (s.data ?? []).map(
      (d) => colorOf((d as { itemStyle?: { color?: unknown } } | null)?.itemStyle?.color) ?? color,
    ),
  );
  const [first = color, second] = [...used].sort(
    (a, b) => Number(b === color) - Number(a === color),
  );
  return second ? `linear-gradient(135deg, ${first} 50%, ${second} 50%)` : first;
}

export function legendItems(option: ChartOption, t: ChartTokens): LegendItem[] {
  const palette = chartPalette(t);
  const raw = option.series;
  const series = (Array.isArray(raw) ? raw : raw ? [raw] : []) as SeriesLike[];
  const byName = new Map<string, LegendItem>();
  series.forEach((s, i) => {
    if (!s.name || byName.has(s.name) || isHelperSeries(s.id)) return;
    const line = s.type === 'line';
    const dash = s.lineStyle?.type;
    const color =
      colorOf(s.lineStyle?.color) ??
      colorOf(s.itemStyle?.color) ??
      colorOf(s.color) ??
      palette[i % palette.length];
    byName.set(s.name, {
      name: s.name,
      color: swatchColor(s, color),
      kind: line ? (dash != null && dash !== 'solid' ? 'dashed' : 'line') : 'box',
    });
  });
  const data = (option.legend as { data?: Array<string | { name?: string }> } | undefined)?.data;
  const names = data
    ? data.map((d) => (typeof d === 'string' ? d : (d.name ?? '')))
    : [...byName.keys()];
  return names.map((n) => byName.get(n)).filter((x): x is LegendItem => x != null);
}

interface LegendLayout {
  items: LegendItem[];
  top: number;
  right: number;
  onToggle: (name: string) => void;
  onHover: (name: string, on: boolean) => void;
}

export function renderLegend(
  host: HTMLElement,
  prev: HTMLElement | null,
  o: LegendLayout,
): HTMLElement {
  const el = prev?.parentElement === host ? prev : document.createElement('div');
  el.className = 'chart-legend';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', t.charts.series);
  el.style.top = `${o.top}px`;
  el.style.right = `${o.right}px`;
  el.replaceChildren(
    ...o.items.map((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chart-legend-item';
      btn.dataset.name = item.name;
      btn.title = item.name;
      btn.setAttribute('aria-pressed', 'true');
      const sw = document.createElement('span');
      sw.className = `chart-legend-swatch is-${item.kind}`;
      sw.style.setProperty('--swatch', item.color);
      const label = document.createElement('span');
      label.className = 'chart-legend-label';
      label.textContent = item.name;
      btn.append(sw, label);
      btn.addEventListener('click', () => o.onToggle(item.name));
      btn.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') o.onHover(item.name, true);
      });
      btn.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') o.onHover(item.name, false);
      });
      // A tap focuses the button too, and would leave the highlight on.
      btn.addEventListener('focus', () => {
        if (btn.matches(':focus-visible')) o.onHover(item.name, true);
      });
      btn.addEventListener('blur', () => o.onHover(item.name, false));
      return btn;
    }),
  );
  if (el.parentElement !== host) host.appendChild(el);
  return el;
}

export function syncLegend(el: HTMLElement, selected: Record<string, boolean>): void {
  for (const btn of el.querySelectorAll<HTMLButtonElement>('.chart-legend-item')) {
    btn.setAttribute('aria-pressed', String(selected[btn.dataset.name ?? ''] !== false));
  }
}
