import { t } from '../i18n';
import { formatDate } from '../dateFormat';
import { fmtShares } from '../utils';
import { computeCostBasis } from './costbasis';
import { ZERO_THRESHOLD } from './holdings';
import type { Holding, HoldingKind, Transaction } from '../types';

const QUIET_MONTHS = 3;

export interface Proposal {
  isin: string;
  name: string;
  active: boolean;
  selected: boolean;
  reason: string;
}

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
  formatDate(new Date(`${date}T12:00:00`), { month: 'short', year: 'numeric' });

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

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
      if (stale) quiet.set(isin, t.autofill.noBuySince(month(buy.date)));
      continue;
    }
    const shares = basis[isin]?.shares ?? 0;
    const held = shares >= ZERO_THRESHOLD;
    const count = fmtShares(shares);
    const amount = t.autofill.shares(count, detectKind(buy.name || '', isin) === 'crypto');
    const sale = sorted.filter((t) => t.type === 'SELL' && t.isin === isin).at(-1);
    let reason = (stale ? t.autofill.stale : t.autofill.bought)(amount, month(buy.date));
    if (!held) reason = t.autofill.soldOut(sale ? month(sale.date) : '');
    proposals.push({ isin, name: buy.name || '', active: held && !stale, selected: held, reason });
  }

  const rank = (p: Proposal) => (p.active ? 0 : p.selected ? 1 : 2);
  proposals.sort((a, b) => rank(a) - rank(b));
  return { proposals, quiet };
}

export function uniqueShortName(base: string, isin: string, taken: Set<string>): string {
  const cut = base.slice(0, 10).trim();
  if (!taken.has(cut.toLowerCase())) return cut;
  return `${cut.slice(0, 5).trim()} ${isin.slice(-4)}`;
}
