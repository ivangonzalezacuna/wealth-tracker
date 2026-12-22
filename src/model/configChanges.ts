/**
 * What a save changed, as label plus old and new value, for the change history.
 * Values are stored already formatted, so a row reads the same later on.
 */

import { formatEnglishMonth } from '../dateFormat';
import type { Account, GoalMilestone, Holding, NamedGoal, Settings } from '../types';
import { fmt, fmtPctVal } from '../utils';
import { shortAccountType } from './accountTypes';
import { INTERVAL_LABELS } from './contributions';
import { parseAlertSettings } from './alerts';
import { DD_STRATEGY_LABELS } from './forecast';
import { parseGoalAmount, parseGoals } from './goals';
import { KINDS, kindFields, valueLabel } from './holdingKinds';
import { parseProperties, PROPERTIES_KEY } from './properties';

export type ChangeArea = 'Accounts' | 'Holdings' | 'Planning' | 'Backup' | 'Other';

export interface ConfigChange {
  area: ChangeArea;
  label: string;
  before?: string;
  after?: string;
}

type Format = (value: string) => string;

const yesNo = (v: unknown): string => (v ? 'Yes' : 'No');

const money = (n: number): string => fmt(n, Number.isInteger(n) ? 0 : 2);
const asMoney: Format = (v) => (v ? money(Number(v)) : '');
const asPct: Format = (v) => (v ? fmtPctVal(Number(v), 'auto') : '');
const asMonth: Format = (v) => (v ? formatEnglishMonth(v) : '');
const asInterval: Format = (v) => INTERVAL_LABELS[v as keyof typeof INTERVAL_LABELS] ?? v;
const asYesNo: Format = (v) => yesNo(v === '1');
const oneOf =
  (labels: Record<string, string>): Format =>
  (v) =>
    labels[v] ?? v;

interface SettingDef {
  label: string;
  format: Format;
  /** What the app uses while the key is unset. */
  fallback?: string;
}

const SETTINGS: Record<string, SettingDef> = {
  monthly_contrib_budget: { label: 'Contribution amount', format: asMoney },
  contribution_interval: { label: 'How often you invest', format: asInterval, fallback: 'monthly' },
  calibration_interval: { label: 'Show plan per', format: asInterval, fallback: 'monthly' },
  costBasisMethod: {
    label: 'Cost-basis method',
    format: oneOf({ avgco: 'Average cost', fifo: 'FIFO', lifo: 'LIFO', hifo: 'HIFO' }),
    fallback: 'avgco',
  },
  riskFreeRate: { label: 'Risk-free rate', format: asPct, fallback: '2' },
  nw_inflation_rate: { label: 'Inflation', format: asPct },
  dd_retirement_date: { label: 'Retirement date', format: asMonth },
  dd_strategy: { label: 'Withdrawal strategy', format: oneOf(DD_STRATEGY_LABELS) },
  dd_withdrawal_fixed: { label: 'Planned withdrawal', format: asMoney },
  dd_withdrawal_four_pct: { label: 'Planned withdrawal', format: asMoney },
  dd_withdrawal_pct: { label: 'Planned withdrawal', format: asPct },
  dd_retired_withdrawal_fixed: { label: 'Withdrawal once retired', format: asMoney },
  dd_retired_withdrawal_four_pct: { label: 'Withdrawal once retired', format: asMoney },
  dd_retired_withdrawal_pct: { label: 'Withdrawal once retired', format: asPct },
  dd_return_pct: { label: 'Return in retirement', format: asPct },
  dd_retired: { label: 'Already retired', format: asYesNo, fallback: '0' },
  dd_retired_since: { label: 'Retired since', format: asMonth },
};

/** Internal bookkeeping and the integration toggle stay out of the history. */
export const UNLOGGED_SETTINGS: ReadonlySet<string> = new Set([
  'ui_collapse_state',
  'retired_account_ids',
  'fx_integration_enabled',
  'dd_withdrawal_param',
]);

export function settingName(key: string): string {
  const names: Record<string, string> = {
    goals: 'Goals',
    alerts: 'Drift alert',
    [PROPERTIES_KEY]: 'Properties',
    snapshot_import_mappings: 'Statement import mapping',
  };
  return SETTINGS[key]?.label ?? names[key] ?? key;
}

export function settingArea(key: string): ChangeArea {
  if (key === 'last_backup_at') return 'Backup';
  return key in SETTINGS || key === 'goals' ? 'Planning' : 'Other';
}

export function formatSetting(key: string, value: string): string {
  return SETTINGS[key]?.format(value) ?? value;
}

/** A changed value, or nothing when both read the same. */
function changed(area: ChangeArea, label: string, before: string, after: string): ConfigChange[] {
  return before === after ? [] : [{ area, label, before, after }];
}

