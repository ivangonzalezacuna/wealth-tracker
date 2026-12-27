import { t } from '../i18n';
import { activateModalShell } from './modalShell';

let _el: HTMLElement | null = null;
let _trigger: HTMLElement | null = null;
let _onCancel: (() => void) | null = null;
let _release: (() => void) | null = null;
let _slow: ReturnType<typeof setTimeout> | undefined;

export const SIGNIN_SLOW_MS = 8_000;

export function showSigninOverlay(onCancel: () => void, next?: string): void {
  hideSigninOverlay();
  _onCancel = onCancel;
  _trigger = document.activeElement as HTMLElement | null;

  const overlay = document.createElement('div');
  overlay.className = 'dialog-overlay choice-overlay';
  overlay.id = 'signin-overlay';
  overlay.innerHTML = `
    <div class="dialog-card dialog-sm" role="dialog" aria-modal="true" aria-labelledby="signin-overlay-title">
      <div class="dialog-header"><div class="dialog-title" id="signin-overlay-title">${t.shell.signin.title}</div></div>
      <div class="dialog-body">
      <p class="confirm-body signin-next"></p>
      <p class="confirm-body signin-wait" role="status"><span class="spinner"></span><span class="signin-stage">${t.shell.signin.waiting}</span></p>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-sm btn-ghost js-signin-cancel">${t.common.cancel}</button>
      </div>
    </div>`;
  overlay.querySelector('.signin-next')!.textContent = next || t.shell.signin.next;
  document.body.appendChild(overlay);
  _el = overlay;

  overlay.querySelector('.js-signin-cancel')!.addEventListener('click', _cancel);
  // Holds no draft, so a data reset must not cancel the sign-in.
  _release = activateModalShell({ overlay, onDismiss: _cancel, onForceClose: () => {} });
}

export function setSigninStage(text: string): void {
  if (!_el) return;
  _el.querySelector('.signin-stage')!.textContent = text;
  _slow ??= setTimeout(() => {
    if (!_el) return;
    _el.querySelector('.signin-next')!.textContent = t.shell.signin.slow;
    _el.querySelector('.js-signin-cancel')!.textContent = t.shell.signin.stop;
  }, SIGNIN_SLOW_MS);
}

export function hideSigninOverlay(): void {
  clearTimeout(_slow);
  _slow = undefined;
  _release?.();
  _release = null;
  _el?.remove();
  _el = null;
  if (_trigger && document.body.contains(_trigger)) _trigger.focus();
  _trigger = null;
  _onCancel = null;
}

function _cancel(): void {
  const cb = _onCancel;
  hideSigninOverlay();
  cb?.();
}
