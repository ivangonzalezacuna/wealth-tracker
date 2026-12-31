import { describe, expect, it } from 'vitest';
import { resolveAppEnv } from './appEnv.mjs';

describe('resolveAppEnv', () => {
  it.each([
    ['local dev server', { devServer: true }, 'DEVELOPMENT'],
    ['deploy preview', { devServer: false, netlifyContext: 'deploy-preview' }, 'DEVELOPMENT'],
    ['branch deploy', { devServer: false, netlifyContext: 'branch-deploy' }, 'DEVELOPMENT'],
    ['production deploy', { devServer: false, netlifyContext: 'production' }, 'PRODUCTION'],
    ['build outside Netlify', { devServer: false }, 'PRODUCTION'],
  ])('%s', (_, input, expected) => {
    expect(resolveAppEnv(input)).toBe(expected);
  });

  it('lets the variable win in both directions', () => {
    expect(resolveAppEnv({ explicit: 'PRODUCTION', devServer: true })).toBe('PRODUCTION');
    expect(
      resolveAppEnv({ explicit: 'DEVELOPMENT', devServer: false, netlifyContext: 'production' }),
    ).toBe('DEVELOPMENT');
  });
});
