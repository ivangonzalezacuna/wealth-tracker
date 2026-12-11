/** Currency conversion helpers. The rate model and lookup rules are in docs/fx.md. */

import { lookupRate, lookupMonthEndRate } from './services/fxRateService';
import type { FxRateRecord } from './types';

/** Canonical calculation and display currency for the app. */
export const APP_CURRENCY = 'EUR';

/** Converts `value` to APP_CURRENCY with `fxRate`. A bad rate on a foreign currency returns NaN. */
export function toBase(amount: number, currency: string, fxRate: number): number {
  const cur = currency || APP_CURRENCY;
  if (cur === APP_CURRENCY) return amount;
  if (!fxRate || fxRate <= 0 || !isFinite(fxRate)) {
    console.warn(
      `[FX] Non-base transaction (${cur}) has invalid fxRate=${fxRate}; ` +
        `using NaN sentinel; portfolio calculations may be incorrect.`,
    );
    return Number.NaN;
  }
  return amount * fxRate;
}

/** Cache-first rate for a pair on one date. `null` for the base currency or when offline. */
export async function resolveRate(currency: string, date: string): Promise<FxRateRecord | null> {
  const cur = currency || APP_CURRENCY;
  if (cur === APP_CURRENCY) return null;
  return await lookupRate(cur, APP_CURRENCY, date);
}

/** Month-end rate for a `YYYY-MM` snapshot month. `null` for the base currency or when offline. */
export async function resolveMonthEndRate(
  currency: string,
  yearMonth: string,
): Promise<FxRateRecord | null> {
  const cur = currency || APP_CURRENCY;
  if (cur === APP_CURRENCY) return null;
  return await lookupMonthEndRate(cur, APP_CURRENCY, yearMonth);
}
