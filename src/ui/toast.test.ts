/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { muteSuccessToasts, notify } from './toast';

const toasts = () => Array.from(document.querySelectorAll<HTMLElement>('.toast-host .toast'));

describe('toast notifications', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('renders safe, dismissible notifications with source and live announcements', () => {
    notify('<b>Saved</b>', { variant: 'success', source: 'accts-msg' });
    notify('Failed', { variant: 'error' });
    const [success, error] = toasts();
    expect(success.dataset.source).toBe('accts-msg');
    expect(success.querySelector('.toast-text')?.textContent).toBe('<b>Saved</b>');
    expect(success.querySelector('.toast-text b')).toBeNull();
    expect(success.getAttribute('aria-live')).toBe('polite');
    expect(error.getAttribute('aria-live')).toBe('assertive');
    const close = success.querySelector<HTMLButtonElement>('.toast-close')!;
    expect(close.getAttribute('aria-label')).toBe('Close notification');
    close.click();
    expect(toasts()).toEqual([error]);
  });

  it('titles only errors', () => {
    notify('Saved it', { variant: 'success' });
    notify('Broke', { variant: 'error' });
    notify('FYI');
    expect(toasts().map((toast) => toast.querySelector('.toast-title')?.textContent)).toEqual([
      undefined,
      'Something went wrong',
      undefined,
    ]);
  });

  it('auto-dismisses successes after five seconds and errors after eight', () => {
    notify('Saved', { variant: 'success' });
    notify('Failed', { variant: 'error' });
    vi.advanceTimersByTime(5000);
    expect(toasts().map((toast) => toast.querySelector('.toast-text')?.textContent)).toEqual([
      'Failed',
    ]);
    vi.advanceTimersByTime(3000);
    expect(toasts()).toHaveLength(0);
  });

  const texts = () => toasts().map((toast) => toast.querySelector('.toast-text')?.textContent);

  it('replaces a repeated message and restarts its timer', () => {
    notify('Failed', { variant: 'error' });
    vi.advanceTimersByTime(7000);
    notify('Failed', { variant: 'error' });
    vi.advanceTimersByTime(7000);
    expect(texts()).toEqual(['Failed']);
  });

  it('shows three at most, gives up successes first and keeps errors waiting', () => {
    notify('Saved', { variant: 'success' });
    for (const message of ['A', 'B', 'C', 'D', 'D']) notify(message, { variant: 'error' });
    expect(texts()).toEqual(['A', 'B', 'C']);
    toasts()[0].querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(texts()).toEqual(['B', 'C', 'D']);
    vi.advanceTimersByTime(16000);
    expect(toasts()).toHaveLength(0);
  });

  it('holds its timer while touched', () => {
    notify('Saved', { variant: 'success' });
    toasts()[0].dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(20000);
    expect(toasts()).toHaveLength(1);
    toasts()[0].dispatchEvent(new Event('pointerup'));
    vi.advanceTimersByTime(5000);
    expect(toasts()).toHaveLength(0);
  });

  it('mutes only successes for a batch', async () => {
    await muteSuccessToasts(async () => {
      notify('Saved', { variant: 'success' });
      notify('Failed', { variant: 'error' });
    });
    notify('After', { variant: 'success' });
    expect(texts()).toEqual(['Failed', 'After']);
  });
});
