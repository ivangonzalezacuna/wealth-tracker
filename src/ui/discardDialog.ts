import { t } from '../i18n';
import { confirmDialog } from './confirmDialog';

/** Asked before closing a form whose values were changed. */
export function confirmDiscard(): Promise<boolean> {
  return confirmDialog({
    title: t.common.discardChanges.title,
    body: t.common.discardChanges.body,
    confirmLabel: t.common.discardChanges.confirm,
    cancelLabel: t.common.discardChanges.keep,
    danger: true,
  });
}
