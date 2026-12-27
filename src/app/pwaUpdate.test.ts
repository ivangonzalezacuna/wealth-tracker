// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const registerSW = vi.hoisted(() => vi.fn());
vi.mock('virtual:pwa-register', () => ({ registerSW }));
const drafts = vi.hoisted(() => ({ value: false }));
vi.mock('../views/settings/draftBar', () => ({ hasDrafts: () => drafts.value }));

import { renderUpdateCard, updateBlocker } from './pwaUpdate';
import { t } from '../i18n';

const idle = { isSyncBusy: () => false, hasConflict: () => false };
const tabs = (count: number) =>
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { query: async () => ({ held: Array(count).fill({ name: 'wt-open' }) }) },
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

  it('holds for sync work and conflicts', async () => {
    expect(await updateBlocker({ ...idle, isSyncBusy: () => true })).toBe('sync');
    expect(await updateBlocker({ ...idle, hasConflict: () => true })).toBe('conflict');
  });

  it('holds for unsaved settings', async () => {
    drafts.value = true;
    expect(await updateBlocker(idle)).toBe('drafts');
  });

  it('holds for an open dialog', async () => {
    document.body.innerHTML = '<div class="dialog-overlay"></div>';
    expect(await updateBlocker(idle)).toBe('dialog');
  });

  it('holds while a field has focus', async () => {
    document.body.innerHTML = '<input />';
    document.querySelector('input')!.focus();
    expect(await updateBlocker(idle)).toBe('typing');
  });

  it('holds while a second tab is open', async () => {
    tabs(2);
    expect(await updateBlocker(idle)).toBe('tabs');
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
