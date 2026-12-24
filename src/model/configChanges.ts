/**
 * What a save changed, as label plus old and new value, for the change history.
 * Rows store message keys and raw values, so they read in whatever language shows them.
 * Numbers and names are stored as text: they look the same in every language.
 */

import { formatMonth } from '../dateFormat';
import { t } from '../i18n';
import type { Account, GoalMilestone, Holding, HoldingKind, NamedGoal, Settings } from '../types';
import { fmt, fmtPctVal } from '../utils';
import { shortAccountType } from './accountTypes';
import { INTERVAL_LABELS } from './contributions';
import { parseAlertSettings } from './alerts';
import { DD_STRATEGY_LABELS } from './forecast';
import { parseGoalAmount, parseGoals } from './goals';
import { KINDS, kindFields, valueLabel } from './holdingKinds';
import { parseProperties, PROPERTIES_KEY } from './properties';

export type ChangeArea = 'Accounts' | 'Holdings' | 'Planning' | 'Backup' | 'Other';

/** A row as shown. */
export interface ConfigChange {
  area: ChangeArea;
  label: string;
  before?: string;
  after?: string;
}

/** Text that depends on the language is stored as its kind and raw parts. */
export type ChangeValue =
  | string
  | [
      'yesNo' | 'month' | 'interval' | 'method' | 'strategy' | 'accountType' | 'kind' | 'status',
      string,
      string?,
    ]
  | ['holding', HoldingKind, string, string];

type NamedKey =
  | 'accountAdded'
  | 'accountRemoved'
  | 'holdingAdded'
  | 'holdingRemoved'
  | 'goalAdded'
  | 'goalRemoved'
  | 'propertyAdded'
  | 'propertyRemoved'
  | 'milestonesChanged'
  | 'detailsChanged';

export type ChangeLabel =
  | [NamedKey, string]
  | ['field', string, keyof typeof t.changes.fields]
  | ['holdingDetail', string, HoldingKind, string]
  | ['setting' | 'settingChanged', string]
  | ['backupDownloaded' | 'restored'];

/** A row as stored in the summary column, next to its area. */
export interface StoredChange {
  area: ChangeArea;
  text: ChangeLabel;
  before?: ChangeValue;
  after?: ChangeValue;
}

const yesNo = (v: unknown): ChangeValue => ['yesNo', v ? '1' : ''];

const money = (n: number): string => fmt(n, Number.isInteger(n) ? 0 : 2);

export function settingName(key: string): string {
  return t.changes.settings[key] ?? key;
}

function holdingValueText(kind: HoldingKind, key: string, value: string): string {
  const field = kindFields(kind).find((f) => f.key === key);
  if (field?.type === 'check') return field.toggle[value ? 0 : 1];
  if (!value) return '';
  if (field?.type === 'number') return `${value.replace('.', ',')} ${field.unit}`;
  return valueLabel(kind, key, value);
}

function valueText(value: ChangeValue): string {
  if (typeof value === 'string') return value;
  if (value[0] === 'holding') return holdingValueText(value[1], value[2], value[3]);
  const [type, raw, month] = value;
  switch (type) {
    case 'yesNo':
      return raw ? t.changes.yes : t.changes.no;
    case 'month':
      return raw ? formatMonth(raw) : '';
    case 'interval':
      return INTERVAL_LABELS[raw as keyof typeof INTERVAL_LABELS] ?? raw;
    case 'method':
      return raw === 'avgco' ? t.changes.averageCost : raw.toUpperCase();
    case 'strategy':
      return (DD_STRATEGY_LABELS as Record<string, string>)[raw] ?? raw;
    case 'accountType':
      return shortAccountType(raw);
    case 'kind':
      return KINDS[raw as HoldingKind]?.label ?? raw;
    case 'status':
      if (raw === 'open') return t.changes.open;
      return raw === 'reopened'
        ? t.changes.reopenedFrom(formatMonth(month!))
        : t.changes.closedFrom(formatMonth(month!));
  }
}

