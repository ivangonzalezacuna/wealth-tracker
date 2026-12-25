import type { FxRateRecord } from '../types';
import { buildRateUrl, fetchRate, FrankfurterOfflineError, FrankfurterError } from './frankfurter';
import { getRate, upsertRate } from '../db/repositories/fxRates';
import {
  recordFxFetch,
  recordFxError,
  recordFxCacheHit,
  recordFxPrefetch,
  recordFxRequest,
} from '../db/repositories/fxTelemetry';

let _integrationEnabled = true;

export function configureFxService(opts: { enabled: boolean }): void {
  _integrationEnabled = opts.enabled;
}

export async function lookupRate(
  base: string,
  target: string,
  date: string,
): Promise<FxRateRecord | null> {
  if (!_integrationEnabled) return null;

  if (base === target) {
    const identity: FxRateRecord = {
      base,
      target,
      date,
      rate: 1,
      effectiveDate: date,
      fetchedAt: new Date().toISOString(),
    };
    return identity;
  }

  try {
    const cached = await getRate(base, target, date);
    if (cached !== null) {
      recordFxCacheHit().catch(() => {});
      return cached;
    }
  } catch {}

  try {
    const requestUrl = buildRateUrl(base, target, date);
    recordFxRequest(requestUrl).catch(() => {});
    const record = await fetchRate(base, target, date);
    const now = new Date().toISOString();
    upsertRate(record).catch(() => {});
    recordFxFetch(now).catch(() => {});
    return record;
  } catch (err) {
    if (err instanceof FrankfurterOfflineError || err instanceof FrankfurterError) {
      const now = new Date().toISOString();
      recordFxError(now, err.message).catch(() => {});
      console.warn(
        `[fxRateService] Could not fetch rate ${base}→${target} on ${date}: ${err.message}`,
      );
      return null;
    }
    throw err;
  }
}

// oxlint-disable-next-line require-await -- callers await a Promise
export async function lookupMonthEndRate(
  base: string,
  target: string,
  yearMonth: string,
): Promise<FxRateRecord | null> {
  const lastDay = lastDayOfMonth(yearMonth);
  if (!lastDay) {
    console.warn(`[fxRateService] Invalid yearMonth format: "${yearMonth}" (expected YYYY-MM)`);
    return null;
  }
  return lookupRate(base, target, lastDay);
}

export interface FxPrefetchResult {
  needed: boolean;
  disabled: boolean;
  attempted: number;
  resolved: number;
  failed: number;
  rates: Record<string, number>;
}

export async function prefetchMonthEndRates(
  baseCurrencies: string[],
  target: string,
  yearMonth: string,
): Promise<FxPrefetchResult> {
  const normalizedTarget = (target || '').trim().toUpperCase();
  const normalizedBases = [
    ...new Set(
      baseCurrencies
        .map((cur) => (cur || '').trim().toUpperCase())
        .filter((cur) => !!cur && cur !== normalizedTarget),
    ),
  ];
  if (normalizedBases.length === 0) {
    return { needed: false, disabled: false, attempted: 0, resolved: 0, failed: 0, rates: {} };
  }
  if (!_integrationEnabled) {
    return { needed: true, disabled: true, attempted: 0, resolved: 0, failed: 0, rates: {} };
  }
  if (!lastDayOfMonth(yearMonth)) {
    console.warn(`[fxRateService] Invalid yearMonth format: "${yearMonth}" (expected YYYY-MM)`);
    return { needed: true, disabled: false, attempted: 0, resolved: 0, failed: 0, rates: {} };
  }

  let resolved = 0;
  let failed = 0;
  const rates: Record<string, number> = {};
  for (const base of normalizedBases) {
    const rate = await lookupMonthEndRate(base, normalizedTarget, yearMonth);
    if (rate) {
      resolved += 1;
      rates[base] = rate.rate;
    } else {
      failed += 1;
    }
  }
  recordFxPrefetch(normalizedBases.length, resolved, failed).catch(() => {});

  return {
    needed: true,
    disabled: false,
    attempted: normalizedBases.length,
    resolved,
    failed,
    rates,
  };
}

export function lastDayOfMonth(yearMonth: string): string | null {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return null;
  const [year, month] = yearMonth.split('-').map(Number);
  const last = new Date(year, month, 0);
  if (isNaN(last.getTime())) return null;
  const mm = String(last.getMonth() + 1).padStart(2, '0');
  const dd = String(last.getDate()).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export { recordFxNormalize } from '../db/repositories/fxTelemetry';
