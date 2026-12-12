import { activateModalShell } from './modalShell';

/** Wait-state overlay for interactive sign-in. Dismissed on cancel or programmatically via hideSigninOverlay(). */

let _el: HTMLElement | null = null;
let _trigger: HTMLElement | null = null;
let _onCancel: (() => void) | null = null;
let _release: (() => void) | null = null;

export function showSigninOverlay(onCancel: () => void): void {
  hideSigninOverlay(); // replace any existing instance first
  _onCancel = onCancel;
  _trigger = document.activeElement as HTMLElement | null;

  const overlay = document.createElement('div');
  overlay.className = 'dialog-overlay choice-overlay';
  overlay.id = 'signin-overlay';
  overlay.innerHTML = `
    <div class="dialog-card choice-card" role="dialog" aria-modal="true" aria-labelledby="signin-overlay-title">
      <div class="dialog-title" id="signin-overlay-title">Sign in with Google</div>
      <p class="confirm-body">Finish signing in in the Google window. This closes by itself.</p>
      <p class="confirm-body signin-wait" role="status"><span class="spinner"></span>Waiting for Google…</p>
      <div class="dialog-actions">
        <button type="button" class="btn btn-sm btn-ghost js-signin-cancel">Cancel</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  _el = overlay;

  overlay.querySelector('.js-signin-cancel')!.addEventListener('click', _cancel);
  _release = activateModalShell({ overlay, onDismiss: _cancel });
}

export function hideSigninOverlay(): void {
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
