import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNetworkRetry } from './networkRetry';

describe('createNetworkRetry', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('backs off 5, 15 and 45 seconds however often one failure is reported, then gives up', () => {
    const run = vi.fn();
    const retry = createNetworkRetry(run);
    for (const [i, delay] of [5_000, 15_000, 45_000].entries()) {
      retry.schedule();
      retry.schedule();
      vi.advanceTimersByTime(delay - 1);
      expect(run).toHaveBeenCalledTimes(i);
      vi.advanceTimersByTime(1);
      expect(run).toHaveBeenCalledTimes(i + 1);
    }
    retry.schedule();
    vi.runAllTimers();
    expect(run).toHaveBeenCalledTimes(3);
    expect(retry.exhausted()).toBe(true);
  });

  it('starts over after stop', () => {
    const run = vi.fn();
    const retry = createNetworkRetry(run);
    retry.schedule();
    retry.stop();
    vi.runAllTimers();
    expect(run).not.toHaveBeenCalled();
    expect(retry.active()).toBe(false);
    retry.schedule();
    vi.advanceTimersByTime(5_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