function labelText(text: ChangeLabel): string {
  switch (text[0]) {
    case 'field':
      return t.changes.field(text[1], t.changes.fields[text[2]]);
    case 'holdingDetail': {
      const [, name, kind, key] = text;
      const label = kindFields(kind).find((f) => f.key === key)?.label ?? key;
      return t.changes.field(name, label);
    }
    case 'setting':
      return settingName(text[1]);
    case 'settingChanged':
      return t.changes.settingChanged(settingName(text[1]));
    case 'backupDownloaded':
    case 'restored':
      return t.changes[text[0]];
    default:
      return t.changes[text[0]](text[1]);
  }
}

export function renderChange({ area, text, before, after }: StoredChange): ConfigChange {
  return {
    area,
    label: labelText(text),
    ...(before === undefined ? {} : { before: valueText(before) }),
    ...(after === undefined ? {} : { after: valueText(after) }),
  };
}

type Format = (value: string) => ChangeValue;

const asMoney: Format = (v) => (v ? money(Number(v)) : '');
const asPct: Format = (v) => (v ? fmtPctVal(Number(v), 'auto') : '');
const asMonth: Format = (v) => ['month', v];
const asInterval: Format = (v) => ['interval', v];

interface SettingDef {
  format: Format;
  /** What the app uses while the key is unset. */
  fallback?: string;
}

const SETTINGS: Record<string, SettingDef> = {
  monthly_contrib_budget: { format: asMoney },
  contribution_interval: { format: asInterval, fallback: 'monthly' },
  calibration_interval: { format: asInterval, fallback: 'monthly' },
  costBasisMethod: { format: (v) => ['method', v], fallback: 'avgco' },
  riskFreeRate: { format: asPct, fallback: '2' },
  nw_inflation_rate: { format: asPct },
  dd_retirement_date: { format: asMonth },
  dd_strategy: { format: (v) => ['strategy', v] },
  dd_withdrawal_fixed: { format: asMoney },
  dd_withdrawal_four_pct: { format: asMoney },
  dd_withdrawal_pct: { format: asPct },
  dd_retired_withdrawal_fixed: { format: asMoney },
  dd_retired_withdrawal_four_pct: { format: asMoney },
  dd_retired_withdrawal_pct: { format: asPct },
  dd_return_pct: { format: asPct },
  dd_retired: { format: (v) => yesNo(v === '1'), fallback: '0' },
  dd_retired_since: { format: asMonth },
};

/** Internal bookkeeping and the integration toggle stay out of the history. */
export const UNLOGGED_SETTINGS: ReadonlySet<string> = new Set([
  'ui_collapse_state',
  'retired_account_ids',
  'fx_integration_enabled',
  'dd_withdrawal_param',
]);

export function settingArea(key: string): ChangeArea {
  if (key === 'last_backup_at') return 'Backup';
  return key in SETTINGS || key === 'goals' ? 'Planning' : 'Other';
}

export function formatSetting(key: string, value: string): string {
  return valueText(SETTINGS[key]?.format(value) ?? value);
}

/** A changed value, or nothing when both read the same. */
function changed(
  area: ChangeArea,
  text: ChangeLabel,
  before: ChangeValue,
  after: ChangeValue,
): StoredChange[] {
  return valueText(before) === valueText(after) ? [] : [{ area, text, before, after }];
}

/** Pairs two lists by key into added, removed and per-item changes. */
function diffLists<T>(
  previous: T[],
  next: T[],
  key: (item: T) => string,
  added: (item: T) => StoredChange,
  removed: (item: T) => StoredChange,
  edited: (before: T, after: T) => StoredChange[],
): StoredChange[] {
  const old = new Map(previous.map((item) => [key(item), item]));
  const kept = new Set(next.map(key));
  return [
    ...next.flatMap((item) => {
      const before = old.get(key(item));
      return before ? edited(before, item) : [added(item)];
    }),
    ...previous.filter((item) => !kept.has(key(item))).map(removed),
  ];
}

