import { t } from '../i18n';
/** The Review step's list: totals, accounts by type and each depot's holdings. */
import { parsePositionKey } from '../model/snapshotPositions';
import { ACCOUNT_TYPES, shortAccountType } from '../model/accountTypes';
import { ROW_DISCLOSURE_ICON } from '../views/icons';
import { esc, fmtEur2, fmtMon } from '../utils';
import type { Snapshot } from '../types';

export interface SnapshotReviewList {
  snapshot: Snapshot;
  /** The saved month before this one; without it there is no change column. */
  previous?: Snapshot;
  accounts: Array<{ key: string; label: string; type: string }>;
  closed: Set<string>;
  replacing: boolean;
  holdingName: (key: string) => string;
  /** Where an imported value came from, or ''. */
  provenance: (key: string) => string;
  /** The amount as entered in its own currency, or ''. */
  original: (key: string) => string;
}

/** "Oct", or "Dec 2025" when the other month is in another year. */
function shortMonth(month: string, current: string): string {
  return month.slice(0, 4) === current.slice(0, 4) ? fmtMon(month).slice(0, 3) : fmtMon(month);
}

export function renderSnapshotReviewList(opts: SnapshotReviewList): string {
  const { snapshot, previous, accounts, closed } = opts;
  const num = (key: string) => Number(snapshot[key]) || 0;
  const month = snapshot.date;
  const change = (key: string): string => {
    if (!previous) return '';
    if (typeof previous[key] !== 'number') return t.review.new;
    const diff = Math.round(num(key) - Number(previous[key]));
    if (!diff) return t.review.noChange;
    const amount = Math.abs(diff).toLocaleString('de-DE');
    return `<span class="${diff > 0 ? 'pos' : 'neg'}">${diff > 0 ? '+' : '−'}${amount} €</span>`;
  };
  const row = (name: string, value: string, delta = '', key = ''): string => {
    const notes = key ? [opts.original(key), opts.provenance(key)] : [];
    const small = notes
      .filter(Boolean)
      .map((note) => `<small>${note}</small>`)
      .join('');
    return `<div class="snapd-row"><span class="snapd-row-name">${name}${small}</span><span class="snapd-row-change">${delta}</span><span class="snapd-row-value">${value}</span></div>`;
  };
  const fold = (summary: string, body: string, open = false): string =>
    `<details class="snapd-depot"${open ? ' open' : ''}><summary>${summary}</summary><div class="snapd-depot-rows">${body}</div></details>`;

  const listed = accounts.filter((a) => typeof snapshot[a.key] === 'number');
  const isClosed = (a: { key: string }) => closed.has(a.key) && num(a.key) === 0;
  const holdingKeys = Object.keys(snapshot).filter(
    (key) => typeof snapshot[key] === 'number' && parsePositionKey(key),
  );

  const account = (a: (typeof accounts)[number]): string => {
    const keys = holdingKeys.filter((key) => parsePositionKey(key)!.accountId === a.key);
    if (!keys.length) return row(esc(a.label), fmtEur2(num(a.key)), change(a.key), a.key);
    const rest = num(a.key) - keys.reduce((sum, key) => sum + num(key), 0);
    const holdings = keys
      .map((key) => row(esc(opts.holdingName(key)), fmtEur2(num(key)), change(key), key))
      .join('');
    const count = t.review.holdingCount(keys.length);
    return fold(
      row(
        `${esc(a.label)}<small>${count}${ROW_DISCLOSURE_ICON}</small>`,
        fmtEur2(num(a.key)),
        change(a.key),
        a.key,
      ),
      holdings +
        row(
          t.review.cashOrOther,
          rest < -0.005 ? `<span class="neg">${fmtEur2(rest)}</span>` : fmtEur2(rest),
        ),
      keys.length <= 10 && [a.key, ...keys].some((key) => opts.provenance(key)),
    );
  };

  const total = listed.reduce((sum, a) => sum + num(a.key), 0);
  let versus = '';
  if (previous) {
    const diff = total - accounts.reduce((sum, a) => sum + (Number(previous[a.key]) || 0), 0);
    versus = t.editor.versus(`${diff > 0 ? '+' : ''}${fmtEur2(diff)}`, esc(fmtMon(previous.date)));
  }
  const known = ACCOUNT_TYPES.map((t) => t.value);
  const groups = [...new Set([...known, ...listed.map((a) => a.type)])]
    .map((type) => {
      const members = listed.filter((a) => a.type === type && !isClosed(a));
      if (!members.length) return '';
      const sum = members.reduce((acc, a) => acc + num(a.key), 0);
      return `<div class="snapd-group"><div class="snapd-group-head"><span class="section-label">${esc(shortAccountType(type) || t.editor.other)}</span><span class="note">${fmtEur2(sum)}</span></div>${members.map(account).join('')}</div>`;
    })
    .join('');
  const gone = listed.filter(isClosed);

  return `<div class="snapd-list"><div class="snapd-total">
      <span class="note">${t.review.netWorthAfter}</span><strong>${fmtEur2(total)}</strong>
      <span class="note">${versus}</span><span class="note snapd-total-replace">${opts.replacing ? t.review.replaces(esc(fmtMon(month).slice(0, 3))) : ''}</span>
    </div>
    ${previous ? `<div class="snapd-row snapd-row-head"><span></span><span class="snapd-row-change">${t.review.versus(esc(shortMonth(previous.date, month)))}</span><span class="snapd-row-value">${esc(fmtMon(month))}</span></div>` : ''}
    ${groups}
    ${gone.length ? fold(row(`${t.review.closedAccounts(gone.length)}${ROW_DISCLOSURE_ICON}`, t.review.savedAsZero), gone.map((a) => row(esc(a.label), fmtEur2(0))).join('')) : ''}</div>`;
}
