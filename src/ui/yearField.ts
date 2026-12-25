import { t } from '../i18n';
import { closeOnScroll, stackAboveLayer } from './popoverLayer';

const CALENDAR_ICON =
  '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M2.5 7h11M5.5 2v3M10.5 2v3"/></svg>';

/** Markup for a year text field with a calendar button on its right; bind it with `bindYearField`. */
export function yearFieldHtml(id: string, value: string, placeholder: string): string {
  return `<div class="year-field"><input type="text" inputmode="numeric" maxlength="4" id="${id}" class="form-input" value="${value}" placeholder="${placeholder}" autocomplete="off"><button type="button" class="year-field-btn" aria-label="${t.misc.pickYear}" aria-haspopup="true">${CALENDAR_ICON}</button></div>`;
}

const PAGE = 12;

/** Opens a grid of years from the calendar button; typing a year still works. */
export function bindYearField(input: HTMLInputElement, range: [number, number]): void {
  const button = input.parentElement!.querySelector<HTMLButtonElement>('.year-field-btn')!;
  let pop: HTMLElement | null = null;
  let stopScroll = (): void => undefined;
  let start = 0;

  const close = (): void => {
    pop?.remove();
    pop = null;
    stopScroll();
    document.removeEventListener('pointerdown', onOutside, true);
  };
  function onOutside(e: Event): void {
    if (pop && !pop.contains(e.target as Node) && !button.contains(e.target as Node)) close();
  }
  const render = (): void => {
    if (!pop) return;
    const selected = Number(input.value);
    const years = Array.from({ length: PAGE }, (_, i) => start + i).filter(
      (y) => y >= range[0] && y <= range[1],
    );
    pop.innerHTML = `<div class="year-grid-head">
        <button type="button" class="btn btn-ghost btn-sm" data-page="-1" aria-label="${t.dialogs.earlierYears}" ${start <= range[0] ? 'disabled' : ''}>‹</button>
        <strong>${years[0]} – ${years[years.length - 1]}</strong>
        <button type="button" class="btn btn-ghost btn-sm" data-page="1" aria-label="${t.dialogs.laterYears}" ${start + PAGE > range[1] ? 'disabled' : ''}>›</button>
      </div>
      <div class="year-grid">${years
        .map(
          (y) =>
            `<button type="button" class="month-cell is-logged" data-year="${y}" aria-pressed="${y === selected}">${y}</button>`,
        )
        .join('')}</div>`;
  };
  const open = (): void => {
    if (pop) return close();
    const current = Number(input.value);
    const base = current >= range[0] && current <= range[1] ? current : new Date().getFullYear();
    start = Math.max(range[0], base - ((base - range[0]) % PAGE));
    pop = document.createElement('div');
    pop.className = 'year-grid-pop';
    document.body.appendChild(pop);
    stackAboveLayer(button, pop);
    const rect = input.parentElement!.getBoundingClientRect();
    pop.style.left = `${rect.left}px`;
    pop.style.top = `${rect.bottom + 4}px`;
    render();
    pop.addEventListener('click', (e) => {
      const target = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!target) return;
      if (target.dataset.page) {
        start += Number(target.dataset.page) * PAGE;
        render();
      } else if (target.dataset.year) {
        input.value = target.dataset.year;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        close();
        input.focus();
      }
    });
    stopScroll = closeOnScroll(close);
    document.addEventListener('pointerdown', onOutside, true);
  };
  button.addEventListener('click', open);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pop) {
      e.stopPropagation();
      close();
    }
  });
}
