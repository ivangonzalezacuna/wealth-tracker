import { t } from '../i18n';
import { esc } from '../utils';
import { chipButtonsHtml } from './filterBar';

interface DialogTab {
  value: string;
  label: string;
}

export function dialogHeaderHtml(o: {
  titleId: string;
  title: string;
  subtitle?: string;
  aside?: string;
}): string {
  return `<div class="dialog-header dialog-header-split">
    <div class="dialog-heading">
      <div class="dialog-title" id="${esc(o.titleId)}">${esc(o.title)}</div>
      ${o.subtitle !== undefined ? `<div class="dialog-subtitle">${esc(o.subtitle)}</div>` : ''}
    </div>${o.aside ?? ''}</div>`;
}

export function statusBadgeHtml(on: boolean, labels: [string, string], title: string): string {
  return `<button type="button" class="badge dialog-status ${on ? 'b-active' : 'b-closed'}" data-status-badge title="${esc(title)}">${esc(on ? labels[0] : labels[1])}</button>`;
}

export function bindStatusBadge(
  overlay: HTMLElement,
  labels: [string, string],
  onToggle: (on: boolean) => void,
  initial: boolean,
): void {
  const badge = overlay.querySelector<HTMLElement>('[data-status-badge]');
  if (!badge) return;
  let on = initial;
  badge.addEventListener('click', () => {
    on = !on;
    badge.className = `badge dialog-status ${on ? 'b-active' : 'b-closed'}`;
    badge.textContent = on ? labels[0] : labels[1];
    onToggle(on);
  });
}

export function dialogTabsHtml(tabs: DialogTab[], active: string): string {
  return `<div class="range-toggle segmented dialog-tabs" role="tablist" aria-label="${t.dialogs.sections}">${chipButtonsHtml(
    { attr: 'dtab', chips: tabs, value: active },
  ).replaceAll('aria-pressed', 'role="tab" aria-selected')}</div>`;
}

export function bindDialogTabs(overlay: HTMLElement): void {
  const tabs = [...overlay.querySelectorAll<HTMLElement>('[data-dtab]')];
  const show = (name: string): void => {
    for (const tab of tabs) {
      const on = tab.dataset.dtab === name;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', String(on));
    }
    overlay.querySelectorAll<HTMLElement>('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== name;
    });
  };
  for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.dtab!));
  overlay.addEventListener('focusin', (e) => {
    const panel = (e.target as HTMLElement).closest<HTMLElement>('[data-panel]');
    if (panel?.hidden) show(panel.dataset.panel!);
  });
}

/** `valueHtml` must already be escaped. */
export function detailFieldHtml(
  label: string,
  valueHtml: string,
  { tone = '', wide = false } = {},
): string {
  return `<div${wide ? ' class="snap-detail-note"' : ''}><span class="hold-detail-label">${label}</span><span class="hold-detail-value${tone ? ` ${tone}` : ''}">${valueHtml}</span></div>`;
}

export interface SummaryItem {
  name: string;
  detail?: string;
  value: string;
}

export function summaryListHtml(items: SummaryItem[], more?: string): string {
  const rows = items
    .map(({ name, detail, value }) => {
      const extra = detail ? ` <span class="review-detail">${esc(detail)}</span>` : '';
      return `<div class="review-row"><div class="review-change"><div class="review-name">${esc(name)}${extra}</div><div class="review-change-values"><b><span class="review-text">${esc(value)}</span></b></div></div></div>`;
    })
    .join('');
  return `<div>${rows}</div>${more ? `<p class="note">${esc(more)}</p>` : ''}`;
}

export function currencyUnit(currency: string): string {
  if (!/^[A-Z]{3}$/i.test(currency)) return currency;
  const parts = new Intl.NumberFormat('de-DE', { style: 'currency', currency }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')!.value;
}

export function suffixed(inputHtml: string, unit: string, unitId?: string): string {
  return `<div class="input-suffix">${inputHtml}<span class="input-unit"${unitId ? ` id="${unitId}"` : ''} aria-hidden="true">${esc(unit)}</span></div>`;
}
