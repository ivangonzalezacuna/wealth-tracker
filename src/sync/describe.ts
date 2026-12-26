import { formatDay, formatMonth } from '../dateFormat';
import { t } from '../i18n';
import { formatSetting, settingName } from '../model/configChanges';
import { parseGoals } from '../model/goals';
import { parsePositionKey } from '../model/snapshotPositions';
import { fmtEur2, fmtMoney2, fmtPctVal, fmtShares } from '../utils';
import { FIGURES, type Change, type Conflict, type Fields, type Rows } from './merge';

export interface ReviewRow {
  id: string;
  group: string;
  name: string;
  detail: string;
}

export interface ConflictRow extends ReviewRow {
  was: string;
  local: string;
  cloud: string;
}

export interface PendingRow extends ReviewRow {
  was: string;
  now: string;
}

type At = Pick<Conflict, 'table' | 'key' | 'field' | 'id'>;

const MONEY = new Set([
  'price',
  'amount',
  'fee',
  'tax',
  'contrib_amount',
  'extra_contrib',
  'value',
  'debt',
  'targetNetWorth',
]);
const PERCENT = new Set(['annual_return_pct', 'target_pct', 'share']);
const FLAGS = new Set(['is_primary_investment', 'locked', 'active']);
const TABLE_ORDER = [
  'snapshots',
  'transactions',
  'accounts',
  'holdings',
  'goal',
  'property',
  'settings',
];

/** Looks a row up in whichever copy still has it. */
function finder(copies: Rows[]) {
  return (table: string, key: string): Fields | undefined =>
    copies.map((rows) => rows.get(`${table}\u0000${key}`)?.fields).find(Boolean);
}

type Find = ReturnType<typeof finder>;

const text = (value: unknown): string => String(value ?? '');
const accountName = (find: Find, id: string): string => text(find('accounts', id)?.label) || id;

function holdingName(find: Find, isin: string): string {
  const holding = find('holdings', isin);
  return text(holding?.short_name) || text(holding?.name) || isin;
}

function place(find: Find, { table, key, field }: At): Omit<ReviewRow, 'id'> {
  const r = t.compare;
  const suffix = field ? ` ${r.fields[field] ?? field}` : '';
  const named = (group: string, name: string, detail = '') => ({
    group,
    name: `${name}${suffix}`,
    detail,
  });
  const row = find(table, key);
  switch (table) {
    case 'snapshots': {
      const group = r.snapshot(formatMonth(key));
      if (field === null) return { group, name: formatMonth(key), detail: '' };
      if (field === 'notes') return { group, name: r.note, detail: '' };
      const position = parsePositionKey(field);
      return {
        group,
        name: position ? holdingName(find, position.isin) : accountName(find, field),
        detail: position ? accountName(find, position.accountId) : '',
      };
    }
    case 'transactions':
      return named(
        r.transactions,
        text(row?.name) || text(row?.type),
        [formatDay(text(row?.date)), text(row?.source)].filter(Boolean).join(' · '),
      );
    case 'accounts':
      return named(r.accounts, accountName(find, key));
    case 'holdings':
      return named(r.holdings, holdingName(find, key));
    case 'goal':
      return named(r.goals, key);
    case 'property':
      return named(r.properties, text(row?.label) || key);
    default:
      return { group: r.settings, name: settingName(key), detail: '' };
  }
}

/** Goals compared as one setting still read as names and targets. */
function goalList(raw: string): string {
  return parseGoals(raw)
    .map((g) => [g.label, text(g.targetNetWorth) || t.compare.custom].filter(Boolean).join(' '))
    .join(', ');
}

