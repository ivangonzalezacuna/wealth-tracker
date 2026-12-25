/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  showSigninOverlay,
  hideSigninOverlay,
  setSigninStage,
  SIGNIN_SLOW_MS,
} from './signinOverlay';
import { closeAllModals } from './modalShell';

describe('signinOverlay', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    hideSigninOverlay();
  });

  it('stays open when the open windows are closed for a data reset', () => {
    const cb = vi.fn();
    showSigninOverlay(cb);
    closeAllModals();
    expect(document.querySelector('#signin-overlay')).not.toBeNull();
    expect(cb).not.toHaveBeenCalled();
  });

  it('showSigninOverlay appends exactly one #signin-overlay to body', () => {
    showSigninOverlay(() => {});
    const overlays = document.querySelectorAll('#signin-overlay.dialog-overlay');
    expect(overlays.length).toBe(1);
  });

  it('hideSigninOverlay removes the overlay and does not call the cancel callback', () => {
    const cb = vi.fn();
    showSigninOverlay(cb);
    hideSigninOverlay();
    expect(document.querySelector('#signin-overlay')).toBeNull();
    expect(cb).not.toHaveBeenCalled();
  });

  it('clicking .js-signin-cancel removes overlay and calls cancel callback once', () => {
    const cb = vi.fn();
    showSigninOverlay(cb);
    const cancelBtn = document.querySelector('.js-signin-cancel') as HTMLElement;
    cancelBtn.click();
    expect(document.querySelector('#signin-overlay')).toBeNull();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('pressing Escape removes overlay and calls cancel callback once', () => {
    const cb = vi.fn();
    showSigninOverlay(cb);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('#signin-overlay')).toBeNull();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('clicking the backdrop removes overlay and calls cancel callback', () => {
    const cb = vi.fn();
    showSigninOverlay(cb);
    const overlay = document.querySelector('#signin-overlay') as HTMLElement;
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.querySelector('#signin-overlay')).toBeNull();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('calling showSigninOverlay a second time replaces without calling first cancel callback', () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    showSigninOverlay(cb1);
    showSigninOverlay(cb2);
    expect(cb1).not.toHaveBeenCalled();
    expect(document.querySelectorAll('#signin-overlay').length).toBe(1);
    const cancelBtn = document.querySelector('.js-signin-cancel') as HTMLElement;
    cancelBtn.click();
    expect(cb2).toHaveBeenCalledTimes(1);
  });

  it('names the next step and offers Stop once the data steps run long', () => {
    vi.useFakeTimers();
    showSigninOverlay(() => {}, 'Opening Nov 2026 next.');
    const text = () => document.querySelector('#signin-overlay')!.textContent;
    expect(text()).toContain('Opening Nov 2026 next.');
    setSigninStage('Checking your account\u2026');
    expect(text()).toContain('Checking your account');
    vi.advanceTimersByTime(SIGNIN_SLOW_MS);
    expect(text()).toContain('taking longer than usual');
    expect(document.querySelector('.js-signin-cancel')!.textContent).toBe('Stop');
    vi.useRealTimers();
  });
});
