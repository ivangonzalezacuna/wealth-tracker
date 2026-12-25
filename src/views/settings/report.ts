import { t } from '../../i18n';
import { getAccounts, getHoldings, getCostBasisMethod, getSettings } from '../../store/config';
import { combinedCashAccount, SNAPSHOT_MAPPINGS_KEY } from '../../import/snapshotMapping';
import { loadTransactions, loadSnapshots } from '../../db';
import { showMsg } from '../../utils';
import { buildAnnualReport, renderAnnualReportHtml } from '../../model/annualReport';
import type { Transaction, Snapshot } from '../../types';
import { isBusy } from '../../sync/lock';
import {
  settingsCardHeader,
  clearInlineMsg,
  toastResult,
  errorText,
  SYNC_BUSY_TITLE,
} from './shared';

/**
 * Return the set of calendar years that have at least one snapshot or
 * transaction entry, sorted descending. Used to populate the year selector.
 */
export function _getEligibleYears(txs: Transaction[], snaps: Snapshot[]): number[] {
  const years = new Set<number>();
  for (const s of snaps) years.add(parseInt(s.date.substring(0, 4), 10));
  for (const tx of txs) years.add(parseInt(tx.date.substring(0, 4), 10));
  return Array.from(years).sort((a, b) => b - a);
}

export function renderReportCard(): string {
  return `
    <div class="card card-collapsible" id="settings-card-reports" data-card-key="reports">
      ${settingsCardHeader('reports', t.settings.report.title, t.settings.report.summary)}
      <div class="card-body">
        <p class="u-mb-4 note">${t.settings.report.intro}</p>
        <div class="form-group field-row">
          <label class="form-label" for="report-year-select">${t.settings.report.year}</label>
          <select id="report-year-select" class="form-input" disabled><option value="">${t.settings.report.loadingOption}</option></select>
        </div>
        <div class="form-actions">
          <button class="btn btn-outline btn-sm" id="btn-download-report" disabled>${t.settings.report.download}</button>
          <button class="btn btn-outline btn-sm" id="btn-retry-report" hidden>${t.settings.report.retry}</button>
          <span id="report-msg" class="form-msg" role="status"></span>
        </div>
      </div>
    </div>`;
}

/** Kept across Settings redraws. */
let selectedYear = '';

export function attachReportListeners(root: HTMLElement): void {
  let yearsLoaded = false;
  let loading: Promise<void> | undefined;
  const yearEl = root.querySelector<HTMLSelectElement>('#report-year-select');
  const btn = root.querySelector<HTMLButtonElement>('#btn-download-report');
  const retry = root.querySelector<HTMLButtonElement>('#btn-retry-report');
  const card = root.querySelector<HTMLElement>('#settings-card-reports');
  if (!yearEl || !btn || !retry || !card) return;

  const ensureYearsLoaded = (): Promise<void> => {
    if (loading) return loading;
    if (yearsLoaded) return Promise.resolve();
    retry.hidden = true;
    yearEl.disabled = true;
    btn.disabled = true;
    btn.dataset.reportReady = 'false';
    // Not showMsg: it repeats its text on the next frame, after a fast load has cleared it.
    root.querySelector('#report-msg')!.textContent = t.settings.report.loadingYears;
    loading = (async () => {
      try {
        const [txs, snaps] = await Promise.all([loadTransactions(), loadSnapshots()]);
        const years = _getEligibleYears(txs, snaps);
        yearsLoaded = true;
        if (!years.length) {
          yearEl.innerHTML = `<option value="">${t.settings.report.noYears}</option>`;
          showMsg('report-msg', t.settings.report.noData, false);
          return;
        }
        yearEl.innerHTML = years.map((year) => `<option value="${year}">${year}</option>`).join('');
        if (years.includes(Number(selectedYear))) yearEl.value = selectedYear;
        yearEl.disabled = false;
        btn.dataset.reportReady = 'true';
        btn.disabled = isBusy();
        if (isBusy()) btn.title = SYNC_BUSY_TITLE;
        clearInlineMsg('report-msg');
      } catch (error) {
        yearEl.innerHTML = `<option value="">${t.settings.report.unableToLoad}</option>`;
        retry.hidden = false;
        showMsg('report-msg', t.settings.report.yearsFailed((error as Error).message), false);
      } finally {
        loading = undefined;
      }
    })();
    return loading;
  };

  yearEl.addEventListener('change', () => (selectedYear = yearEl.value));

  card.querySelector('.js-card-toggle')?.addEventListener('click', () => {
    if (!card.classList.contains('collapsed')) void ensureYearsLoaded();
  });
  retry.addEventListener('click', () => void ensureYearsLoaded());
  if (!card.classList.contains('collapsed')) void ensureYearsLoaded();

  root.querySelector('#btn-download-report')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btn-download-report') as HTMLButtonElement;
    const yearEl = root.querySelector('#report-year-select') as HTMLSelectElement | null;
    try {
      btn.disabled = true;
      btn.textContent = t.settings.report.generating;

      // Ensure year options are loaded (covers keyboard-only or programmatic clicks).
      await ensureYearsLoaded();

      const year = yearEl && yearEl.value ? parseInt(yearEl.value, 10) : NaN;
      const [txs, snaps] = await Promise.all([loadTransactions(), loadSnapshots()]);

      // Revalidate: ensure the selected year still has real data.
      if (isNaN(year) || !_getEligibleYears(txs, snaps).includes(year)) {
        showMsg(
          'report-msg',
          isNaN(year) ? t.settings.report.noDataSelected : t.settings.report.noDataFor(year),
          false,
        );
        return;
      }

      const accounts = getAccounts();
      const holdings = getHoldings();
      const method = getCostBasisMethod();
      const report = buildAnnualReport(
        year,
        txs,
        snaps,
        holdings,
        accounts,
        method,
        combinedCashAccount(getSettings()[SNAPSHOT_MAPPINGS_KEY]),
      );
      const html = renderAnnualReportHtml(report, 'EUR');
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wealth-tracker-report-${year}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toastResult('report-msg', t.settings.report.downloaded(year), 'success');
    } catch (err) {
      toastResult('report-msg', t.settings.report.failed(errorText(err)), 'error');
    } finally {
      btn.disabled = isBusy() || btn.dataset.reportReady !== 'true';
      btn.textContent = t.settings.report.download;
    }
  });
}
