import { formatDay, formatMonth } from '../dateFormat';
import { t } from '../i18n';
import { shortAccountType } from '../model/accountTypes';
import { parseAlertSettings } from '../model/alerts';
import {
  accountStatusText,
  formatSetting,
  holdingValueText,
  settingName,
} from '../model/configChanges';
import { INTERVAL_LABELS } from '../model/contributions';
import { parseGoalAmount, parseGoals } from '../model/goals';
import { KINDS } from '../model/holdingKinds';
import { parseProperties, PROPERTIES_KEY } from '../model/properties';
import { SNAPSHOT_MAPPINGS_KEY } from '../import/snapshotMapping';
import { txTypeLabel } from '../model/txTypeLabel';
import { sourceLabel } from '../import/profiles/index';
import { parsePositionKey } from '../model/snapshotPositions';
import type { Account, GoalMilestone, HoldingKind } from '../types';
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
  'monthlyPayment',
  'extra_contrib',
  'value',
  'debt',
  'targetNetWorth',
]);
const PERCENT = new Set(['annual_return_pct', 'annualRate', 'target_pct', 'share']);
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
        text(row?.name) || txTypeLabel(text(row?.type)),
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

function parsedJson(value: unknown): unknown {
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return null;
  }
}

function asObject(value: unknown): Fields | null {
  const parsed = parsedJson(value);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Fields) : null;
}

function milestoneList(value: unknown): string {
  return (Array.isArray(value) ? (value as GoalMilestone[]).filter(Boolean) : [])
    .map((m) => {
      const amount = parseGoalAmount(String(m.targetAmount ?? ''));
      return [
        m.label,
        Number.isFinite(amount) ? fmtEur2(amount) : '',
        m.targetDate ? formatMonth(m.targetDate) : '',
      ]
        .filter(Boolean)
        .join(' ');
    })
    .join(', ');
}

const detailFields = (kind: string) => KINDS[kind as HoldingKind]?.fields ?? [];

function detailText(kind: HoldingKind, key: string, value: unknown): string {
  if (!KINDS[kind]) return text(value) || t.compare.empty;
  const check = detailFields(kind).find((f) => f.key === key)?.type === 'check';
  const raw = check ? (value ? '1' : '') : text(value);
  return holdingValueText(kind, key, raw) || t.compare.empty;
}

const leaves = (value: unknown): unknown[] =>
  value && typeof value === 'object' ? Object.values(value).flatMap(leaves) : [value];

/** Each source with what it maps to, account ids read as names. */
function mappingList(find: Find, mappings: unknown): string {
  return Object.entries(asObject(mappings) ?? {})
    .map(([source, mapping]) => {
      const parts = leaves(mapping).map(
        (leaf) => t.compare.mappingModes[text(leaf)] ?? accountName(find, text(leaf)),
      );
      const profile = source.split(':')[0].replace(/-/g, '_');
      return `${sourceLabel(profile)}: ${parts.join(' ')}`;
    })
    .join(', ');
}

