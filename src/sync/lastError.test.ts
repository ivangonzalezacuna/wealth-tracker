// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readSyncError, recordSyncError } from './lastError';

beforeEach(() => localStorage.clear());

describe('last sync error', () => {
  it('keeps only the failed step and HTTP status', () => {
    const err = Object.assign(new Error('Drive said: someone@example.com'), {
      step: 'upload',
      status: 503,
    });
    recordSyncError(err, 'push');
    expect(localStorage.getItem('wt_last_sync_error')).toBe('{"step":"upload","status":503}');
    expect(readSyncError()).toEqual({ step: 'upload', status: 503 });
  });

  it('names the operation when no Drive request failed', () => {
    recordSyncError(new Error('raw message'), 'delete');
    expect(readSyncError()).toEqual({ step: 'delete' });
  });

  it('ignores a stored value it did not write', () => {
    localStorage.setItem('wt_last_sync_error', '{"step":"raw text"}');
    expect(readSyncError()).toBeNull();
    localStorage.setItem('wt_last_sync_error', 'not json');
    expect(readSyncError()).toBeNull();
  });
});
