import { brandMarkSvg } from './brandMark';

/** Wait-state overlay for interactive sign-in. Dismissed on cancel or programmatically via hideSigninOverlay(). */

let _el: HTMLElement | null = null;
let _trigger: HTMLElement | null = null;
let _onCancel: (() => void) | null = null;

export function showSigninOverlay(onCancel: () => void): void {
  hideSigninOverlay(); // replace any existing instance first
  _onCancel = onCancel;
  _trigger = document.activeElement as HTMLElement | null;

  const overlay = document.createElement('div');
  overlay.className = 'confirm-overlay';
  overlay.id = 'signin-overlay';
  overlay.innerHTML = `
    <div class="confirm-card" role="dialog" aria-modal="true" aria-labelledby="signin-overlay-title">
      ${brandMarkSvg({ className: 'brand-mark--overlay' })}
      <div class="u-margin-0-auto-10px spinner"></div>
      <div class="u-text-align-center confirm-title" id="signin-overlay-title">Continue in the Google sign-in window</div>
      <div class="u-text-align-center confirm-body">Waiting for you to finish signing in.</div>
      <div class="u-justify-content-center confirm-actions">
        <button class="btn btn-sm btn-ghost js-signin-cancel">Cancel</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  _el = overlay;

  overlay.querySelector('.js-signin-cancel')!.addEventListener('click', _cancel);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) _cancel();
  });
  document.addEventListener('keydown', _onKeydown);
}

export function hideSigninOverlay(): void {
  document.removeEventListener('keydown', _onKeydown);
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

function _onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') _cancel();
}
