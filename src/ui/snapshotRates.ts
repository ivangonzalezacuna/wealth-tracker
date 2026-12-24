import { t } from '../i18n';
/** The month-end rates, folded, as the snapshot editor and its Review step show them. */
import { ROW_DISCLOSURE_ICON } from '../views/icons';
import { esc, fmtDay, fmtFixed } from '../utils';

/** Small rates are quoted per 100, so they keep their digits. */
function rateRow([currency, rate]: [string, number]): string {
  const per = rate < 0.1 ? 100 : 1;
  return `<span class="snapd-rate"><span>${per} ${esc(currency)}</span><span>${fmtFixed(rate * per, 4)} €</span></span>`;
}

export function ratesHtml(rates: Record<string, number>, month: string): string {
  const entries = Object.entries(rates).sort(([a], [b]) => a.localeCompare(b));
  // A month still being typed has no rates to date.
  if (!entries.length || !/^\d{4}-\d{2}$/.test(month)) return '';
  const end = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  return `<details class="hold-detail-accounts snapd-rates"><summary>${ROW_DISCLOSURE_ICON}${t.editor.monthEndRates(esc(fmtDay(`${month}-${end}`)))}</summary><div class="note">${entries.map(rateRow).join('')}</div></details>`;
}
