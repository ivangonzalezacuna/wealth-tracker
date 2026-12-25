import { t } from '../i18n';

import type { Snapshot, Account } from '../types';
import { resolveMonthEndRate, APP_CURRENCY } from '../fx';
import { recordFxNormalize } from '../services/fxRateService';

export interface SnapshotReviewResult {
  snapshot?: Snapshot;
  error?: string;
  rates?: Record<string, number>;
}

export async function normalizeSnapshotReview(
  snap: Snapshot,
  currencies: Record<string, string>,
): Promise<SnapshotReviewResult> {
  const normalized = { ...snap };
  const getRate = makeCachedRateLookup(snap.date);
  const rates: Record<string, number> = {};
  let attempted = 0;
  let resolved = 0;
  let failed = 0;
  try {
    for (const [key, currency] of Object.entries(currencies)) {
      const value = snap[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { error: t.validation.finiteBalance };
      }
      if (currency === APP_CURRENCY) continue;
      attempted += 1;
      let rate: number | null;
      try {
        rate = await getRate(currency);
      } catch {
        failed += 1;
        throw new Error('FX unavailable');
      }
      if (rate === null) {
        failed += 1;
        return {
          error: t.validation.fxUnavailable(currency),
        };
      }
      resolved += 1;
      rates[currency] = rate;
      const converted = value * rate;
      if (!Number.isFinite(converted)) return { error: t.validation.tooLarge };
      normalized[key] = converted;
    }
    return { snapshot: normalized, rates };
  } catch {
    return { error: t.validation.fxFetchFailed };
  } finally {
    // Telemetry must not fail the snapshot.
    if (attempted) void recordFxNormalize(attempted, resolved, failed).catch(() => {});
  }
}

export function getNonBaseCurrencies(accounts: Account[]): string[] {
  return [
    ...new Set(
      accounts
        .map((acct) => (acct.currency || APP_CURRENCY).trim().toUpperCase())
        .filter((cur) => !!cur && cur !== APP_CURRENCY),
    ),
  ];
}

function makeCachedRateLookup(yearMonth: string): (currency: string) => Promise<number | null> {
  const rateCache = new Map<string, number | null>();
  return async (currency: string): Promise<number | null> => {
    if (rateCache.has(currency)) return rateCache.get(currency) ?? null;
    const fxRecord = await resolveMonthEndRate(currency, yearMonth);
    const rate =
      fxRecord && Number.isFinite(fxRecord.rate) && fxRecord.rate > 0 ? fxRecord.rate : null;
    rateCache.set(currency, rate);
    return rate;
  };
}
