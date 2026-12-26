import type { Database } from 'sql.js';
import { openCopy } from '../db/connection';
import { readFinancialData, validateFinancialData } from '../db/accountData';
import { readHoldings } from '../db/repositories/config';
import { readTransactions } from '../db/repositories/transactions';
import {
  validateAccountIds,
  validateAccountLabels,
  validatePrimaryInvestment,
} from '../model/accounts';
import { parseProperties, PROPERTIES_KEY, serializeProperties } from '../model/properties';
import { computeCostBasis } from '../model/costbasis';

export type Fields = Record<string, unknown>;

export interface Row {
  table: string;
  key: string;
  fields: Fields;
}

export type Rows = Map<string, Row>;

/** `field` is null when a whole row was added or removed. */
export interface Difference {
  id: string;
  table: string;
  key: string;
  field: string | null;
}

export interface Change extends Difference {
  before: unknown;
  after: unknown;
}

export interface Conflict extends Difference {
  base: unknown;
  local: unknown;
  cloud: unknown;
}

export type Side = 'local' | 'cloud';

const COLUMNS: Record<string, { key: string; columns: string[] }> = {
  transactions: {
    key: 'id',
    columns:
      'date source type name isin shares price amount fee tax currency fx_rate note category'.split(
        ' ',
      ),
  },
  accounts: {
    key: 'id',
    columns:
      'money_type institution country group label color is_primary_investment order annual_return_pct contrib_amount contrib_interval locked locked_until extra_contrib currency closed_periods_json'.split(
        ' ',
      ),
  },
  holdings: {
    key: 'isin',
    columns: 'name short_name color kind details active target_pct fold_into order notes'.split(
      ' ',
    ),
  },
};

interface List {
  table: string;
  key: string;
  read: (raw: string) => unknown;
  write: (items: Fields[]) => string;
}

/** List settings merge entry by entry. */
const LISTS: Record<string, List> = {
  goals: { table: 'goal', key: 'label', read: JSON.parse, write: (items) => JSON.stringify(items) },
  [PROPERTIES_KEY]: {
    table: 'property',
    key: 'id',
    read: parseProperties,
    write: (items) =>
      serializeProperties(items as unknown as Parameters<typeof serializeProperties>[0]),
  },
};

