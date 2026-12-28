import { TxType } from '../types';

interface Entry {
  type: string;
  date: string;
  tax?: number;
  amount?: number;
  isin?: string;
  source?: string;
}

/**
 * The tax entries on no holding that are known to be tax on cash interest, so
 * they count as interest and not as portfolio return. N26 only pays interest.
 * Trade Republic can give back tax from anything, so its refund counts here only
 * when it equals the tax taken on one of its interest payments.
 */
export function interestTaxEntries<T extends Entry>(transactions: T[]): Set<T> {
  const cents = (v = 0) => Math.round(v * 100);
  // Each interest payment explains one refund at most.
  const matched = new Set<T>();
  return new Set(
    transactions.filter((tx) => {
      if (tx.type !== TxType.TAX || tx.isin) return false;
      if (tx.source === 'n26') return true;
      if (tx.source !== 'trade_republic') return false;
      const refund = cents(tx.tax || tx.amount);
      if (refund <= 0) return false;
      const interest = transactions.find(
        (i) =>
          i.type === TxType.INTEREST &&
          i.source === tx.source &&
          i.date <= tx.date &&
          !matched.has(i) &&
          Math.abs(cents(i.tax)) === refund,
      );
      if (interest) matched.add(interest);
      return !!interest;
    }),
  );
}
