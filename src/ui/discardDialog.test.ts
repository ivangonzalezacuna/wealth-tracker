// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDialogController, openDialogShell } from './modalShell';

describe('closing a form with changed values', () => {
  const dialog = createDialogController<null>(null);
  afterEach(() => dialog.dismiss(null));

  function open(answer: boolean) {
    const overlay = document.createElement('div');
    overlay.innerHTML =
      '<div class="dialog-card"><input id="f" value="1"><button class="js-cancel"></button></div>';
    const onCancel = vi.fn();
    const confirmDiscard = vi.fn(() => Promise.resolve(answer));
    openDialogShell(dialog, {
      overlay,
      onDismiss: onCancel,
      onCancel,
      cancelSelector: '.js-cancel',
      confirmDiscard,
    });
    const input = overlay.querySelector('input')!;
    const cancel = overlay.querySelector<HTMLElement>('.js-cancel')!;
    input.dispatchEvent(new Event('pointerdown'));
    return { input, cancel, onCancel, confirmDiscard };
  }

  it('closes at once when nothing changed', () => {
    const { cancel, onCancel, confirmDiscard } = open(false);
    cancel.click();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(confirmDiscard).not.toHaveBeenCalled();
  });

  it.each([true, false])('asks first and closes only when discarded: %s', async (answer) => {
    const { input, cancel, onCancel, confirmDiscard } = open(answer);
    input.value = '2';
    cancel.click();
    await Promise.resolve();
    expect(confirmDiscard).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledTimes(answer ? 1 : 0);
  });
});
