/** Frankfurter HTTP fetcher: typed records, no caching or state. See docs/fx.md. */

import type { FxRateRecord } from '../types';

/** Base URL for the Frankfurter v2 API. Overridable for testing. */
export const FRANKFURTER_BASE_URL = 'https://api.frankfurter.dev/v2';

// ── Error types ────────────────────────────────────────────────────

export class FrankfurterError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'FrankfurterError';
  }
}

export class FrankfurterOfflineError extends FrankfurterError {
  constructor(cause?: unknown) {
    super(
      cause instanceof Error ? `Network error: ${cause.message}` : 'Network unavailable',
      undefined,
    );
    this.name = 'FrankfurterOfflineError';
  }
}

// ── Expected API response shape ────────────────────────────────────

/** Single-pair Rate object returned by GET /v2/rate/{base}/{quote}. */
interface FrankfurterRateResponse {
  date: string;
  base: string;
  quote: string;
  rate: number;
}

// ── Public API ─────────────────────────────────────────────────────

/**
 * Fetches one pair's rate for a `YYYY-MM-DD` date, or `"latest"`. The provider falls back to the prior
 * trading day. Throws FrankfurterOfflineError or FrankfurterError.
 */
export async function fetchRate(
  base: string,
  target: string,
  date: string,
  baseUrl: string = FRANKFURTER_BASE_URL,
): Promise<FxRateRecord> {
  const url = buildRateUrl(base, target, date, baseUrl);

  let response: Response;
  try {
    response = await fetch(url);
  } catch (err) {
    throw new FrankfurterOfflineError(err);
  }

  if (!response.ok) {
    throw new FrankfurterError(
      `Frankfurter returned HTTP ${response.status} for ${base}/${target} on ${date}`,
      response.status,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new FrankfurterError('Frankfurter response was not valid JSON');
  }

  return parseFrankfurterResponse(base, target, date, body);
}

// ── Helpers ────────────────────────────────────────────────────────

/** Build the Frankfurter v2 single-pair URL for a given request. */
export function buildRateUrl(
  base: string,
  target: string,
  date: string,
  baseUrl: string = FRANKFURTER_BASE_URL,
): string {
  let url = `${baseUrl}/rate/${encodeURIComponent(base)}/${encodeURIComponent(target)}`;
  if (date !== 'latest') url += `?date=${encodeURIComponent(date)}`;
  return url;
}

function parseFrankfurterResponse(
  base: string,
  target: string,
  requestedDate: string,
  body: unknown,
): FxRateRecord {
  if (
    !body ||
    typeof body !== 'object' ||
    typeof (body as Record<string, unknown>).date !== 'string' ||
    typeof (body as Record<string, unknown>).rate !== 'number'
  ) {
    throw new FrankfurterError('Unexpected Frankfurter response shape');
  }

  const { date: effectiveDate, rate } = body as FrankfurterRateResponse;

  if (!isFinite(rate) || rate <= 0) {
    throw new FrankfurterError(
      `Frankfurter response has invalid rate for target currency "${target}"`,
    );
  }

  return {
    base,
    target,
    date: requestedDate === 'latest' ? effectiveDate : requestedDate,
    rate,
    effectiveDate,
    fetchedAt: new Date().toISOString(),
  };
}
