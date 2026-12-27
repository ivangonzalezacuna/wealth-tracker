import { esc } from '../../utils';
import { t } from '../../i18n';
import { deleteAllData, exportBackup } from '../../app/bridge';
import { confirmDialog } from '../../ui/confirmDialog';
import { deleteAllDialog } from '../../ui/deleteAllDialog';
import { getAccounts, getHoldings, getSettings } from '../../store/config';
import { loadSnapshots, loadTransactions } from '../../db';
import { summarizeData } from '../../backup/exportImport';
import { notify } from '../../ui/toast';
import { navHash } from '../../nav';
import { settingsCardHeader, toastResult, errorText, withCardGuard } from './shared';

export function renderResetCard(): string {
  return `
    <div class="card card-collapsible" id="settings-card-reset" data-card-key="reset">
      ${settingsCardHeader('reset', esc(t.settings.reset.title), t.settings.reset.summary)}
      <div class="card-body">
        <p class="note u-mb-4">${t.settings.reset.intro}</p>
        <p class="note js-offline-note" hidden>${t.settings.offline}</p>
        <div class="form-actions">
          <button class="btn btn-danger btn-sm" id="btn-delete-all" data-needs-online>${t.settings.reset.action}</button>
          <span id="reset-msg" class="form-msg"></span>
        </div>
      </div>
    </div>`;
}

export function attachResetListeners(root: HTMLElement): void {
  const btn = root.querySelector<HTMLButtonElement>('#btn-delete-all');
  btn?.addEventListener('click', async () => {
    try {
      const summary = summarizeData({
        accounts: getAccounts(),
        holdings: getHoldings(),
        settings: getSettings(),
        snapshots: await loadSnapshots(),
        transactions: await loadTransactions(),
      });
      if (!(await deleteAllDialog({ summary, onExport: exportBackup }))) return;
      const sure = await confirmDialog({
        title: t.dialogs.deleteAll.sureTitle,
        body: t.dialogs.deleteAll.sureBody(summary),
        confirmLabel: t.dialogs.deleteAll.sureConfirm,
        danger: true,
      });
      if (!sure) return;
      const done = await withCardGuard('reset', btn, () => deleteAllData(), {
        busyText: t.settings.reset.deleting,
      });
      if (!done) {
        toastResult('reset-msg', t.settings.backup.busy, 'error');
        return;
      }
      location.hash = navHash('networth');
      notify(t.settings.reset.done, { variant: 'success', source: 'sync' });
    } catch (err) {
      toastResult('reset-msg', t.settings.reset.failed(errorText(err)), 'error');
    }
  });
}