function accountStatus(account: Account): ChangeValue {
  const last = account.closedPeriods?.at(-1);
  if (!last) return ['status', 'open'];
  return last.reopenedFromMonth
    ? ['status', 'reopened', last.reopenedFromMonth]
    : ['status', 'closed', last.closedFromMonth];
}

const ACCOUNT_FIELDS: [keyof typeof t.changes.fields, (a: Account) => ChangeValue][] = [
  ['name', (a) => a.label],
  ['type', (a) => ['accountType', a.moneyType || '']],
  ['institution', (a) => a.institution || ''],
  ['country', (a) => a.country || ''],
  ['group', (a) => a.group || ''],
  ['colour', (a) => a.color || ''],
  ['primary', (a) => yesNo(a.isPrimaryInvestment)],
  ['yearlyReturn', (a) => fmtPctVal(a.annualReturnPct || 0, 'auto')],
  ['contribution', (a) => money(a.contribAmount || 0)],
  ['contributionInterval', (a) => asInterval(a.contribInterval || 'monthly')],
  ['extraContribution', (a) => money(a.extraContrib || 0)],
  ['locked', (a) => yesNo(a.locked)],
  ['lockedUntil', (a) => a.lockedUntil || ''],
  ['currency', (a) => a.currency || 'EUR'],
  ['status', accountStatus],
];

export function diffAccounts(previous: Account[], next: Account[]): StoredChange[] {
  const area = 'Accounts';
  return diffLists(
    previous,
    next,
    (a) => a.id || a.key || a.label,
    (a) => ({ area, text: ['accountAdded', a.label] }),
    (a) => ({ area, text: ['accountRemoved', a.label] }),
    (before, after) =>
      ACCOUNT_FIELDS.flatMap(([field, read]) =>
        changed(area, ['field', after.label, field], read(before), read(after)),
      ),
  );
}

const holdingTitle = (h: Holding): string => h.shortName || h.name || h.isin;

function holdingValue(holding: Holding, key: string): ChangeValue {
  const value = (holding as unknown as Record<string, unknown>)[key];
  const check = kindFields(holding.kind).find((f) => f.key === key)?.type === 'check';
  const raw = check ? (value ? '1' : '') : String(value ?? '');
  return ['holding', holding.kind, key, raw];
}

export function diffHoldings(previous: Holding[], next: Holding[]): StoredChange[] {
  const area = 'Holdings';
  return diffLists(
    previous,
    next,
    (h) => h.isin,
    (h) => ({ area, text: ['holdingAdded', holdingTitle(h)] }),
    (h) => ({ area, text: ['holdingRemoved', holdingTitle(h)] }),
    (before, after) => {
      const row = (field: keyof typeof t.changes.fields, a: ChangeValue, b: ChangeValue) =>
        changed(area, ['field', holdingTitle(after), field], a, b);
      const target = (h: Holding) => (h.targetPct ? fmtPctVal(h.targetPct, 'auto') : '');
      const details =
        before.kind === after.kind
          ? kindFields(after.kind).flatMap((f) =>
              changed(
                area,
                ['holdingDetail', holdingTitle(after), after.kind, f.key],
                holdingValue(before, f.key),
                holdingValue(after, f.key),
              ),
            )
          : row('type', ['kind', before.kind], ['kind', after.kind]);
      return [
        ...row('name', before.name, after.name),
        ...row('shortName', before.shortName, after.shortName),
        ...row('target', target(before), target(after)),
        ...row('active', yesNo(before.active), yesNo(after.active)),
        ...row('colour', before.color, after.color),
        ...row('foldsInto', before.foldInto, after.foldInto),
        ...row('notes', before.notes || '', after.notes || ''),
        ...details,
      ];
    },
  );
}

function goalAmount(goal: NamedGoal | GoalMilestone): string {
  const raw = 'targetNetWorth' in goal ? goal.targetNetWorth : (goal as GoalMilestone).targetAmount;
  const amount = parseGoalAmount(String(raw ?? ''));
  return Number.isFinite(amount) && amount > 0 ? money(amount) : '';
}

