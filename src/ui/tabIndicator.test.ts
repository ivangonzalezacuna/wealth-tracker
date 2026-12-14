// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { initTabIndicators } from './tabIndicator';

describe('initTabIndicators', () => {
  it('measures the active button only once its toggle is the positioning parent', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
      },
    );
    document.body.innerHTML = `<div class="range-toggle segmented"><button class="active"></button></div>`;
    const list = document.querySelector<HTMLElement>('.range-toggle')!;
    vi.spyOn(list, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    Object.defineProperty(list.firstElementChild!, 'offsetLeft', {
      get: () => (list.classList.contains('tab-indicator') ? 3 : 235),
    });

    initTabIndicators();

    await vi.waitFor(() => expect(list.style.getPropertyValue('--tab-x')).toBe('3px'));
    vi.unstubAllGlobals();
  });
});