/** Pairs two lists by key into added, removed and per-item changes. */
function diffLists<T>(
  previous: T[],
  next: T[],
  key: (item: T) => string,
  added: (item: T) => ConfigChange,
  removed: (item: T) => ConfigChange,
  edited: (before: T, after: T) => ConfigChange[],
): ConfigChange[] {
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

function closedText(account: Account): string {
  const last = account.closedPeriods?.at(-1);
  if (!last) return 'Open';
  return last.reopenedFromMonth
    ? `Reopened ${formatEnglishMonth(last.reopenedFromMonth)}`
    : `Closed ${formatEnglishMonth(last.closedFromMonth)}`;
}

const ACCOUNT_FIELDS: [string, (a: Account) => string][] = [
  ['name', (a) => a.label],
  ['type', (a) => shortAccountType(a.moneyType || '')],
  ['institution', (a) => a.institution || ''],
  ['country', (a) => a.country || ''],
  ['group', (a) => a.group || ''],
  ['colour', (a) => a.color || ''],
  ['primary account', (a) => yesNo(a.isPrimaryInvestment)],
  ['yearly return', (a) => fmtPctVal(a.annualReturnPct || 0, 'auto')],
  ['contribution', (a) => money(a.contribAmount || 0)],
  ['contribution interval', (a) => asInterval(a.contribInterval || 'monthly')],
  ['extra contribution', (a) => money(a.extraContrib || 0)],
  ['locked', (a) => yesNo(a.locked)],
  ['locked until', (a) => a.lockedUntil || ''],
  ['currency', (a) => a.currency || 'EUR'],
  ['status', closedText],
];

export function diffAccounts(previous: Account[], next: Account[]): ConfigChange[] {
  const area = 'Accounts';
  return diffLists(
    previous,
    next,
    (a) => a.id || a.key || a.label,
    (a) => ({ area, label: `Account added: ${a.label}` }),
    (a) => ({ area, label: `Account removed: ${a.label}` }),
    (before, after) =>
      ACCOUNT_FIELDS.flatMap(([name, read]) =>
        changed(area, `${after.label} ${name}`, read(before), read(after)),
      ),
  );
}

const holdingTitle = (h: Holding): string => h.shortName || h.name || h.isin;

function holdingValue(holding: Holding, key: string): string {
  const field = kindFields(holding.kind).find((f) => f.key === key);
  const value = (holding as unknown as Record<string, unknown>)[key];
  if (field?.type === 'check') return field.toggle[value ? 0 : 1];
  if (value === undefined || value === '') return '';
  if (field?.type === 'number') return `${String(value).replace('.', ',')} ${field.unit}`;
  return valueLabel(holding.kind, key, String(value));
}

export function diffHoldings(previous: Holding[], next: Holding[]): ConfigChange[] {
  const area = 'Holdings';
  return diffLists(
    previous,
    next,
    (h) => h.isin,
    (h) => ({ area, label: `Holding added: ${holdingTitle(h)}` }),
    (h) => ({ area, label: `Holding removed: ${holdingTitle(h)}` }),
    (before, after) => {
      const row = (name: string, a: string, b: string) =>
        changed(area, `${holdingTitle(after)} ${name}`, a, b);
      const target = (h: Holding) => (h.targetPct ? fmtPctVal(h.targetPct, 'auto') : '');
      const details =
        before.kind === after.kind
          ? kindFields(after.kind).flatMap((f) =>
              row(f.label, holdingValue(before, f.key), holdingValue(after, f.key)),
            )
          : row('type', KINDS[before.kind].label, KINDS[after.kind].label);
      return [
        ...row('name', before.name, after.name),
        ...row('short name', before.shortName, after.shortName),
        ...row('target', target(before), target(after)),
        ...row('active', yesNo(before.active), yesNo(after.active)),
        ...row('colour', before.color, after.color),
        ...row('folds into', before.foldInto, after.foldInto),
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
function diffGoals(previous: string, next: string): ConfigChange[] {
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
    (g) => ({ area, label: `Goal added: ${g.label}`, after: goalAmount(g) }),
    (g) => ({ area, label: `Goal removed: ${g.label}`, before: goalAmount(g) }),
    (before, after) => [
      ...changed(area, `${before.label} name`, before.label, after.label),
      ...changed(area, `${after.label} target`, goalAmount(before), goalAmount(after)),
      ...changed(
        area,
        `${after.label} date`,
        asMonth(before.targetDate),
        asMonth(after.targetDate),
      ),
      ...(milestones(before) === milestones(after)
        ? []
        : [{ area, label: `${after.label} milestones changed` } as ConfigChange]),
    ],
  );
}

function diffProperties(previous: string, next: string): ConfigChange[] {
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
    (p) => ({ area, label: `Property added: ${p.label}`, after: money(p.value) }),
    (p) => ({ area, label: `Property removed: ${p.label}`, before: money(p.value) }),
    (before, after) => {
      const debt = (v: number | null) => (v === null ? '' : money(v));
      const rows = [
        ...changed(area, `${after.label} value`, money(before.value), money(after.value)),
        ...changed(
          area,
          `${after.label} share`,
          fmtPctVal(before.share, 'auto'),
          fmtPctVal(after.share, 'auto'),
        ),
        ...changed(area, `${after.label} debt`, debt(before.debt), debt(after.debt)),
      ];
      if (rows.length || JSON.stringify(before) === JSON.stringify(after)) return rows;
      return [{ area, label: `${after.label} details changed` } as ConfigChange];
    },
  );
}

/** Changes for the keys present in `next`; a null or missing value means the key was cleared. */
export function diffSettings(
  previous: Settings,
  next: Record<string, string | null | undefined>,
): ConfigChange[] {
  return Object.entries(next).flatMap(([key, value]) => {
    if (UNLOGGED_SETTINGS.has(key)) return [];
    const before = previous[key] ?? '';
    const after = value ?? '';
    if (before === after) return [];
    if (key === 'last_backup_at') return [{ area: 'Backup', label: 'Backup downloaded' }];
    if (key === 'goals') return diffGoals(before, after);
    if (key === PROPERTIES_KEY) return diffProperties(before, after);
    if (key === 'alerts') {
      const drift = (raw: string) => fmtPctVal(parseAlertSettings(raw).driftThresholdPct, 'auto');
      return changed('Other', 'Drift alert', drift(before), drift(after));
    }
    const def = SETTINGS[key];
    if (!def) return [{ area: 'Other', label: `${settingName(key)} changed` }];
    const fallback = def.fallback ?? '';
    return changed(
      settingArea(key),
      def.label,
      def.format(before || fallback),
      def.format(after || fallback),
    );
  });
}