/** Goals have no id: one that changed its name in place is paired with its old self. */
function diffGoals(previous: string, next: string): StoredChange[] {
  const area = 'Planning';
  const old = parseGoals(previous);
  const goals = parseGoals(next);
  const oldNames = new Set(old.map((g) => g.label));
  const names = new Set(goals.map((g) => g.label));
  const renamed = new Map<NamedGoal, string>();
  if (old.length === goals.length)
    goals.forEach((g, i) => {
      if (!oldNames.has(g.label) && !names.has(old[i].label)) renamed.set(g, old[i].label);
    });
  const milestones = (g: NamedGoal) =>
    JSON.stringify(
      (g.milestones ?? []).map((m) => [goalAmount(m), m.targetDate || '', m.label || '']),
    );
  return diffLists(
    old,
    goals,
    (g) => renamed.get(g) ?? g.label,
    (g) => ({ area, text: ['goalAdded', g.label], after: goalAmount(g) }),
    (g) => ({ area, text: ['goalRemoved', g.label], before: goalAmount(g) }),
    (before, after) => [
      ...changed(area, ['field', before.label, 'name'], before.label, after.label),
      ...changed(area, ['field', after.label, 'target'], goalAmount(before), goalAmount(after)),
      ...changed(
        area,
        ['field', after.label, 'date'],
        asMonth(before.targetDate),
        asMonth(after.targetDate),
      ),
      ...(milestones(before) === milestones(after)
        ? []
        : [{ area, text: ['milestonesChanged', after.label] } as StoredChange]),
    ],
  );
}

function diffProperties(previous: string, next: string): StoredChange[] {
  const area = 'Other';
  const read = (raw: string) => {
    try {
      return parseProperties(raw);
    } catch {
      return [];
    }
  };
  return diffLists(
    read(previous),
    read(next),
    (p) => p.id,
    (p) => ({ area, text: ['propertyAdded', p.label], after: money(p.value) }),
    (p) => ({ area, text: ['propertyRemoved', p.label], before: money(p.value) }),
    (before, after) => {
      const debt = (v: number | null) => (v === null ? '' : money(v));
      const rows = [
        ...changed(area, ['field', after.label, 'value'], money(before.value), money(after.value)),
        ...changed(
          area,
          ['field', after.label, 'share'],
          fmtPctVal(before.share, 'auto'),
          fmtPctVal(after.share, 'auto'),
        ),
        ...changed(area, ['field', after.label, 'debt'], debt(before.debt), debt(after.debt)),
      ];
      if (rows.length || JSON.stringify(before) === JSON.stringify(after)) return rows;
      return [{ area, text: ['detailsChanged', after.label] } as StoredChange];
    },
  );
}

/** Changes for the keys present in `next`; a null or missing value means the key was cleared. */
export function diffSettings(
  previous: Settings,
  next: Record<string, string | null | undefined>,
): StoredChange[] {
  return Object.entries(next).flatMap(([key, value]) => {
    if (UNLOGGED_SETTINGS.has(key)) return [];
    const before = previous[key] ?? '';
    const after = value ?? '';
    if (before === after) return [];
    if (key === 'last_backup_at') return [{ area: 'Backup', text: ['backupDownloaded'] }];
    if (key === 'goals') return diffGoals(before, after);
    if (key === PROPERTIES_KEY) return diffProperties(before, after);
    if (key === 'alerts') {
      const drift = (raw: string) => fmtPctVal(parseAlertSettings(raw).driftThresholdPct, 'auto');
      return changed('Other', ['setting', 'alerts'], drift(before), drift(after));
    }
    const def = SETTINGS[key];
    if (!def) return [{ area: 'Other', text: ['settingChanged', key] }];
    const fallback = def.fallback ?? '';
    return changed(
      settingArea(key),
      ['setting', key],
      def.format(before || fallback),
      def.format(after || fallback),
    );
  });
}
