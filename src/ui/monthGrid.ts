import { t } from '../i18n';
import { shortMonths } from '../dateFormat';
import { esc, fmtMon } from '../utils';

export interface MonthGridField {
  input: HTMLInputElement;
  label: string;
  allowed(month: string): boolean;
  /** Picking the selected month again clears it. */
  optional?: boolean;
}

/** One year of month cells writing into hidden inputs; several fields share the grid. */
export function monthGrid(host: HTMLElement, fields: MonthGridField[], years: [number, number]) {
  let active = fields[0];
  let year = 0;
  const showYearOf = (value: string) => {
    year = Math.min(years[1], Math.max(years[0], Number(value.slice(0, 4)) || years[1]));
  };

  const render = (focus?: string) => {
    const tabs = fields
      .map(
        (field, i) =>
          `<button type="button" class="btn btn-sm ${field === active ? 'btn-primary' : 'btn-outline'}" data-field="${i}" aria-pressed="${field === active}"><span>${esc(field.label)}</span><strong>${field.input.value ? fmtMon(field.input.value) : 'None'}</strong></button>`,
      )
      .join('');
    const cells = shortMonths()
      .map((name, i) => {
        const month = `${year}-${String(i + 1).padStart(2, '0')}`;
        const enabled = active.allowed(month);
        return `<button type="button" class="month-cell ${enabled ? 'is-logged' : 'is-inactive'}" data-month="${month}" aria-label="${fmtMon(month)}" aria-pressed="${month === active.input.value}" ${enabled ? '' : 'disabled'}>${name}</button>`;
      })
      .join('');
    host.innerHTML = `${
      fields.length > 1
        ? `<div class="month-grid-fields">${tabs}</div>`
        : `<div class="form-label">${esc(active.label)}</div>`
    }
      <div class="month-strip-head">
        <button type="button" class="btn btn-ghost btn-sm month-strip-nav" data-year="-1" aria-label="${t.dialogs.previousYear}" ${year <= years[0] ? 'disabled' : ''}>‹</button>
        <span class="month-strip-year">${year}</span>
        <button type="button" class="btn btn-ghost btn-sm month-strip-nav" data-year="1" aria-label="${t.dialogs.nextYear}" ${year >= years[1] ? 'disabled' : ''}>›</button>
      </div>
      <div class="month-strip-grid" role="group" aria-label="${esc(active.label)}">${cells}</div>`;
    if (focus) host.querySelector<HTMLElement>(focus)?.focus();
  };

  host.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    const { field, year: step, month } = button.dataset;
    if (field) {
      active = fields[Number(field)];
      showYearOf(active.input.value);
      render(`[data-field="${field}"]`);
    } else if (step) {
      year += Number(step);
      render(`[data-year="${step}"]:not(:disabled)`);
    } else if (month) {
      active.input.value = active.optional && active.input.value === month ? '' : month;
      render(`[data-month="${month}"]`);
      active.input.dispatchEvent(new Event('input'));
    }
  });
  for (const field of fields)
    field.input.addEventListener('input', () => {
      if (field !== active) return;
      showYearOf(field.input.value);
      if (!host.contains(document.activeElement)) render();
    });
  showYearOf(active.input.value);
  render();
}
