import type { BrowserContext } from '@playwright/test';

/** One Drive shared by several browser contexts, each standing for a device. */
export function fakeDrive() {
  let file: { bytes: Buffer; modifiedTime: string } | null = null;
  const store = (bytes: Buffer) => {
    file = { bytes, modifiedTime: new Date().toISOString() };
    return { id: 'drive-db', modifiedTime: file.modifiedTime };
  };

  async function connect(context: BrowserContext): Promise<void> {
    await context.route('https://accounts.google.com/**', (route) =>
      route.fulfill({ body: '', contentType: 'application/javascript' }),
    );
    await context.route('https://www.googleapis.com/**', async (route) => {
      const request = route.request();
      const url = request.url();
      const body = request.postDataBuffer();
      if (connect.failWrites && request.method() !== 'GET') return route.fulfill({ status: 500 });
      if (request.method() === 'PATCH') {
        const stored = store(body!);
        return connect.dropResponses ? route.abort() : route.fulfill({ json: stored });
      }
      if (request.method() === 'POST') {
        const start = body!.indexOf('SQLite format 3');
        const end = body!.lastIndexOf('\r\n--');
        return route.fulfill({ json: store(body!.subarray(start, end)) });
      }
      if (url.includes('alt=media')) return route.fulfill({ body: file!.bytes });
      if (url.includes('/drive/v3/files?')) {
        const files = file ? [{ id: 'drive-db', name: 'wealth-tracker.db', ...file }] : [];
        return route.fulfill({
          json: { files: files.map(({ id, name, modifiedTime }) => ({ id, name, modifiedTime })) },
        });
      }
      return route.fulfill({ json: {} });
    });
    await context.addInitScript(() => {
      localStorage.setItem(
        'gtoken',
        JSON.stringify({ access_token: 'e2e-token', expires_at: Date.now() + 3_600_000 }),
      );
      localStorage.setItem('ggranted', '1');
    });
  }
  connect.failWrites = false;
  connect.dropResponses = false;
  return connect;
}
