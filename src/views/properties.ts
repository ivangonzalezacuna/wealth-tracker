import { t } from '../i18n';
import { getSettings } from '../store/config';
import {
  estimateMortgagePayoff,
  parseProperties,
  PROPERTIES_KEY,
  propertyEquity,
  totalPropertyEquity,
  type Property,
} from '../model/properties';
import { esc, fmtDay, fmtEur, fmtEur2, fmtMon } from '../utils';

function propertyRows(properties: Property[]): string {
  return properties
    .map((property) => {
      const equity = propertyEquity(property);
      const payoff =
        property.mortgageTerms && property.debt && property.debtDate
          ? estimateMortgagePayoff(property.debt, property.debtDate, property.mortgageTerms)
          : null;
      return `<article class="property-item">
      <div class="property-heading"><h3 class="property-title">${esc(property.label)}</h3><span class="property-meta">${esc(t.property.uses[property.use])} · ${t.property.owned(property.share.toLocaleString('de-DE', { maximumFractionDigits: 4 }))}</span></div>
      <div class="row"><span class="row-label">${t.property.shareValue}</span><span class="row-val">${fmtEur2((property.value * property.share) / 100)}</span></div>
      <div class="row"><span class="row-label">${t.property.mortgage}</span><span class="row-val">${property.mortgage === 'unknown' ? t.property.notKnown : fmtEur2(property.debt ?? 0)}</span></div>
      <div class="row property-equity"><span class="row-label">${t.property.equity}</span><span class="row-val ${equity !== null && equity < 0 ? 'neg' : ''}">${equity === null ? t.property.notCalculated : fmtEur2(equity)}</span></div>
      ${equity !== null && equity < 0 ? `<p class="property-meta">${t.property.exceeds}</p>` : ''}
      <p class="property-meta">${t.property.whole(fmtEur(property.value), esc(fmtDay(property.valueDate)))}${property.mortgage === 'known' ? ` · ${t.property.mortgageAsOf(esc(fmtDay(property.debtDate!)))}` : ''}</p>
      ${payoff ? `<p class="property-meta">${'month' in payoff ? t.property.payoff(fmtMon(payoff.month)) : t.property.noPayoff}</p>` : ''}
    </article>`;
    })
    .join('');
}

export function renderPropertyOverview(): void {
  const host = document.getElementById('nw-properties');
  if (!host) return;
  const open = host.querySelector('details')?.open ?? false;
  try {
    const properties = parseProperties(getSettings()[PROPERTIES_KEY]);
    host.hidden = properties.length === 0;
    if (!properties.length) {
      host.innerHTML = '';
      return;
    }
    const total = totalPropertyEquity(properties);
    host.innerHTML = `<details class="card card-collapsible property-overview" ${open ? 'open' : ''}>
      <summary class="card-header"><span class="settings-card-label"><span class="card-title">${t.property.overviewCount(properties.length)}</span><span class="settings-card-summary ${total !== null && total < 0 ? 'neg' : ''}">${total === null ? t.property.missing : t.property.equityAmount(fmtEur2(total))}</span></span><span class="card-chevron" aria-hidden="true"></span><span class="property-glance">${properties
        .map((p) => {
          const equity = propertyEquity(p);
          return `<span class="property-glance-row"><span>${esc(p.label)}</span><span>${equity === null ? '-' : fmtEur2(equity)}</span></span>`;
        })
        .join('')}</span></summary>
      <div class="card-body">
      ${propertyRows(properties)}
      <p class="property-meta">${t.property.informational}</p>
      </div>
    </details>`;
  } catch (error) {
    host.hidden = false;
    host.innerHTML = `<div class="card"><h3 class="card-title">${t.property.overview}</h3><p class="form-msg error" role="alert">${esc(error instanceof Error ? error.message : String(error))}</p><p class="note">${t.property.unchanged}</p></div>`;
  }
}