function fieldValue(find: Find, at: At, value: unknown, row: Fields | undefined): string {
  const r = t.compare;
  const { table, field, key } = at;
  if (value === undefined || value === null || value === '') return r.empty;
  if (typeof value === 'object') return JSON.stringify(value);
  if (table === 'snapshots') return typeof value === 'number' ? fmtEur2(value) : text(value);
  if (table === 'settings' && key === 'goals') return goalList(text(value)) || r.empty;
  if (table === 'settings') {
    return formatSetting(key, text(value)) || r.empty;
  }
  if (FLAGS.has(field!)) return value === 1 || value === true ? t.changes.yes : t.changes.no;
  if (typeof value === 'number' && MONEY.has(field!)) {
    const currency = text(row?.currency);
    return table === 'transactions' && currency && currency !== 'EUR'
      ? fmtMoney2(value, currency)
      : fmtEur2(value);
  }
  if (typeof value === 'number' && PERCENT.has(field!)) return fmtPctVal(value, 'auto');
  if (field === 'shares') return fmtShares(Number(value));
  if (field === 'date') return formatDay(text(value));
  if (field === 'fold_into') return holdingName(find, text(value));
  return text(value);
}

/** A whole row in one short value. */
function rowValue(find: Find, at: At, row: Fields): string {
  switch (at.table) {
    case 'transactions': {
      const amount = fieldValue(find, { ...at, field: 'amount' }, row.amount, row);
      return row.shares ? `${fmtShares(Number(row.shares))} · ${amount}` : amount;
    }
    case 'goal':
      return text(row.targetNetWorth) || t.compare.custom;
    case 'property':
      return typeof row.value === 'number' ? fmtEur2(row.value) : t.compare.custom;
    case 'settings':
      return fieldValue(find, at, row.value, row);
    case 'accounts':
      return text(row.label);
    case 'holdings':
      return text(row.short_name) || text(row.name);
    default:
      return t.compare.custom;
  }
}

function shown(find: Find, at: At, value: unknown, rows: Rows, gone: string): string {
  const row = rows.get(`${at.table}\u0000${at.key}`)?.fields;
  if (at.field === null) return value ? rowValue(find, at, value as Fields) : gone;
  return fieldValue(find, at, value, row);
}

const byPlace = <T extends At>(items: T[]): T[] =>
  [...items].sort(
    (a, b) =>
      TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table) ||
      (a.table === 'snapshots' ? b.key.localeCompare(a.key) : 0),
  );

function asObject(value: unknown): Fields | null {
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Fields)
      : null;
  } catch {
    return null;
  }
}

/** For values made of several parts, shows only the parts that differ, so no choice looks alike. */
function differingParts(find: Find, c: Conflict): ((value: unknown, rows: Rows) => string) | null {
  const [local, cloud] = [asObject(c.local), asObject(c.cloud)];
  if (!local || !cloud) return null;
  const keys = [...new Set([...Object.keys(local), ...Object.keys(cloud)])].filter(
    (k) => JSON.stringify(local[k]) !== JSON.stringify(cloud[k]),
  );
  return (value, rows) => {
    const parts = asObject(value);
    if (!parts) return t.compare.missing;
    const row = rows.get(`${c.table}\u0000${c.key}`)?.fields;
    const shownRow = c.field === FIGURES ? { ...row, currency: parts.currency } : row;
    return keys
      .map((k) => {
        const part = fieldValue(find, { ...c, field: k }, parts[k], shownRow);
        return `${t.compare.fields[k] ?? k} ${part}`;
      })
      .join(' · ');
  };
}

export function describeConflicts(
  conflicts: Conflict[],
  sides: { base: Rows; local: Rows; cloud: Rows },
): ConflictRow[] {
  const find = finder([sides.local, sides.cloud, sides.base]);
  const { deleted, missing } = t.compare;
  return byPlace(conflicts).map((c) => {
    const parts = c.field === null ? null : differingParts(find, c);
    const value = (side: 'base' | 'local' | 'cloud', gone: string) =>
      parts ? parts(c[side], sides[side]) : shown(find, c, c[side], sides[side], gone);
    return {
      id: c.id,
      ...place(find, c),
      was: value('base', missing),
      local: value('local', deleted),
      cloud: value('cloud', deleted),
    };
  });
}

export function describeChanges(changes: Change[], before: Rows, after: Rows): PendingRow[] {
  const find = finder([after, before]);
  const { deleted, added } = t.compare;
  return byPlace(changes).map((c) => ({
    id: c.id,
    ...place(find, c),
    was: shown(find, c, c.before, before, added),
    now: shown(find, c, c.after, after, deleted),
  }));
}
