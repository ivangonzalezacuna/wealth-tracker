import { computePD } from '../portfolio';
import { getCostBasisMethod } from '../store/config';
import type { Transaction } from '../types';
import { fmtDay, fmtShares } from '../utils';
import { OversellError } from './costbasis';

/** Why a ledger cannot be saved, in plain words. */
export function ledgerErrorText(error: unknown): string {
  if (!(error instanceof OversellError)) {
    return error instanceof Error ? error.message : String(error);
  }
  const { tx, sold, available } = error;
  return `Not enough shares: selling ${fmtShares(sold)} of ${tx.name || tx.isin} on ${fmtDay(tx.date)}, but only ${fmtShares(available)} held then.`;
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
