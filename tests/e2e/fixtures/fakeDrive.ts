import type { BrowserContext, Request } from '@playwright/test';

interface Point {
  id: string;
  name: string;
  appProperties: Record<string, string>;
  bytes: Buffer;
}

function parts(request: Request) {
  const body = request.postDataBuffer()!;
  const boundary = /boundary=(.+)$/.exec(request.headers()['content-type'])![1];
  const first = body.indexOf('\r\n\r\n') + 4;
  const between = body.indexOf(`\r\n--${boundary}`, first);
  const second = body.indexOf('\r\n\r\n', between + 4) + 4;
  return {
    metadata: JSON.parse(body.subarray(first, between).toString()),
    content: body.subarray(second, body.lastIndexOf(`\r\n--${boundary}--`)),
  };
}

/** One Drive shared by several browser contexts, each standing for a device. */
export function fakeDrive() {
  let file: { bytes: Buffer; modifiedTime: string } | null = null;
  let created = 0;
  const points = new Map<string, Point>();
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
      const method = request.method();
      const url = new URL(request.url());
      const id = url.pathname.split('/files/')[1];
      if (connect.failWrites && method !== 'GET') return route.fulfill({ status: 500 });
      if (method === 'DELETE') {
        // The app must never delete anything but restore points.
        if (!points.delete(id)) return route.fulfill({ status: 403 });
        return route.fulfill({ status: 204 });
      }
      if (url.searchParams.get('uploadType') === 'multipart') {
        const { metadata, content } = parts(request);
        if (metadata.name === 'wealth-tracker.db') return route.fulfill({ json: store(content) });
        const pointId = id ?? `point-${++created}`;
        points.set(pointId, { ...metadata, id: pointId, bytes: content });
        return route.fulfill({ json: { id: pointId } });
      }
      if (method === 'PATCH') {
        const stored = store(request.postDataBuffer()!);
        return connect.dropResponses ? route.abort() : route.fulfill({ json: stored });
      }
      if (url.searchParams.get('alt') === 'media') {
        return route.fulfill({ body: id === 'drive-db' ? file!.bytes : points.get(id)!.bytes });
      }
      if (url.pathname.endsWith('/drive/v3/files')) {
        if (url.searchParams.get('q')?.includes('restore-point-')) {
          const files = [...points.values()].map(({ bytes: _bytes, ...point }) => point);
          return route.fulfill({ json: { files } });
        }
        const files = file
          ? [{ id: 'drive-db', name: 'wealth-tracker.db', modifiedTime: file.modifiedTime }]
          : [];
        return route.fulfill({ json: { files } });
      }
      if (url.pathname.endsWith('/about')) {
        return route.fulfill({ json: { user: { emailAddress: 'owner@example.com' } } });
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
  connect.points = () => [...points.values()].map((point) => point.appProperties);
  return connect;
}
