import { t } from '../i18n';
/** Building blocks shared by the add/edit dialogs: tabs, header with status badge, unit suffix. */
import { esc } from '../utils';
import { chipButtonsHtml } from './filterBar';

interface DialogTab {
  value: string;
  label: string;
}

/** Title, a muted subtitle and an optional status badge at the top right. */
export function dialogHeaderHtml(o: {
  titleId: string;
  title: string;
  subtitle?: string;
  /** Extra markup shown beside the title, e.g. a badge button. */
  aside?: string;
}): string {
  return `<div class="dialog-header dialog-header-split">
    <div class="dialog-heading">
      <div class="dialog-title" id="${esc(o.titleId)}">${esc(o.title)}</div>
      ${o.subtitle !== undefined ? `<div class="dialog-subtitle">${esc(o.subtitle)}</div>` : ''}
    </div>${o.aside ?? ''}</div>`;
}

/** A clickable status badge; `data-status-badge` marks it for `bindStatusBadge`. */
export function statusBadgeHtml(on: boolean, labels: [string, string], title: string): string {
  return `<button type="button" class="badge dialog-status ${on ? 'b-active' : 'b-closed'}" data-status-badge title="${esc(title)}">${esc(on ? labels[0] : labels[1])}</button>`;
}

/** Flips the badge between its two labels on click and reports the new state. */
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

/** Segmented tabs above the fields; pair with `.dialog-panel[data-panel]` blocks. */
export function dialogTabsHtml(tabs: DialogTab[], active: string): string {
  return `<div class="range-toggle segmented dialog-tabs" role="tablist" aria-label="${t.dialogs.sections}">${chipButtonsHtml(
    { attr: 'dtab', chips: tabs, value: active },
  ).replaceAll('aria-pressed', 'role="tab" aria-selected')}</div>`;
}

/** Switches panels on tab clicks, and to the panel of a field that fails validation. */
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
  // The shell focuses the first invalid field; make sure its panel is the visible one.
  overlay.addEventListener('focusin', (e) => {
    const panel = (e.target as HTMLElement).closest<HTMLElement>('[data-panel]');
    if (panel?.hidden) show(panel.dataset.panel!);
  });
}

/** The unit shown in an amount field, as `fmtMoney2` prints it: `€`, `$`, `CHF`. */
export function currencyUnit(currency: string): string {
  // Stored data can hold a code Intl rejects: show it as it is.
  if (!/^[A-Z]{3}$/i.test(currency)) return currency;
  const parts = new Intl.NumberFormat('de-DE', { style: 'currency', currency }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')!.value;
}

/** Wraps an input so a unit (`€`, `%`, `%/yr`) sits inside it on the right. */
export function suffixed(inputHtml: string, unit: string, unitId?: string): string {
  return `<div class="input-suffix">${inputHtml}<span class="input-unit"${unitId ? ` id="${unitId}"` : ''} aria-hidden="true">${esc(unit)}</span></div>`;
}
