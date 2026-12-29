// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const registerSW = vi.hoisted(() => vi.fn());
vi.mock('virtual:pwa-register', () => ({ registerSW }));
const newer = vi.hoisted(() => ({ found: () => {} }));
vi.mock('../db/connection', () => ({ onNewerData: (fn: () => void) => (newer.found = fn) }));
const drafts = vi.hoisted(() => ({ value: false }));
vi.mock('../views/settings/draftBar', () => ({ hasDrafts: () => drafts.value }));

import { initPwaUpdate, renderUpdateCard, updateBlocker } from './pwaUpdate';
import { t } from '../i18n';

const idle = { isSyncBusy: () => false, hasConflict: () => false };
const tabs = (count: number) =>
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      query: async () => ({ held: Array(count).fill({ name: 'wt-open' }) }),
      request: async () => {},
    },
  });

beforeEach(() => tabs(1));
afterEach(() => {
  drafts.value = false;
  document.body.innerHTML = '';
});

describe('updateBlocker', () => {
  it('allows an idle app, ignoring hidden dialogs', async () => {
    document.body.innerHTML = '<div class="dialog-overlay" hidden></div>';
    expect(await updateBlocker(idle)).toBeNull();
  });

  it.each([
    ['sync', { isSyncBusy: () => true }],
    ['conflict', { hasConflict: () => true }],
  ])('holds for %s', async (blocker, guard) => {
    expect(await updateBlocker({ ...idle, ...guard })).toBe(blocker);
  });

  it('holds for unsaved settings', async () => {
    drafts.value = true;
    expect(await updateBlocker(idle)).toBe('drafts');
  });

  it.each([
    ['dialog', '<div class="dialog-overlay"></div>'],
    ['typing', '<input autofocus />'],
  ])('holds for %s', async (blocker, html) => {
    document.body.innerHTML = html;
    document.querySelector('input')?.focus();
    expect(await updateBlocker(idle)).toBe(blocker);
  });

  it('holds while a second tab is open', async () => {
    tabs(2);
    expect(await updateBlocker(idle)).toBe('tabs');
  });
});

describe('newer data', () => {
  it('looks for an update and lets it through a conflict it cannot settle', async () => {
    vi.useFakeTimers({ now: 0 });
    initPwaUpdate({ isSyncBusy: () => false, hasConflict: () => true });
    const options = registerSW.mock.calls[0][0];
    const update = vi.fn(async () => {});
    options.onRegisteredSW('sw.js', { update });
    // Past the fresh start and already used, so the update is offered and not just applied.
    window.dispatchEvent(new Event('pointerdown'));
    options.onNeedRefresh();
    await vi.advanceTimersByTimeAsync(600);
    const reload = () => document.querySelector<HTMLButtonElement>('#pwa-update-banner button')!;
    expect(reload().disabled).toBe(true);
    newer.found();
    await vi.advanceTimersByTimeAsync(600);
    expect(update).toHaveBeenCalled();
    expect(reload().disabled).toBe(false);
    vi.useRealTimers();
  });
});

describe('renderUpdateCard', () => {
  it('keeps one card and follows the blocker', () => {
    const reload = vi.fn();
    renderUpdateCard('sync', reload);
    const button = document.querySelector('button')!;
    expect(button.disabled).toBe(true);
    expect(document.querySelector('.toast-text')!.textContent).toBe(t.shell.update.blocked.sync);

    renderUpdateCard(null, reload);
    expect(document.querySelectorAll('.pwa-update-banner')).toHaveLength(1);
    expect(document.querySelector('.toast-title')!.textContent).toBe(t.shell.update.ready);
    button.click();
    expect(reload).toHaveBeenCalledOnce();
  });
});
