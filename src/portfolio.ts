import { DEFAULT_ITEM_COLOR } from './colors';
import { getHoldings, getISINMap, getMETA } from './store/config';
import { TxType } from './types';
import { computeCostBasis } from './model/costbasis';
import { toBase } from './fx';
import type {
  Transaction,
  Snapshot,
  PortfolioData,
  EtfPosition,
  DivHistEntry,
  IntHistEntry,
} from './types';

interface ComputeOptions {
  method?: 'avgco' | 'fifo' | 'lifo' | 'hifo';
}

/**
 * Compute portfolio data from canonical transactions.
 */
export function computePD(rows: Transaction[], opts: ComputeOptions = {}): PortfolioData {
  const method = opts.method || 'avgco';

  // ISIN → shortName map, ISIN → { color, acc, active } metadata
  const ISIN_NAMES = getISINMap() as Record<string, string>;
  const META = getMETA() as Record<string, { color?: string; acc?: boolean; active?: boolean }>;

  // Sort by date (stable for same-date events - preserves input order)
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));

  // Run cost-basis engine on BUY+SELL events
  const basisByIsin = computeCostBasis(sorted, method);

  // Build etfs map, divHist, intHist, monthly (BUYs only for DCA)
  const etfs: Record<string, EtfPosition> = {};
  const divHist: DivHistEntry[] = [];
  const intByMonth: Record<string, number> = {}; // YYYY-MM → summed net amount
  const intTaxByMonth: Record<string, number> = {}; // YYYY-MM → summed tax (negative = paid)
  const monthly: Record<string, number> = {};
  const monthlyBy: Record<string, Record<string, number>> = {};
  let totalInterest = 0;
  const interestBySource: Record<string, number> = {};
  const taxBySource: Record<string, number> = {};
  let standaloneFees = 0;
  let otherTax = 0;

  // Ensure all ISINs from basis engine are represented
  for (const [isin, basis] of Object.entries(basisByIsin)) {
    const shortName = ISIN_NAMES[isin] || isin;
    const meta = META[isin] || {};
    etfs[isin] = {
      isin,
      shortName,
      name: '',
      color: meta.color || DEFAULT_ITEM_COLOR,
      acc: meta.acc !== false,
      active: meta.active !== false,
      cost: basis.costBasis,
      shares: basis.shares,
      divNet: 0,
      taxPaid: 0,
      buys: basis.buys,
      realizedPnL: basis.realizedPnL,
      totalFees: basis.totalFees,
      exited: basis.exited,
    };
  }

  for (const tx of sorted) {
    const isin = tx.isin || '';
    const shortName = ISIN_NAMES[isin] || isin;
    const meta = META[isin] || {};

    if (tx.type === TxType.BUY) {
      // Ensure entry exists (basis engine already created it, but fill name)
      if (etfs[isin]) {
        if (!etfs[isin].name && tx.name) etfs[isin].name = tx.name;
      }
      otherTax -= toBase(tx.tax || 0, tx.currency, tx.fxRate);
      // DCA monthly - BUYs only. Fee is included so this figure matches
      // pd.totalInv (costbasis.ts uses |amount| + fee) - the fee is cash
      // that genuinely left the account for this purchase.
      const cost =
        Math.abs(toBase(tx.amount, tx.currency, tx.fxRate)) +
        Math.abs(toBase(tx.fee || 0, tx.currency, tx.fxRate));
      const m = tx.date.slice(0, 7);
      monthly[m] = (monthly[m] || 0) + cost;
      if (!monthlyBy[m]) monthlyBy[m] = {};
      monthlyBy[m][isin] = (monthlyBy[m][isin] || 0) + cost;
    } else if (tx.type === TxType.SELL) {
      otherTax -= toBase(tx.tax || 0, tx.currency, tx.fxRate);
      // Fill name for SELL events too
      if (etfs[isin] && !etfs[isin].name && tx.name) etfs[isin].name = tx.name;
    } else if (tx.type === TxType.DIVIDEND) {
      if (!etfs[isin]) {
        etfs[isin] = {
          isin,
          shortName,
          name: tx.name,
          color: meta.color || DEFAULT_ITEM_COLOR,
          acc: false,
          active: false,
          cost: 0,
          shares: 0,
          divNet: 0,
          taxPaid: 0,
          buys: 0,
          realizedPnL: 0,
          totalFees: 0,
          exited: false,
        };
      }
      if (!etfs[isin].name && tx.name) etfs[isin].name = tx.name;
      // Withheld tax is stored negative, so a refund comes out negative here.
      const taxPaid = 0 - toBase(tx.tax || 0, tx.currency, tx.fxRate);
      const divNet = toBase(tx.amount, tx.currency, tx.fxRate);
      etfs[isin].divNet += divNet;
      etfs[isin].taxPaid += taxPaid;
      divHist.push({
        date: tx.date,
        isin,
        shortName: shortName || isin,
        gross: divNet + taxPaid,
        net: divNet,
        tax: taxPaid,
        color: meta.color || DEFAULT_ITEM_COLOR,
      });
    } else if (tx.type === TxType.INTEREST) {
      const intAmount = toBase(tx.amount, tx.currency, tx.fxRate);
      totalInterest += intAmount;
      const intMonth = tx.date.slice(0, 7); // YYYY-MM
      intByMonth[intMonth] = (intByMonth[intMonth] || 0) + intAmount;
      const src = tx.source || 'unknown';
      interestBySource[src] = (interestBySource[src] || 0) + intAmount;
      // Tax withheld on savings interest (e.g. TR INTEREST_PAYMENT rows
      // carry a negative tx.tax when Kapitalertragsteuer was deducted).
      if (tx.tax) {
        const intTax = toBase(tx.tax, tx.currency, tx.fxRate);
        taxBySource[src] = (taxBySource[src] || 0) + intTax;
        intTaxByMonth[intMonth] = (intTaxByMonth[intMonth] || 0) + intTax;
      }
    } else if (tx.type === TxType.TAX) {
      // TAX rows: refunds (e.g. TR TAX_OPTIMIZATION) or standalone tax charges.
      // Canonical TAX value is stored in tx.tax. Keep fallback to tx.amount for
      // backward compatibility with historical rows that predate canonicalization.
      const canonicalTax = tx.tax !== 0 ? tx.tax : tx.amount || 0;
      const taxVal = toBase(canonicalTax, tx.currency, tx.fxRate);
      const src = tx.source || 'unknown';
      taxBySource[src] = (taxBySource[src] || 0) + taxVal;
      otherTax -= taxVal;
    } else if (tx.type === TxType.FEE) {
      // Standalone FEE rows (e.g. TR custody fees) that are not embedded in a
      // BUY/SELL row. The cost-basis engine already captures fees inside trades.
      const feeValue =
        Math.abs(toBase(tx.amount || 0, tx.currency, tx.fxRate)) +
        Math.abs(toBase(tx.fee || 0, tx.currency, tx.fxRate));
      const hasIsin = Boolean(isin);
      const target = hasIsin ? etfs[isin] : undefined;

      // Attribute ISIN-tagged standalone fees to the holding regardless of exit
      // status so realized P&L includes post-exit custody/settlement fees.
      // Keep non-ISIN rows global.
      if (target) {
        target.cost += feeValue;
        target.totalFees = (target.totalFees || 0) + feeValue;
      } else {
        standaloneFees += feeValue;
      }
    } else if (tx.type === TxType.TRANSFER) {
      // TRANSFER moves cash between accounts and does not change total net worth.
      // Portfolio computations (cost basis, P&L, dividends) are unaffected.
      // The transaction is stored for completeness but intentionally skipped here.
    }
  }

  // Override name from holding settings (preferred over transaction-derived name)
  for (const h of getHoldings()) {
    if (h.name && etfs[h.isin]) {
      etfs[h.isin].name = h.name;
    }
  }

  divHist.sort((a, b) => b.date.localeCompare(a.date));

  // Build monthly-aggregated interest history (one entry per YYYY-MM)
  // intTaxByMonth values: negative = tax paid, positive = net refund
  const intHist: IntHistEntry[] = Object.entries(intByMonth)
    .map(([month, net]) => {
      const taxRaw = intTaxByMonth[month] || 0; // negative = paid, positive = refund
      const tax = Math.abs(taxRaw); // always positive for display (tax paid)
      // gross = interest before tax deduction. When taxRaw < 0 (paid): gross = net + |tax|.
      // When taxRaw > 0 (net refund in this month): gross < net (refund came from prior months).
      const gross = net - taxRaw;
      return { date: month, gross, tax: taxRaw < 0 ? tax : -tax, net, amount: net };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalInv = Object.values(etfs).reduce((s, e) => s + e.cost, 0);
  const totalDivNet = Object.values(etfs).reduce((s, e) => s + e.divNet, 0);
  const totalTax = Object.values(etfs).reduce((s, e) => s + e.taxPaid, 0);
  const totalFees =
    Object.values(etfs).reduce((s, e) => s + (e.totalFees || 0), 0) + standaloneFees;
  const realizedPnL = Object.values(etfs).reduce((s, e) => s + (e.realizedPnL || 0), 0);
  const totalIntGross = intHist.reduce((s, i) => s + i.gross, 0);
  const totalIntTax = intHist.reduce((s, i) => s + i.tax, 0);
  const months = Object.keys(monthly).sort();

  return {
    etfs,
    divHist,
    intHist,
    monthly,
    monthlyBy,
    months,
    totalInv,
    totalDivNet,
    totalTax,
    totalInterest,
    totalIntGross,
    totalIntTax,
    otherTax,
    totalFees,
    standaloneFees,
    realizedPnL,
    interestBySource,
    taxBySource,
  };
}

const VALUED_TYPES = new Set<string>([
  TxType.BUY,
  TxType.SELL,
  TxType.DIVIDEND,
  TxType.INTEREST,
  TxType.FEE,
  TxType.TAX,
]);

/** Splits off what happened after the latest snapshot month, which no market value covers yet. */
export function throughLatestSnapshot(txs: Transaction[], snaps: Snapshot[]) {
  const month = snaps.at(-1)?.date.slice(0, 7);
  if (!month) return { through: txs, later: 0, month: null };
  const through = txs.filter((t) => t.date.slice(0, 7) <= month);
  const later = txs.filter((t) => t.date.slice(0, 7) > month && VALUED_TYPES.has(t.type)).length;
  return { through, later, month };
}
