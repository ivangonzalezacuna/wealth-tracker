import { t } from './i18n';
import { getACCTS } from './store/config';
import { DEFAULT_ITEM_COLOR } from './colors';
import { readSeriesPalette } from './theme';
import { APP_CURRENCY } from './fx';
import type { Snapshot } from './types';
export { formatMonth as fmtMon, formatDay as fmtDay } from './dateFormat';

export function snapTotal(
  s: Snapshot,
  accts: Array<{ key?: string; id?: string }> = getACCTS(),
): number {
  return accts.reduce((sum: number, a) => {
    const k = a.key ?? a.id ?? '';
    if (!k) console.warn('[snapTotal] account with no key or id will be skipped');
    return sum + (Number(s[k]) || 0);
  }, 0);
}

/** Two decimals in an account's own currency. */
export function fmtMoney2(n: number, currency: string): string {
  const value = Math.abs(n) < 0.005 ? 0 : n;
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(value);
}

// Building a formatter is slow and lists format thousands of amounts.
const _eurFormats: Intl.NumberFormat[] = [];

export function fmt(n: number, d = 0): string {
  const v = Number(n);
  if (!isFinite(v)) return '–';
  return (_eurFormats[d] ??= new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: APP_CURRENCY,
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  })).format(v);
}

/** Whole-euro display (no decimals). */
export const fmtEur = (n: number) => fmt(n);
/** Euro display with cents (2 decimals). */
export const fmtEur2 = (n: number) => fmt(Math.abs(n) < 0.005 ? 0 : n, 2);

/** Format with U+2212 minus for negatives; no sign for positive/zero. */
export function fmtEurNeg(n: number, d = 0): string {
  return n < 0 ? '\u2212' + fmt(Math.abs(n), d) : fmt(n, d);
}

/** Percent format with U+2212 minus for negatives. */
export function fmtPctNeg(n: number, d = 1): string {
  const abs = Math.abs(n).toLocaleString('de-DE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: d,
  });
  return n < 0 ? '\u2212' + abs + '%' : abs + '%';
}

/** Full signed display: '+' for positive, U+2212 for negative, '' for zero. */
export function fmtEurSigned(n: number, d = 0): string {
  const sign = n > 0 ? '+' : n < 0 ? '\u2212' : '';
  return sign + fmt(Math.abs(n), d);
}

/** Percent format with explicit +/- signs. */
export function fmtPctSigned(n: number, d = 1): string {
  const sign = n > 0 ? '+' : n < 0 ? '\u2212' : '';
  const abs = Math.abs(n).toLocaleString('de-DE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: d,
  });
  return sign + abs + '%';
}

/** de-DE with exactly `decimals` decimals. */
export const fmtFixed = (n: number, decimals: number): string =>
  n.toLocaleString('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

/** Unsigned percentage. One decimal only when needed; `decimals` is 2 for fixed or 'auto' for minimal. */
export function fmtPctVal(n: number, decimals: 1 | 2 | 'auto' = 1): string {
  const digits = decimals === 1 ? 1 : 2;
  // `|| 0` keeps a tiny negative from showing as -0%.
  const rounded = Math.round(n * 10 ** digits) / 10 ** digits || 0;
  const min = decimals === 2 ? 2 : 0;
  return (
    rounded.toLocaleString('de-DE', { minimumFractionDigits: min, maximumFractionDigits: digits }) +
    '%'
  );
}

/** Share count, de-DE, up to 4 decimals. Non-finite shows an en dash; tiny amounts show `<0,0001`. Display only. */
export function fmtShares(n: number): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return '\u2013';
  const opts = { minimumFractionDigits: 0, maximumFractionDigits: 4 };
  const out = v.toLocaleString('de-DE', opts);
  if (v !== 0 && Number(out.replace(/\./g, '').replace(',', '.')) === 0) {
    return `${v < 0 ? '-' : ''}<0,0001`;
  }
  return out;
}

/** Today as YYYY-MM-DD in local time. */
export function localToday(): string {
  return `${currentMonth()}-${String(new Date().getDate()).padStart(2, '0')}`;
}

/** Current month as 'YYYY-MM' (local time) - the max allowed snapshot month. */
export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

let _pendingMsg: { id: string; text: string; ok: boolean } | null = null;
let _pendingMsgTimer: ReturnType<typeof setTimeout> | null = null;

function _writeMsg(elId: string, text: string, ok: boolean): void {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.classList.remove('msg-ok', 'msg-err');
  el.classList.add(ok ? 'msg-ok' : 'msg-err');
  if (ok)
    setTimeout(() => {
      if (el.textContent === text) el.textContent = '';
    }, 3500);
}

export function showMsg(elId: string, text: string, ok: boolean): void {
  _writeMsg(elId, text, ok);
  requestAnimationFrame(() => _writeMsg(elId, text, ok));
  if (_pendingMsgTimer) clearTimeout(_pendingMsgTimer);
  _pendingMsg = { id: elId, text, ok };
  _pendingMsgTimer = setTimeout(() => {
    _pendingMsg = null;
  }, 5000);
}

