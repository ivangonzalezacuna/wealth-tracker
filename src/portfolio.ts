import { DEFAULT_ITEM_COLOR } from './colors';
import { getHoldings, getISINMap, getMETA } from './store/config';
import { TxType } from './types';
import { computeCostBasis } from './model/costbasis';
import { interestTaxEntries } from './model/interestTax';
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

export function computePD(rows: Transaction[], opts: ComputeOptions = {}): PortfolioData {
  const method = opts.method || 'avgco';

  const ISIN_NAMES = getISINMap() as Record<string, string>;
  const META = getMETA() as Record<string, { color?: string; acc?: boolean; active?: boolean }>;

  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));

  const basisByIsin = computeCostBasis(sorted, method);

  const etfs: Record<string, EtfPosition> = {};
  const divHist: DivHistEntry[] = [];
  const intByMonth: Record<string, number> = {};
  const intTaxByMonth: Record<string, number> = {};
  const monthly: Record<string, number> = {};
  const monthlyBy: Record<string, Record<string, number>> = {};
  let totalInterest = 0;
  const interestBySource: Record<string, number> = {};
  const taxBySource: Record<string, number> = {};
  let standaloneFees = 0;
  let otherTax = 0;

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

  const interestTaxes = interestTaxEntries(sorted);

  for (const tx of sorted) {
    const isin = tx.isin || '';
    const shortName = ISIN_NAMES[isin] || isin;
    const meta = META[isin] || {};

    if (tx.type === TxType.BUY) {
      if (etfs[isin]) {
        if (!etfs[isin].name && tx.name) etfs[isin].name = tx.name;
      }
      otherTax -= toBase(tx.tax || 0, tx.currency, tx.fxRate);
      // Includes the fee, to match totalInv.
      const cost =
        Math.abs(toBase(tx.amount, tx.currency, tx.fxRate)) +
        Math.abs(toBase(tx.fee || 0, tx.currency, tx.fxRate));
      const m = tx.date.slice(0, 7);
      monthly[m] = (monthly[m] || 0) + cost;
      if (!monthlyBy[m]) monthlyBy[m] = {};
      monthlyBy[m][isin] = (monthlyBy[m][isin] || 0) + cost;
    } else if (tx.type === TxType.SELL) {
      otherTax -= toBase(tx.tax || 0, tx.currency, tx.fxRate);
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
      // Tax is stored negative.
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
      const intMonth = tx.date.slice(0, 7);
      intByMonth[intMonth] = (intByMonth[intMonth] || 0) + intAmount;
      const src = tx.source || 'unknown';
      interestBySource[src] = (interestBySource[src] || 0) + intAmount;
      if (tx.tax) {
        const intTax = toBase(tx.tax, tx.currency, tx.fxRate);
        taxBySource[src] = (taxBySource[src] || 0) + intTax;
        intTaxByMonth[intMonth] = (intTaxByMonth[intMonth] || 0) + intTax;
      }
    } else if (tx.type === TxType.TAX) {
      // tx.amount is a fallback for old rows.
      const canonicalTax = tx.tax !== 0 ? tx.tax : tx.amount || 0;
      const taxVal = toBase(canonicalTax, tx.currency, tx.fxRate);
      const src = tx.source || 'unknown';
      taxBySource[src] = (taxBySource[src] || 0) + taxVal;
      if (!interestTaxes.has(tx)) {
        otherTax -= taxVal;
      } else {
        const month = tx.date.slice(0, 7);
        intByMonth[month] = (intByMonth[month] || 0) + taxVal;
        intTaxByMonth[month] = (intTaxByMonth[month] || 0) + taxVal;
        totalInterest += taxVal;
        interestBySource[src] = (interestBySource[src] || 0) + taxVal;
      }
    } else if (tx.type === TxType.FEE) {
      const feeValue =
        Math.abs(toBase(tx.amount || 0, tx.currency, tx.fxRate)) +
        Math.abs(toBase(tx.fee || 0, tx.currency, tx.fxRate));
      const hasIsin = Boolean(isin);
      const target = hasIsin ? etfs[isin] : undefined;

      // Includes post-exit fees in realized P&L.
      if (target) {
        target.cost += feeValue;
        target.totalFees = (target.totalFees || 0) + feeValue;
      } else {
        standaloneFees += feeValue;
      }
    } else if (tx.type === TxType.TRANSFER) {
    }
  }

  for (const h of getHoldings()) {
    if (h.name && etfs[h.isin]) {
      etfs[h.isin].name = h.name;
    }
  }

  divHist.sort((a, b) => b.date.localeCompare(a.date));

  const intHist: IntHistEntry[] = Object.entries(intByMonth)
    .map(([month, net]) => {
      const taxRaw = intTaxByMonth[month] || 0;
      const tax = Math.abs(taxRaw);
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

export function throughLatestSnapshot(txs: Transaction[], snaps: Snapshot[]) {
  const month = snaps.at(-1)?.date.slice(0, 7);
  if (!month) return { through: txs, later: 0, month: null };
  const through = txs.filter((t) => t.date.slice(0, 7) <= month);
  const later = txs.filter((t) => t.date.slice(0, 7) > month && VALUED_TYPES.has(t.type)).length;
  return { through, later, month };
}
