import { t } from '../i18n';
import { detailFieldHtml, summaryListHtml, type SummaryItem } from '../ui/dialogParts';
import { txTypeLabel } from '../model/txTypeLabel';
import { fmtTxMoney } from '../views/log';
import { esc, fmtDay, fmtEur2, fmtMon, fmtShares, snapTotal } from '../utils';
import { TxType, type Snapshot, type Transaction } from '../types';

const LIST_LIMIT = 5;

const grid = (fields: string[]) => `<div class="hold-detail">${fields.join('')}</div>`;

export function txDetailsHtml(tx: Transaction): string {
  const split = tx.type === TxType.SPLIT;
  const money = (value: number) => esc(fmtTxMoney(value, tx.currency));
  const name = tx.name || tx.isin;
  const fields: string[] = [];
  if (name) fields.push(detailFieldHtml(t.log.columns.name, esc(name)));
  fields.push(detailFieldHtml(t.log.columns.date, fmtDay(tx.date)));
  if (!split)
    fields.push(
      detailFieldHtml(t.log.columns.amount, money(tx.amount || 0), {
        tone: (tx.amount || 0) < 0 ? 'neg' : 'pos',
      }),
    );
  if (tx.shares)
    fields.push(
      detailFieldHtml(split ? t.log.detail.sharesAdded : t.log.detail.shares, fmtShares(tx.shares)),
    );
  if (tx.price) fields.push(detailFieldHtml(t.log.detail.price, money(tx.price)));
  if (tx.fee) fields.push(detailFieldHtml(t.log.detail.fee, money(tx.fee)));
  if (tx.tax) fields.push(detailFieldHtml(t.log.detail.tax, money(tx.tax)));
  if (tx.note) fields.push(detailFieldHtml(t.log.columns.note, esc(tx.note), { wide: true }));
  return grid(fields);
}

export function snapDetailsHtml(snap: Snapshot, previous: Snapshot | undefined): string {
  const fields = [detailFieldHtml(t.editor.netWorth, fmtEur2(snapTotal(snap)))];
  if (previous) {
    const change = snapTotal(snap) - snapTotal(previous);
    fields.push(
      detailFieldHtml(
        t.log.changeSince(fmtMon(previous.date)),
        `${change > 0 ? '+' : ''}${fmtEur2(change)}`,
      ),
    );
  }
  if (snap.notes) fields.push(detailFieldHtml(t.log.columns.note, esc(snap.notes), { wide: true }));
  return grid(fields);
}

function newestFirst<T extends { date: string }>(rows: T[], item: (row: T) => SummaryItem): string {
  const shown = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, LIST_LIMIT);
  const rest = rows.length - shown.length;
  return summaryListHtml(shown.map(item), rest > 0 ? t.snapshot.andMore(rest) : undefined);
}

export function txListHtml(txs: Transaction[]): string {
  return newestFirst(txs, (tx) => ({
    name: `${txTypeLabel(tx.type)} · ${fmtDay(tx.date)}`,
    detail: tx.name || tx.isin,
    value:
      tx.type === TxType.SPLIT
        ? t.log.shares(fmtShares(tx.shares))
        : fmtTxMoney(tx.amount || 0, tx.currency),
  }));
}

export function snapListHtml(snaps: Snapshot[]): string {
  return newestFirst(snaps, (snap) => ({
    name: fmtMon(snap.date),
    detail: snap.notes,
    value: fmtEur2(snapTotal(snap)),
  }));
}
