import { t } from '../../i18n';
import { esc, fmtMon } from '../../utils';
import { timeToMonth } from './format';

/** `_` ids are drawing helpers, hidden from legend, tooltip and table. */
export function isHelperSeries(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith('_');
}

type AxisParam = {
  marker?: unknown;
  seriesId?: string;
  seriesName?: string;
  value?: unknown;
  data?: unknown;
  axisValue?: unknown;
  axisValueLabel?: string;
  axisType?: string;
};

export function monthTimeAxis(extra: Record<string, unknown> = {}) {
  return {
    type: 'time' as const,
    boundaryGap: ['0%', '0%'] as [string, string],
    minInterval: 28 * 86_400_000,
    axisLabel: { formatter: { year: '{yyyy}', month: '{MMM}', day: '{MMM}' } },
    axisPointer: { label: { formatter: (p: { value: unknown }) => monthLabel(p.value) } },
    ...extra,
  };
}

function monthLabel(v: unknown): string {
  return typeof v === 'number' ? fmtMon(timeToMonth(v)) : String(v ?? '');
}

function rawValue(p: AxisParam): number {
  const v = Array.isArray(p.value) ? p.value[p.value.length - 1] : p.value;
  return v == null ? NaN : Number(v);
}

export function axisTooltip(opts: {
  value: (v: number, seriesName: string) => string;
  footer?: (values: number[]) => { label: string; value: string } | null;
  note?: (axisValue: unknown) => string | null | undefined;
  /** A quieter second line under one series' value. */
  sub?: (axisValue: unknown, seriesName: string) => string | null | undefined;
  lead?: string;
  sort?: (a: number, b: number) => number;
  title?: (axisLabel: string) => string;
  footnote?: (axisValue: unknown) => string | null | undefined;
  hint?: TooltipHint;
}) {
  return (raw: unknown): string => {
    const params = ((Array.isArray(raw) ? raw : [raw]) as AxisParam[]).filter(
      (p) => !isHelperSeries(p.seriesId),
    );
    if (!params.length) return '';
    const first = params[0];
    const title =
      first.axisType === 'xAxis.time' || typeof first.axisValue === 'number'
        ? monthLabel(first.axisValue)
        : esc((opts.title ?? String)(String(first.axisValueLabel ?? first.axisValue ?? '')));
    const shown = params.filter((p) => !Number.isNaN(rawValue(p)));
    const row = (p: AxisParam, cls = '', marker = p.marker) =>
      `<div class="ec-tt-row${cls}">${typeof marker === 'string' ? marker : ''}<span class="ec-tt-name">${esc(
        p.seriesName ?? '',
      )}</span><span class="ec-tt-val">${esc(opts.value(rawValue(p), p.seriesName ?? ''))}</span></div>`;
    const lead = shown.find((p) => p.seriesName === opts.lead);
    let rest = shown.filter((p) => p !== lead);
    const { sort } = opts;
    if (sort) {
      rest = rest.filter((p) => rawValue(p) !== 0).sort((a, b) => sort(rawValue(a), rawValue(b)));
    }
    const subLine = (p: AxisParam) => {
      const text = opts.sub?.(p.axisValue ?? first.axisValue, p.seriesName ?? '');
      return text ? `<div class="ec-tt-sub">${esc(text)}</div>` : '';
    };
    const rows = rest.map((p) => row(p) + subLine(p)).join('');
    const values = params.map(rawValue).filter((n) => !Number.isNaN(n));
    const f = values.length ? opts.footer?.(values) : null;
    const foot = f
      ? `<div class="ec-tt-row ec-tt-foot"><span class="ec-tt-name">${esc(f.label)}</span><span class="ec-tt-val">${esc(f.value)}</span></div>`
      : '';
    const noteText = opts.note?.(first.axisValue);
    const note = noteText
      ? `<div class="ec-tt-note${lead ? ' is-lead' : ''}">${esc(noteText)}</div>`
      : '';
    const footnoteText = opts.footnote?.(first.axisValue);
    const footnote = footnoteText ? `<div class="ec-tt-note">${esc(footnoteText)}</div>` : '';
    const body = lead ? `${row(lead, ' ec-tt-lead', '')}${note}${rows}` : `${rows}${foot}${note}`;
    return `<div class="ec-tt"><div class="ec-tt-title">${title}</div>${body}${footnote}${tooltipHint(shown.length ? opts.hint : undefined)}</div>`;
  };
}

type TooltipHint = string | { button: string };

export function tooltipHint(hint: TooltipHint | undefined): string {
  if (!hint) return '';
  if (typeof hint === 'string') return `<div class="ec-tt-hint">${esc(hint)}</div>`;
  return `<div class="ec-tt-hint"><button type="button" class="ec-tt-action" data-chart-drill>${esc(
    hint.button,
  )}<span aria-hidden="true"> ›</span></button></div>`;
}

export function drillHint(ctx: { touch: boolean }, action: string): TooltipHint {
  return ctx.touch
    ? { button: action.charAt(0).toUpperCase() + action.slice(1) }
    : t.charts.clickTo(action);
}
