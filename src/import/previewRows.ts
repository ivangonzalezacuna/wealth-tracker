import { TxType } from '../types';
import type { Transaction } from '../types';
import { isAmended, txKey } from '../db/repositories/transactions';
import { ZERO_THRESHOLD } from '../model/holdings';
import { shiftMonth } from '../model/monthCalendar';

type PreviewRowStatus = 'new' | 'duplicate' | 'changed';

export interface PreviewRow {
  idx: number;
  tx: Transaction;
  status: PreviewRowStatus;
  unmapped: boolean;
  numberError: boolean;
  /** A typed-in transaction has the same date, type, security and amount. */
  likelyTyped: boolean;
  /** An earlier import may already hold this amount inside a monthly total. */
  maybeStored: boolean;
}

const CANONICAL_TYPES = new Set<string>(Object.values(TxType));

export function isCanonicalType(type: string): boolean {
  return CANONICAL_TYPES.has(type);
}

const sumOf = (rows: Transaction[]) => rows.reduce((sum, t) => sum + t.amount, 0);

/**
 * Earlier versions stored N26 interest as one total per month. Rows such a total provably
 * contains are `covered`; where that cannot be told, they are `unsure`.
 */
function monthlyInterestRows(existing: Transaction[], incoming: Transaction[]) {
  const covered = new Set<Transaction>();
  const unsure = new Set<Transaction>();
  const n26 = (t: Transaction, type: Transaction['type']) => t.source === 'n26' && t.type === type;
  const legacy = existing.filter((t) => n26(t, TxType.INTEREST) && !t.id?.endsWith('~d'));
  const byMonth = new Map<string, Transaction[]>();
  for (const tx of incoming.filter((t) => n26(t, TxType.INTEREST))) {
    const month = tx.date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), tx]);
  }
  for (const [month, rows] of byMonth) {
    const stored = legacy.filter((t) => t.date.startsWith(month));
    if (!stored.length) continue;
    rows.sort((a, b) => a.date.localeCompare(b.date));
    const total = sumOf(stored);
    const matches = (part: Transaction[]) => Math.abs(sumOf(part) - total) < 0.005;
    // The total is dated by the first row of its file, oldest or newest first.
    const at = rows.findIndex((t) => t.date === stored[0].date);
    const runs = [rows];
    if (at >= 0) {
      for (let end = at + 1; end <= rows.length; end++) runs.push(rows.slice(at, end));
      for (let start = at; start >= 0; start--) runs.push(rows.slice(start, at + 1));
    }
    const found = runs.find(matches);
    if (found) found.forEach((t) => covered.add(t));
    else rows.forEach((t) => unsure.add(t));
  }
  // A tax row on its own may already sit inside a stored interest row.
  for (const tx of incoming.filter((t) => n26(t, TxType.TAX))) {
    const month = tx.date.slice(0, 7);
    const months = [month, shiftMonth(month, -1)];
    if (
      existing.some(
        (t) => n26(t, TxType.INTEREST) && t.tax !== 0 && months.includes(t.date.slice(0, 7)),
      )
    )
      unsure.add(tx);
  }
  return { covered, unsure };
}

export function classifyPreviewRows(
  existing: Transaction[],
  incoming: Transaction[],
  numberErrorRows?: ReadonlySet<Transaction>,
): PreviewRow[] {
  const stored = new Map(existing.map((t) => [txKey(t), t]));
  const monthly = monthlyInterestRows(existing, incoming);
  const typed = existing.filter((t) => t.source === 'manual');
  const takeTyped = (tx: Transaction): boolean => {
    const at = typed.findIndex(
      (t) =>
        t.date === tx.date &&
        t.type === tx.type &&
        (t.isin || '') === (tx.isin || '') &&
        (t.currency || 'EUR') === (tx.currency || 'EUR') &&
        Math.abs(t.amount - tx.amount) < 0.01,
    );
    if (at >= 0) typed.splice(at, 1);
    return at >= 0;
  };
  return incoming.map((tx, idx) => {
    const match = stored.get(txKey(tx));
    return {
      idx,
      tx,
      status: monthly.covered.has(tx)
        ? 'duplicate'
        : !match
          ? 'new'
          : isAmended(match, tx)
            ? 'changed'
            : 'duplicate',
      unmapped: !isCanonicalType(tx.type),
      numberError: !!numberErrorRows?.has(tx),
      maybeStored: !match && monthly.unsure.has(tx),
      likelyTyped: !match && !monthly.covered.has(tx) && takeTyped(tx),
    };
  });
}

/** Unknown types and unreadable numbers would corrupt the ledger. */
export function defaultExcluded(rows: PreviewRow[]): Set<number> {
  return new Set(
    rows
      .filter((r) => r.status === 'new' && (r.unmapped || r.numberError || r.maybeStored))
      .map((r) => r.idx),
  );
}

export function findOversells(existing: Transaction[], incoming: Transaction[]): Set<Transaction> {
  const incomingSet = new Set(incoming);
  const merged = [...existing, ...incoming].sort((a, b) => a.date.localeCompare(b.date));
  const held = new Map<string, number>();
  const incomingSells = new Map<string, Transaction[]>();
  const flagged = new Set<Transaction>();
  for (const tx of merged) {
    const isin = tx.isin;
    if (!isin) continue;
    const shares = held.get(isin) ?? 0;
    if (tx.type === TxType.BUY) {
      const n = Math.abs(tx.shares || 0);
      if (n > 0) held.set(isin, shares + n);
    } else if (tx.type === TxType.SPLIT) {
      const ratio = Number(tx.shares);
      if (Number.isFinite(ratio) && ratio > ZERO_THRESHOLD && shares > 0)
        held.set(isin, shares * ratio);
    } else if (tx.type === TxType.SELL) {
      const n = Math.abs(tx.shares || 0);
      if (n <= 0) continue;
      if (incomingSet.has(tx)) {
        if (n > shares + ZERO_THRESHOLD) {
          flagged.add(tx);
          continue;
        }
        const list = incomingSells.get(isin) ?? [];
        list.push(tx);
        incomingSells.set(isin, list);
      } else if (n > shares + ZERO_THRESHOLD) {
        for (const sell of incomingSells.get(isin) ?? []) flagged.add(sell);
        continue;
      }
      held.set(isin, Math.max(0, shares - n));
    }
  }
  return flagged;
}