/** Re-injects the still-active terminal message ("Saved"/"Removed"/an error),
 *  if any, into its target element. Needed for a genuine full DOM rebuild;
 *  a scoped, data-only refresh never touches a message span at all, so it
 *  does not need this; call it defensively anyway since it is a cheap no-op. */
export function reinjectPendingMsg(): void {
  if (!_pendingMsg) return;
  const el = document.getElementById(_pendingMsg.id);
  if (el) {
    el.textContent = _pendingMsg.text;
    el.classList.remove('msg-ok', 'msg-err');
    el.classList.add(_pendingMsg.ok ? 'msg-ok' : 'msg-err');
  }
}

/**
 * Disables a button and swaps its label for progress text while `action` runs, then restores it,
 * even on throw. `keepDisabledOnSuccess` is for deletes, whose success removes the button.
 */
export async function withButtonGuard<T>(
  btn: HTMLButtonElement | HTMLInputElement,
  action: () => Promise<T>,
  opts: { busyText?: string; keepDisabledOnSuccess?: boolean } = {},
): Promise<T> {
  const original = [...btn.childNodes];
  btn.disabled = true;
  if (opts.busyText) btn.textContent = opts.busyText;
  try {
    const result = await action();
    if (!opts.keepDisabledOnSuccess) {
      btn.disabled = false;
      if (opts.busyText) btn.replaceChildren(...original);
    }
    return result;
  } catch (err) {
    btn.disabled = false;
    if (opts.busyText) btn.replaceChildren(...original);
    throw err;
  }
}

/** Escape HTML special characters to prevent XSS via innerHTML. */
export function esc(s: string | null | undefined): string {
  if (!s) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Sanitize a CSS color value - only allow safe patterns. */
export function safeColor(c: string | null | undefined): string {
  if (!c) return DEFAULT_ITEM_COLOR;
  const s = String(c).trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
  if (/^(rgb|hsl)a?\([0-9,.\s%]+\)$/.test(s)) return s;
  if (/^[a-zA-Z]{1,20}$/.test(s)) return s;
  return DEFAULT_ITEM_COLOR;
}

/** One `.kpi` tile. `value` and `sub` must arrive formatted and escaped; this only builds markup. */
export function kpiTile(opts: {
  label: string;
  value: string;
  valueClass?: string;
  sub?: string;
  lead?: boolean;
}): string {
  const cls = opts.valueClass ? ` ${opts.valueClass}` : '';
  const sub = opts.sub ? `<div class="kpi-sub">${opts.sub}</div>` : '';
  // Separate any trailing info-tip span from the label text so the label layout
  // can use flexbox without the badge ever wrapping to a new line.
  const tipIdx = opts.label.indexOf('<span class="info-tip"');
  const labelHtml =
    tipIdx >= 0
      ? `<span class="kpi-label-text">${opts.label.slice(0, tipIdx)}</span>${opts.label.slice(tipIdx)}`
      : `<span class="kpi-label-text">${opts.label}</span>`;
  return `<div class="kpi${opts.lead ? ' kpi-lead' : ''}"><div class="kpi-label">${labelHtml}</div><div class="kpi-val${cls}">${opts.value}</div>${sub}</div>`;
}

/** Compact receipt-style KPI group. The last item is the result unless `result: false`. */
export function kpiGroup(
  title: string,
  items: Array<{ label: string; value: string; valueClass?: string; sub?: string }>,
  opts: { result?: boolean } = {},
): string {
  const emphasiseLast = opts.result ?? true;
  const rows = items
    .map(
      (it, i) =>
        `<div class="row kpi-group-row${emphasiseLast && i === items.length - 1 ? ' kpi-group-result' : ''}"><div class="row-label"><span class="kpi-group-label">${it.label}</span>${it.sub ? `<span class="kpi-group-sub">${it.sub}</span>` : ''}</div><div class="row-val${it.valueClass ? ` ${it.valueClass}` : ''}">${it.value}</div></div>`,
    )
    .join('');
  return `<div class="kpi-group"><div class="kpi-group-title">${title}</div>${rows}</div>`;
}

/** A holding's chosen colour, or a distinct palette colour while it still has the grey default. */
export function holdingColor(color: string | undefined, index: number): string {
  if (color && color.toLowerCase() !== DEFAULT_ITEM_COLOR) return color;
  const palette = readSeriesPalette();
  return palette[index % palette.length];
}

/** A one-line note that is only there when it has something to say. */
export function showNote(id: string, text: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

export const OVERDRAWN_BADGE = `<span class="badge b-overdrawn">${t.common.overdrawn}</span>`;

/** "2 months have no snapshot (Aug to Oct 2025), so the line skips them. Add them in Log data, under Snapshots." */
export function missingMonthsNote(count: number, names: string, effect: string): string {
  const [verb, them] = count === 1 ? ['has', 'it'] : ['have', 'them'];
  return `${plural(count, 'month')} ${verb} no snapshot${names}, so ${effect.replace('{them}', them)}. Add ${them} in Log data, under Snapshots.`;
}

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString('de-DE')} ${n === 1 ? one : many}`;
