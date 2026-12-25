import type { EtfPosition, Holding } from '../types';
import { isValidIdentifier } from './isin';
import { t } from '../i18n';

export const ZERO_THRESHOLD = 1e-6;

interface HoldingLike {
  shares: number;
  exited?: boolean;
  [key: string]: unknown;
}

export function splitHoldings<T extends HoldingLike>(etfList: T[]): { held: T[]; exited: T[] } {
  const held: T[] = [];
  const exited: T[] = [];

  for (const etf of etfList) {
    const isExited =
      etf.exited === true || (etf.shares != null && Math.abs(etf.shares) < ZERO_THRESHOLD);
    if (isExited) {
      exited.push(etf);
    } else {
      held.push(etf);
    }
  }

  return { held, exited };
}

interface FeeDragResult {
  annualCost: number;
  costPct: number;
  coveredCount: number;
}

export function computeFeeDrag(
  etfs: EtfPosition[],
  holdings: Holding[],
  snapEtfValues: Record<string, number>,
): FeeDragResult | null {
  const terMap = new Map<string, number>();
  for (const h of holdings) {
    if ('ter' in h && h.ter && h.ter > 0) terMap.set(h.isin, h.ter);
  }

  if (terMap.size === 0) return null;

  let annualCost = 0;
  let totalBase = 0;
  let coveredCount = 0;

  for (const etf of etfs) {
    const ter = terMap.get(etf.isin);
    if (!ter) continue;
    const base = snapEtfValues[etf.isin] ?? etf.marketValue ?? etf.cost;
    if (!base || base <= 0) continue;
    annualCost += (base * ter) / 100;
    totalBase += base;
    coveredCount++;
  }

  if (coveredCount === 0) return null;

  return {
    annualCost,
    costPct: totalBase > 0 ? annualCost / totalBase : 0,
    coveredCount,
  };
}

const SHORT_NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} .&-]{0,9}$/u;
export const SHORT_NAME_HINT = t.holdingKinds.shortNameHint;
export const isValidShortName = (value: string) => SHORT_NAME_RE.test(value);

interface HoldingValidationError {
  index: number;
  field: 'isin' | 'shortName';
  message: string;
}

export function validateHoldings(holdings: Holding[]): HoldingValidationError[] {
  const errors: HoldingValidationError[] = [];
  const seenIsin = new Map<string, number>();

  for (let i = 0; i < holdings.length; i++) {
    const h = holdings[i];

    if (!isValidIdentifier(h.isin)) {
      errors.push({
        index: i,
        field: 'isin',
        message: t.misc.invalidIsin(h.isin),
      });
    } else {
      const prev = seenIsin.get(h.isin);
      if (prev !== undefined) {
        errors.push({
          index: i,
          field: 'isin',
          message: t.misc.duplicateIsin(h.isin),
        });
      } else {
        seenIsin.set(h.isin, i);
      }
    }

    if (!isValidShortName(h.shortName)) {
      errors.push({
        index: i,
        field: 'shortName',
        message: t.misc.invalidShortName(h.shortName, SHORT_NAME_HINT),
      });
    }
  }

  return errors;
}