function propertyList(raw: string): string {
  try {
    return parseProperties(raw)
      .map((p) => `${p.label} ${fmtEur2(p.value)}`)
      .join(', ');
  } catch {
    return '';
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
  if (field === 'counts')
    return value === 'cash' ? t.dialogs.goal.countsCash : t.dialogs.goal.countsAll;
  if (value === undefined || value === null || value === '') return r.empty;
  if (field === 'milestones') return milestoneList(value) || r.empty;
  if (field === 'mortgageTerms') {
    const terms = value as Fields;
    return `${fmtPctVal(Number(terms.annualRate), 'auto')} · ${fmtEur2(Number(terms.monthlyPayment))}`;
  }
  if (field === 'mortgage') return r.mortgage[text(value)] ?? text(value);
  if (field === 'use')
    return (t.property.uses as Record<string, string>)[text(value)] ?? text(value);
  if (field === 'type' && table === 'transactions') return txTypeLabel(text(value));
  if (field === 'valueDate' || field === 'debtDate') return formatDay(text(value));
  if (field === 'targetDate') return formatMonth(text(value));
  if (field === 'targetNetWorth') {
    const amount = parseGoalAmount(text(value));
    return Number.isFinite(amount) ? fmtEur2(amount) : text(value);
  }
  if (field === 'closed_periods_json') {
    const periods = parsedJson(value);
    return Array.isArray(periods)
      ? accountStatusText(periods as Account['closedPeriods'])
      : r.empty;
  }
  if (field === 'money_type') return shortAccountType(text(value));
  if (field === 'contrib_interval') return INTERVAL_LABELS[text(value) as 'monthly'] ?? text(value);
  if (field === 'kind') return KINDS[text(value) as HoldingKind]?.label ?? text(value);
  if (typeof value === 'object') return JSON.stringify(value);
  if (table === 'snapshots') return typeof value === 'number' ? fmtEur2(value) : text(value);
  if (table === 'settings' && key === 'goals') return goalList(text(value)) || r.empty;
  if (table === 'settings' && key === PROPERTIES_KEY) return propertyList(text(value)) || r.empty;
  if (table === 'settings' && key === SNAPSHOT_MAPPINGS_KEY) {
    return mappingList(find, asObject(value)?.mappings) || r.empty;
  }
  if (table === 'settings' && key === 'alerts') {
    return fmtPctVal(parseAlertSettings(text(value)).driftThresholdPct, 'auto');
  }
  if (table === 'settings' && key === 'fx_integration_enabled') {
    return value === '1' ? t.changes.yes : t.changes.no;
  }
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
      return row.targetNetWorth
        ? fieldValue(find, { ...at, field: 'targetNetWorth' }, row.targetNetWorth, row)
        : t.compare.custom;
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

/** For values made of several parts, shows only the parts that differ, so no two look alike. */
function differingParts(
  find: Find,
  at: At,
  one: unknown,
  other: unknown,
): ((value: unknown, rows: Rows) => string) | null {
  // Settings have their own wording for the whole value.
  if (at.table === 'settings') return null;
  const [a, b] = [asObject(one), asObject(other)];
  if (!a || !b) return null;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );
  return (value, rows) => {
    const parts = asObject(value);
    if (!parts) return t.compare.missing;
    const row = rows.get(`${at.table}\u0000${at.key}`)?.fields;
    const shownRow = at.field === FIGURES ? { ...row, currency: parts.currency } : row;
    const kind = text(row?.kind) as HoldingKind;
    const fields = detailFields(kind);
    return (
      keys
        .filter((k) => at.field !== 'details' || !KINDS[kind] || fields.some((f) => f.key === k))
        .map((k) => {
          if (at.field === 'details') {
            const label = fields.find((f) => f.key === k)?.label ?? k;
            return `${label} ${detailText(kind, k, parts[k])}`;
          }
          const part = fieldValue(find, { ...at, field: k }, parts[k], shownRow);
          return `${t.compare.fields[k] ?? k} ${part}`;
        })
        .join(' · ') || t.compare.empty
    );
  };
}

export function describeConflicts(
  conflicts: Conflict[],
  sides: { base: Rows; local: Rows; cloud: Rows },
): ConflictRow[] {
  const find = finder([sides.local, sides.cloud, sides.base]);
  const { deleted, missing } = t.compare;
  return byPlace(conflicts).map((c) => {
    const parts = c.field === null ? null : differingParts(find, c, c.local, c.cloud);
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
  const listed = changes.filter(
    (c) => !(c.table === 'settings' && c.field === null && (c.after as Fields)?.value === '[]'),
  );
  return byPlace(listed).map((c) => {
    const parts = c.field === null ? null : differingParts(find, c, c.before, c.after);
    return {
      id: c.id,
      ...place(find, c),
      was: parts ? parts(c.before, before) : shown(find, c, c.before, before, added),
      now: parts ? parts(c.after, after) : shown(find, c, c.after, after, deleted),
    };
  });
}