/** Differences nobody needs to decide on: this device wins. */
export function isQuiet({ table, key, field }: Difference): boolean {
  if (field === 'order') return true;
  return (
    table === 'settings' &&
    ['ui_collapse_state', 'dd_withdrawal_param', 'retired_account_ids', 'last_backup_at'].includes(
      key,
    )
  );
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const rowId = (table: string, key: string): string => `${table}\u0000${key}`;
const quoted = (columns: string[]): string => columns.map((c) => `"${c}"`).join(', ');

function select(db: Database, sql: string): unknown[][] {
  return db.exec(sql)[0]?.values ?? [];
}

function readList(raw: string, list: List): Fields[] | null {
  try {
    const items = list.read(raw);
    if (!Array.isArray(items)) return null;
    const keys = new Set(items.map((item: Fields) => item?.[list.key]));
    return keys.size === items.length && !keys.has(undefined) ? (items as Fields[]) : null;
  } catch {
    return null;
  }
}

/** Lists with blank or repeated names in any copy can only be compared as one value. */
function unkeyableLists(dbs: Database[]): Set<string> {
  const whole = new Set<string>();
  for (const db of dbs) {
    for (const [key, value] of select(db, 'SELECT key, value FROM settings')) {
      const list = LISTS[String(key)];
      if (list && !readList(String(value), list)) whole.add(String(key));
    }
  }
  return whole;
}

export function readRows(db: Database, whole = new Set<string>()): Rows {
  const rows: Rows = new Map();
  const add = (table: string, key: string, fields: Fields) =>
    rows.set(rowId(table, key), { table, key, fields });
  for (const [table, { key, columns }] of Object.entries(COLUMNS)) {
    for (const [id, ...values] of select(db, `SELECT ${quoted([key, ...columns])} FROM ${table}`)) {
      add(table, String(id), Object.fromEntries(columns.map((c, i) => [c, values[i]])));
    }
  }
  for (const [date, json, notes] of select(db, 'SELECT date, values_json, notes FROM snapshots')) {
    add('snapshots', String(date), { ...JSON.parse(String(json)), notes: String(notes ?? '') });
  }
  for (const [key, value] of select(db, 'SELECT key, value FROM settings')) {
    const list = whole.has(String(key)) ? undefined : LISTS[String(key)];
    const items = list && readList(String(value), list);
    if (!items) add('settings', String(key), { value: String(value ?? '') });
    else {
      add('settings', String(key), { value: '[]' });
      for (const item of items) add(list.table, String(item[list.key]), item);
    }
  }
  return rows;
}

export function writeRows(db: Database, rows: Rows, rowIds = new Map<string, number>()): void {
  let nextRowId = Math.max(0, ...rowIds.values());
  const all = [...rows.values()];
  const of = (table: string) => all.filter((row) => row.table === table);
  const insert = (table: string, columns: string[], values: unknown[]) =>
    db.run(
      `INSERT INTO ${table} (${quoted(columns)}) VALUES (${columns.map(() => '?').join(', ')})`,
      values as (string | number | null)[],
    );
  for (const [table, { key, columns }] of Object.entries(COLUMNS)) {
    db.run(`DELETE FROM ${table}`);
    for (const row of of(table)) {
      const names = [key, ...columns];
      const values = [row.key, ...columns.map((c) => row.fields[c])];
      // Open dialogs address transactions by rowid, so a merge must not renumber them.
      if (table === 'transactions') {
        names.push('rowid');
        values.push(rowIds.get(row.key) ?? ++nextRowId);
      }
      insert(table, names, values);
    }
  }
  db.run('DELETE FROM snapshots');
  for (const { key, fields } of of('snapshots')) {
    const { notes, ...values } = fields;
    insert(
      'snapshots',
      ['date', 'values_json', 'notes'],
      [key, JSON.stringify(values), notes ?? ''],
    );
  }
  db.run('DELETE FROM settings');
  const lists = new Map(
    Object.entries(LISTS).map(([setting, list]) => [setting, of(list.table).map((r) => r.fields)]),
  );
  for (const { key, fields } of of('settings')) {
    const items = lists.get(key);
    const value = items && fields.value === '[]' ? LISTS[key].write(items) : fields.value;
    insert('settings', ['key', 'value'], [key, value]);
    if (items) lists.delete(key);
  }
  for (const [setting, items] of lists) {
    if (items.length) insert('settings', ['key', 'value'], [setting, LISTS[setting].write(items)]);
  }
}

const fieldNames = (...all: (Fields | undefined)[]): string[] => [
  ...new Set(all.flatMap((fields) => Object.keys(fields ?? {}))),
];

export function diffRows(before: Rows, after: Rows): Change[] {
  return [...new Set([...after.keys(), ...before.keys()])].flatMap((id): Change[] => {
    const old = before.get(id);
    const now = after.get(id);
    const { table, key } = (now ?? old)!;
    if (!old || !now) {
      return [{ id, table, key, field: null, before: old?.fields, after: now?.fields }];
    }
    return fieldNames(old.fields, now.fields)
      .filter((field) => !same(old.fields[field], now.fields[field]))
      .map((field) => ({
        id: `${id}\u0000${field}`,
        table,
        key,
        field,
        before: old.fields[field],
        after: now.fields[field],
      }));
  });
}

/** Retired ids must never become free again. */
function union(a: unknown, b: unknown): string {
  const ids = (raw: unknown): unknown[] => {
    try {
      const parsed: unknown = JSON.parse(String((raw as Fields | undefined)?.value ?? raw ?? '[]'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  return JSON.stringify([...new Set([...ids(a), ...ids(b)])]);
}

export const FIGURES = 'figures';
const MONEY = ['shares', 'price', 'amount', 'fee', 'tax', 'currency', 'fx_rate'];

/** Figures from two devices must not be mixed: a currency from one rescales the other's amount. */
function moneyClash(base: Row | undefined, local: Row, cloud: Row): boolean {
  const changed = (side: Row) => MONEY.some((f) => !same(side.fields[f], base?.fields[f]));
  return (
    changed(local) && changed(cloud) && MONEY.some((f) => !same(local.fields[f], cloud.fields[f]))
  );
}

/** List entries keep this device's order unless Drive reordered them. */
function followDriveOrder(rows: Rows, table: string, base: Rows, cloud: Rows): void {
  const shared = (side: Rows) =>
    [...side.keys()].filter((id) => side.get(id)!.table === table && base.has(id) && cloud.has(id));
  if (same(shared(cloud), shared(base))) return;
  const position = [...cloud.keys()];
  const at = (id: string) => position.indexOf(id) + 1 || position.length + 1;
  const entries = [...rows].filter(([, row]) => row.table === table);
  for (const [id, row] of entries.sort(([a], [b]) => at(a) - at(b))) {
    rows.delete(id);
    rows.set(id, row);
  }
}

const figures = (row: Row): Fields => Object.fromEntries(MONEY.map((f) => [f, row.fields[f]]));

/** Where both sides changed the same thing, `choices` decides; without one it is a conflict. */
export function mergeRows(
  base: Rows,
  local: Rows,
  cloud: Rows,
  choices: Record<string, Side> = {},
): { rows: Rows; conflicts: Conflict[] } {
  const rows: Rows = new Map();
  const conflicts: Conflict[] = [];

  function pick(at: Difference, b: unknown, l: unknown, c: unknown): unknown {
    if (same(l, c) || same(c, b)) return l;
    if (same(l, b)) return c;
    if (isQuiet(at)) return l;
    const choice = choices[at.id];
    if (!choice) conflicts.push({ ...at, base: b, local: l, cloud: c });
    return choice === 'cloud' ? c : l;
  }

  for (const id of new Set([...local.keys(), ...cloud.keys()])) {
    const [b, l, c] = [base.get(id), local.get(id), cloud.get(id)];
    const { table, key } = (l ?? c)!;
    let fields: Fields | undefined;
    if (key === 'retired_account_ids' && table === 'settings') {
      fields = { value: union(l?.fields, c?.fields) };
    } else if (l && c) {
      fields = {};
      let names = fieldNames(c.fields, l.fields);
      if (table === 'transactions' && moneyClash(b, l, c)) {
        const at = { id: `${id}\u0000${FIGURES}`, table, key, field: FIGURES };
        Object.assign(fields, pick(at, b && figures(b), figures(l), figures(c)));
        names = names.filter((name) => !MONEY.includes(name));
      }
      for (const field of names) {
        const at = { id: `${id}\u0000${field}`, table, key, field };
        const value = pick(at, b?.fields[field], l.fields[field], c.fields[field]);
        if (value !== undefined) fields[field] = value;
      }
    } else {
      const at = { id, table, key, field: null };
      fields = pick(at, b?.fields, l?.fields, c?.fields) as Fields | undefined;
    }
    if (fields) rows.set(id, { table, key, fields });
  }
  for (const list of Object.values(LISTS)) followDriveOrder(rows, list.table, base, cloud);
  return { rows, conflicts };
}

async function withCopies<T>(data: Uint8Array[], run: (dbs: Database[]) => T): Promise<T> {
  const dbs: Database[] = [];
  try {
    for (const bytes of data) dbs.push(await openCopy(bytes));
    return run(dbs);
  } finally {
    for (const db of dbs) db.close();
  }
}

export interface Sides {
  base: Rows;
  local: Rows;
  cloud: Rows;
}

export interface MergeResult {
  conflicts: Conflict[];
  sides: Sides;
  /** Null while a conflict is open or when the result breaks a data rule. */
  data: Uint8Array | null;
}

/** Rows that only ever accumulate, plus this device's bookkeeping. */
function carryOver(from: Database, to: Database): void {
  const copy = (table: string, columns: string) => {
    for (const row of select(from, `SELECT ${columns} FROM ${table}`)) {
      to.run(
        `INSERT OR IGNORE INTO ${table} (${columns}) VALUES (${row.map(() => '?').join(', ')})`,
        row as (string | number | null)[],
      );
    }
  };
  copy('fx_rates', 'base, target, date, rate, effective_date, fetched_at');
  for (const row of select(from, "SELECT key, value FROM meta WHERE key != 'reset:id'")) {
    to.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', row as string[]);
  }
  for (const row of select(from, 'SELECT timestamp, source, entity, summary FROM config_history')) {
    to.run(
      `INSERT INTO config_history (timestamp, source, entity, summary) SELECT ?1, ?2, ?3, ?4
       WHERE NOT EXISTS (SELECT 1 FROM config_history
         WHERE timestamp = ?1 AND source = ?2 AND entity = ?3 AND summary = ?4)`,
      row as string[],
    );
  }
}

/** Each side can be valid while the combination is not; throwing sends it back to whole copies. */
function assertUsable(db: Database, rows: Rows, sides: Sides): void {
  const data = readFinancialData(db);
  validateFinancialData(data);
  const problem =
    validateAccountIds(data.accounts) ??
    validateAccountLabels(data.accounts) ??
    validatePrimaryInvestment(data.accounts);
  if (problem) throw new Error(problem);
  readHoldings(db);
  computeCostBasis(readTransactions(db), 'fifo');
  const had = [sides.base, sides.local, sides.cloud];
  for (const { table, fields } of rows.values()) {
    if (table !== 'snapshots') continue;
    for (const [key, value] of Object.entries(fields)) {
      if (!value) continue;
      const id = rowId('accounts', key);
      if (!rows.has(id) && had.some((side) => side.has(id))) {
        throw new Error(`Snapshot value left without its account: ${key}`);
      }
    }
  }
}

export function mergeCopies(
  base: Uint8Array,
  local: Uint8Array,
  cloud: Uint8Array,
  choices: Record<string, Side> = {},
): Promise<MergeResult> {
  return withCopies([base, local, cloud], ([baseDb, localDb, cloudDb]) => {
    const whole = unkeyableLists([baseDb, localDb, cloudDb]);
    const sides = {
      base: readRows(baseDb, whole),
      local: readRows(localDb, whole),
      cloud: readRows(cloudDb, whole),
    };
    const { rows, conflicts } = mergeRows(sides.base, sides.local, sides.cloud, choices);
    if (conflicts.length) return { conflicts, sides, data: null };
    try {
      const rowIds = select(localDb, 'SELECT id, rowid FROM transactions') as [string, number][];
      writeRows(cloudDb, rows, new Map(rowIds));
      carryOver(localDb, cloudDb);
      assertUsable(cloudDb, rows, sides);
    } catch (error) {
      console.warn('[sync] the two copies cannot be merged:', error);
      return { conflicts, sides, data: null };
    }
    return { conflicts, sides, data: cloudDb.export() };
  });
}

export function diffCopies(
  before: Uint8Array,
  after: Uint8Array,
): Promise<{ changes: Change[]; before: Rows; after: Rows }> {
  return withCopies([before, after], ([oldDb, newDb]) => {
    const whole = unkeyableLists([oldDb, newDb]);
    const [old, now] = [readRows(oldDb, whole), readRows(newDb, whole)];
    return { changes: diffRows(old, now).filter((c) => !isQuiet(c)), before: old, after: now };
  });
}
