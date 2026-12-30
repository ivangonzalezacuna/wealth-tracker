import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../auth/google', () => ({
  getToken: vi.fn(async () => 'test-token'),
}));

describe('uploadDbFile', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requests modifiedTime in the fields parameter when updating an existing file', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'file-1', modifiedTime: '2026-01-01T00:00:05.000Z' }), {
        status: 200,
      }),
    );

    const { uploadDbFile } = await import('./drive');
    const modifiedTime = await uploadDbFile(new Uint8Array([1, 2, 3]), {
      id: 'file-1',
      name: 'wealth-tracker.db',
      modifiedTime: '2026-01-01T00:00:00.000Z',
    });

    const patchCall = fetchSpy.mock.calls[0];
    expect(patchCall[0]).toContain('fields=');
    expect(patchCall[0]).toContain('modifiedTime');
    expect(modifiedTime).toBe('2026-01-01T00:00:05.000Z');
  });

  it('requests modifiedTime in the fields parameter when creating a new file', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'file-new', modifiedTime: '2026-01-01T00:00:07.000Z' }), {
        status: 200,
      }),
    );

    const { uploadDbFile } = await import('./drive');
    const modifiedTime = await uploadDbFile(new Uint8Array([1, 2, 3]), null);

    const postCall = fetchSpy.mock.calls[0];
    expect(postCall[0]).toContain('fields=');
    expect(postCall[0]).toContain('modifiedTime');
    expect(modifiedTime).toBe('2026-01-01T00:00:07.000Z');
  });
});

describe('findDbFile', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('picks the most recently modified db file deterministically', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          files: [
            {
              id: 'b',
              name: 'wealth-tracker.db',
              modifiedTime: '2026-01-01T00:00:00.000Z',
            },
            {
              id: 'a',
              name: 'wealth-tracker.db',
              modifiedTime: '2026-02-01T00:00:00.000Z',
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const { findDbFile } = await import('./drive');
    const file = await findDbFile();

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('fields=files(id,name,modifiedTime)'),
      expect.any(Object),
    );
    expect(file?.id).toBe('a');
  });

  it('breaks modifiedTime ties by id', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          files: [
            {
              id: 'z',
              name: 'wealth-tracker.db',
              modifiedTime: '2026-02-01T00:00:00.000Z',
            },
            {
              id: 'a',
              name: 'wealth-tracker.db',
              modifiedTime: '2026-02-01T00:00:00.000Z',
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const { findDbFile } = await import('./drive');
    const file = await findDbFile();

    expect(file?.id).toBe('a');
  });
});

describe('fetchAccount', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the account from the Drive about endpoint', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ user: { emailAddress: 'me@example.com', displayName: 'Ada Lovelace' } }),
        {
          status: 200,
        },
      ),
    );
    const { fetchAccount } = await import('./drive');
    await expect(fetchAccount('tok')).resolves.toEqual({
      email: 'me@example.com',
      name: 'Ada Lovelace',
      photo: '',
    });
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      '/about?fields=user(emailAddress,displayName,photoLink)',
    );
  });

  it('returns null on HTTP errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('nope', { status: 403 }));
    const { fetchAccount } = await import('./drive');
    await expect(fetchAccount('tok')).resolves.toBeNull();
  });
});

describe('403 responses', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  const forbidden = (reason: string) =>
    new Response(JSON.stringify({ error: { errors: [{ reason }] } }), { status: 403 });

  it.each(['rateLimitExceeded', 'userRateLimitExceeded'])('retries %s', async (reason) => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(forbidden(reason))
      .mockResolvedValueOnce(new Response(JSON.stringify({ files: [] }), { status: 200 }));

    const { findDbFile } = await import('./drive');

    await expect(findDbFile()).resolves.toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it.each(['storageQuotaExceeded', 'insufficientFilePermissions', 'dailyLimitExceeded'])(
    'fails at once on %s and keeps the reason in the message',
    async (reason) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(forbidden(reason));

      const { findDbFile } = await import('./drive');

      await expect(findDbFile()).rejects.toThrow(reason);
      expect(fetchSpy).toHaveBeenCalledOnce();
    },
  );
});

describe('restore point files', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('never deletes anything that is not a restore point', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { deletePointFile } = await import('./restoreDrive');
    await deletePointFile({
      id: 'db',
      name: 'wealth-tracker.db',
      appProperties: { app: 'restorepoint' },
    });
    await deletePointFile({
      id: 'other',
      name: 'restore-point-before-x.db.gz',
      appProperties: {},
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
