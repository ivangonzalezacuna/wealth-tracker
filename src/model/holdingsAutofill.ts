import { formatEnglishDate } from '../dateFormat';
import { fmtShares } from '../utils';
import { computeCostBasis } from './costbasis';
import { ZERO_THRESHOLD } from './holdings';
import type { Holding, HoldingKind, Transaction } from '../types';

/** Months without a buy, counted from the latest buy in the ledger, after which a fund is quiet. */
const QUIET_MONTHS = 3;

export interface Proposal {
  isin: string;
  name: string;
  active: boolean;
  selected: boolean;
  reason: string;
}

/** A best guess at what a security is from its name. Bonds and derivatives need fields a name cannot give, so they come back as Other. */
export function detectKind(name: string, isin: string): HoldingKind {
  if (/^XF000/.test(isin)) return 'crypto';
  if (/\b(ETC|ETP)\b|\bPHYSICAL\b/i.test(name)) return 'etc';
  if (/\bETF\b|UCITS|\bFUND\b|\bFONDS\b|\bINDEX\b/i.test(name)) return 'fund';
  if (/\b(BITCOIN|ETHEREUM|CRYPTO|SOLANA|LITECOIN)\b/i.test(name)) return 'crypto';
  if (/\b(BONDS?|ANLEIHE|BUNDESREPUBLIK|TREASURY|KNOCK|TURBO|WARRANT|FACTOR|OPTION)\b/i.test(name))
    return 'other';
  return /^(IE|LU)[A-Z0-9]{10}$/.test(isin) ? 'fund' : 'stock';
}

const month = (date: string) =>
  formatEnglishDate(new Date(`${date}T12:00:00`), { month: 'short', year: 'numeric' });

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

/** Lists bought securities that are not holdings yet, and hints for holdings without recent buys. */
export function planAutofill(txs: Transaction[], holdings: Holding[]) {
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const basis = computeCostBasis(sorted, 'avgco');
  const buys = sorted.filter((t) => t.type === 'BUY' && t.isin);
  const latest = buys.at(-1)?.date ?? '';
  const lastBuys = new Map(buys.map((t) => [t.isin, t]));
  const known = new Set(holdings.map((h) => h.isin));
  const proposals: Proposal[] = [];
  const quiet = new Map<string, string>();

  for (const [isin, buy] of lastBuys) {
    const stale = monthsBetween(buy.date, latest) > QUIET_MONTHS;
    if (known.has(isin)) {
      if (stale) quiet.set(isin, `No buy since ${month(buy.date)}`);
      continue;
    }
    const shares = basis[isin]?.shares ?? 0;
    const held = shares >= ZERO_THRESHOLD;
    const count = fmtShares(shares);
    const unit = detectKind(buy.name || '', isin) === 'crypto' ? 'unit' : 'share';
    const amount = `${count} ${count === '1' ? unit : `${unit}s`}`;
    const sale = sorted.filter((t) => t.type === 'SELL' && t.isin === isin).at(-1);
    let reason = `${amount}, ${stale ? 'no buy since' : 'bought'} ${month(buy.date)}`;
    if (!held) reason = sale ? `Sold out ${month(sale.date)}` : 'Sold out';
    proposals.push({ isin, name: buy.name || '', active: held && !stale, selected: held, reason });
  }

  const rank = (p: Proposal) => (p.active ? 0 : p.selected ? 1 : 2);
  proposals.sort((a, b) => rank(a) - rank(b));
  return { proposals, quiet };
}

/** Cuts a name to the short-name length, using the end of the ISIN when it is already taken. */
export function uniqueShortName(base: string, isin: string, taken: Set<string>): string {
  const cut = base.slice(0, 10).trim();
  if (!taken.has(cut.toLowerCase())) return cut;
  return `${cut.slice(0, 5).trim()} ${isin.slice(-4)}`;
}
