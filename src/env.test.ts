// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

async function mark(appEnv: string): Promise<void> {
  vi.resetModules();
  vi.stubEnv('VITE_APP_ENV', appEnv);
  const { markDevelopment } = await import('./env');
  markDevelopment();
  markDevelopment();
}

describe('markDevelopment', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete document.documentElement.dataset.env;
    document.title = '';
  });

  it('marks the page and prefixes the title once', async () => {
    document.title = 'Wealth Tracker';
    await mark('DEVELOPMENT');
    expect(document.documentElement.dataset.env).toBe('development');
    expect(document.title).toBe('[DEV] Wealth Tracker');
  });

  it('leaves production untouched', async () => {
    document.title = 'Wealth Tracker';
    await mark('PRODUCTION');
    expect(document.documentElement.dataset.env).toBeUndefined();
    expect(document.title).toBe('Wealth Tracker');
  });
});
