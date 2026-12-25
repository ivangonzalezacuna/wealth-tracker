import { lookupRate, lookupMonthEndRate } from './services/fxRateService';
import type { FxRateRecord } from './types';

export const APP_CURRENCY = 'EUR';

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

export async function resolveRate(currency: string, date: string): Promise<FxRateRecord | null> {
  const cur = currency || APP_CURRENCY;
  if (cur === APP_CURRENCY) return null;
  return await lookupRate(cur, APP_CURRENCY, date);
}

export async function resolveMonthEndRate(
  currency: string,
  yearMonth: string,
): Promise<FxRateRecord | null> {
  const cur = currency || APP_CURRENCY;
  if (cur === APP_CURRENCY) return null;
  return await lookupMonthEndRate(cur, APP_CURRENCY, yearMonth);
}
