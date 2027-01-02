import { t } from '../../i18n';
import { exportBackup } from '../../app/bridge';
import { checkForUpdate } from '../../app/pwaUpdate';
import { isConfigLoaded } from '../../store/config';
import { choiceDialog } from '../../ui/confirmDialog';
import { notify } from '../../ui/toast';
import { restoreFromFile } from './backup';

export async function openNewerDrive(): Promise<void> {
  const s = t.settings.newerDrive;
  const update = await choiceDialog({
    title: s.title,
    body: s.body,
    confirmLabel: s.update,
    cancelLabel: s.replace,
    onExport: isConfigLoaded() ? exportBackup : undefined,
  });
  if (update === null) return;
  if (update) {
    if (!(await checkForUpdate())) notify(s.noUpdate);
    return;
  }
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'application/json';
  picker.addEventListener('change', () => void restoreFromFile(picker.files![0]!));
  picker.click();
}
