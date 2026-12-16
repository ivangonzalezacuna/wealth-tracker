import { confirmDialog } from './confirmDialog';

/** Asked before closing a form whose values were changed. */
export function confirmDiscard(): Promise<boolean> {
  return confirmDialog({
    title: 'Discard changes?',
    body: 'What you entered has not been saved.',
    confirmLabel: 'Discard',
    cancelLabel: 'Keep editing',
    danger: true,
  });
}
