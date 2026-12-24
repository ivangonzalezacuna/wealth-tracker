import { t } from '../i18n';
import { computePD } from '../portfolio';
import { getCostBasisMethod } from '../store/config';
import type { Transaction } from '../types';
import { fmtDay } from '../utils';
import { OversellError } from './costbasis';

/** Why a ledger cannot be saved, in plain words. */
export function ledgerErrorText(error: unknown): string {
  if (!(error instanceof OversellError)) {
    return error instanceof Error ? error.message : String(error);
  }
  const { tx, sold, available } = error;
  // Every stored decimal: rounded, both numbers can look the same.
  const exact = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 8 });
  return t.txForm.notEnoughShares(
    exact(sold),
    tx.name || tx.isin,
    fmtDay(tx.date),
    exact(available),
  );
}

/** What stops the app from computing this ledger, or null when it can. */
export function ledgerProblem(txs: Transaction[]): string | null {
  try {
    computePD(txs, { method: getCostBasisMethod() });
    return null;
  } catch (err) {
    return ledgerErrorText(err);
  }
}
