// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../app/bridge', () => ({ connectForEdit: vi.fn(), needsConnect: () => false }));
vi.mock('../../sync/engine', () => ({ isSyncing: () => false }));
vi.mock('../../ui/attention', () => ({ refreshAttention: vi.fn() }));

import { initDraftBar } from './draftBar';

describe('Save all', () => {
  it('stops at a failed write even when the other draft in that card is invalid', async () => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
    const save = (id: string) =>
      `<button id="${id}" data-save-for="x" data-draft-dirty="true"></button>`;
    document.body.innerHTML = `<div id="settings-content">
      <div class="card">
        <div data-draft-scope>${save('btn-save-cost-basis')}</div>
        <div data-draft-scope><input aria-invalid="true">${save('btn-save-analytics')}</div>
      </div>
      <div class="card">${save('btn-save-alerts')}</div>
    </div><button id="btn-draft-save-all"></button>`;
    const later = vi.fn();
    document.getElementById('btn-save-alerts')!.addEventListener('click', later);
    initDraftBar();

    document.getElementById('btn-draft-save-all')!.click();
    await vi.advanceTimersByTimeAsync(5000);

    expect(later).not.toHaveBeenCalled();
    expect(document.querySelector('.toast-text')!.textContent).toContain('not saved');
    vi.useRealTimers();
  });
});
