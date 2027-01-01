// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { buildEmptyDb, openCopy } from '../db/connection';
import { describeConflicts } from './describe';
import { diffCopies, mergeCopies } from './merge';

const wasmAssetPath = vi.hoisted(() => {
  const cwd = (globalThis as typeof globalThis & { process: { cwd(): string } }).process.cwd();
  return `${cwd.replaceAll('\\', '/')}/node_modules/sql.js/dist/sql-wasm-browser.wasm`;
});

vi.mock('sql.js/dist/sql-wasm-browser.wasm?url', () => ({ default: wasmAssetPath }));

type Statement = [string, (string | number)[]?];

async function copy(from: Uint8Array, ...statements: Statement[]): Promise<Uint8Array> {
  const db = await openCopy(from);
  for (const [sql, params] of statements) db.run(sql, params);
  const data = db.export();
  db.close();
  return data;
}

async function rows(data: Uint8Array, sql: string): Promise<unknown[][]> {
  const db = await openCopy(data);
  const result = db.exec(sql)[0]?.values ?? [];
  db.close();
  return result;
}

const account = (id: string): Statement => [
  `INSERT INTO accounts (id, money_type, institution, country, "group", label, color,
     is_primary_investment, "order", annual_return_pct, contrib_amount, contrib_interval, locked,
     locked_until, extra_contrib, currency, closed_periods_json)
   VALUES (?, 'cash', 'Bank', 'DE', 'g', ?, '#000000', 0, 0, 0, 0, 'monthly', 0, '', 0, 'EUR', '[]')`,
  [id, id],
];
const snapshot = (date: string, values: object, notes = ''): Statement => [
  'INSERT OR REPLACE INTO snapshots (date, values_json, notes) VALUES (?, ?, ?)',
  [date, JSON.stringify(values), notes],
];
const setting = (key: string, value: string): Statement => [
  'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
  [key, value],
];

async function baseCopy(): Promise<Uint8Array> {
  return copy(
    await buildEmptyDb(''),
    account('cash'),
    account('save'),
    snapshot('2026-11-01', { cash: 100, save: 200 }),
  );
}

describe('mergeCopies', () => {
  it('combines changes to different values without asking', async () => {
    const base = await baseCopy();
    const local = await copy(base, snapshot('2026-11-01', { cash: 150, save: 200 }));
    const cloud = await copy(base, snapshot('2026-11-01', { cash: 100, save: 250 }, 'drive'));

    const { conflicts, data } = await mergeCopies(base, local, cloud);

    expect(conflicts).toEqual([]);
    const [[json, notes]] = await rows(data!, 'SELECT values_json, notes FROM snapshots');
    expect(JSON.parse(String(json))).toEqual({ cash: 150, save: 250 });
    expect(notes).toBe('drive');
  });

  it('asks about a value both sides changed, then applies the choice', async () => {
    const base = await baseCopy();
    const local = await copy(base, snapshot('2026-11-01', { cash: 150, save: 200 }));
    const cloud = await copy(base, snapshot('2026-11-01', { cash: 175, save: 200 }));

    const found = await mergeCopies(base, local, cloud);
    expect(found.data).toBeNull();
    expect(found.conflicts).toMatchObject([{ field: 'cash', base: 100, local: 150, cloud: 175 }]);

    for (const [side, value] of [
      ['local', 150],
      ['cloud', 175],
    ] as const) {
      const { data } = await mergeCopies(base, local, cloud, { [found.conflicts[0].id]: side });
      const [[json]] = await rows(data!, 'SELECT values_json FROM snapshots');
      expect(JSON.parse(String(json)).cash).toBe(value);
    }
  });

  it('treats delete against edit as one conflict, and a plain delete as done', async () => {
    const base = await baseCopy();
    const gone = await copy(base, ['DELETE FROM snapshots']);
    const edited = await copy(base, snapshot('2026-11-01', { cash: 101, save: 200 }));

    expect((await mergeCopies(base, gone, edited)).conflicts).toMatchObject([{ field: null }]);
    const { data } = await mergeCopies(base, gone, base);
    expect(await rows(data!, 'SELECT * FROM snapshots')).toEqual([]);
  });

  it('merges goals entry by entry and never frees a retired id', async () => {
    const goals = (a: number, b: number) =>
      setting(
        'goals',
        JSON.stringify([
          { label: 'A', targetNetWorth: a, since: '2026-11', counts: 'cash' },
          { label: 'B', targetNetWorth: b },
        ]),
      );
    const base = await copy(await baseCopy(), goals(1, 2));
    const local = await copy(base, goals(10, 2), setting('retired_account_ids', '["x"]'));
    const cloud = await copy(base, goals(1, 20), setting('retired_account_ids', '["y"]'));

    const { conflicts, data } = await mergeCopies(base, local, cloud);

    expect(conflicts).toEqual([]);
    const saved = Object.fromEntries(
      (await rows(data!, 'SELECT key, value FROM settings')) as string[][],
    );
    expect(
      JSON.parse(saved.goals).map((g: { targetNetWorth: number }) => g.targetNetWorth),
    ).toEqual([10, 20]);
    expect(JSON.parse(saved.goals)[0]).toMatchObject({ since: '2026-11', counts: 'cash' });
    expect(JSON.parse(saved.retired_account_ids).sort()).toEqual(['x', 'y']);
  });

  it('compares goals as one value when their names cannot tell them apart', async () => {
    const goals = (...list: [string, number][]) =>
      setting(
        'goals',
        JSON.stringify(list.map(([label, targetNetWorth]) => ({ label, targetNetWorth }))),
      );
    const base = await copy(await baseCopy(), goals(['', 1000]));
    const local = await copy(base, goals(['', 1000], ['', 5000]));
    const cloud = await copy(base, goals(['', 1000], ['Car', 3000]));

    const open = await mergeCopies(base, local, cloud);
    const [row] = describeConflicts(open.conflicts, open.sides);
    const merged = await mergeCopies(base, local, cloud, { [open.conflicts[0].id]: 'cloud' });

    expect(open.conflicts).toHaveLength(1);
    expect(open.data).toBeNull();
    expect(row.cloud).toContain('Car 3000');
    const [[saved]] = await rows(merged.data!, "SELECT value FROM settings WHERE key = 'goals'");
    expect(String(saved)).toContain('Car');
  });

  it('keeps rates and history from both sides', async () => {
    const base = await baseCopy();
    const rate = (date: string): Statement => [
      "INSERT INTO fx_rates (base, target, date, rate, effective_date, fetched_at) VALUES ('EUR','USD',?,1,?,?)",
      [date, date, date],
    ];
    const local = await copy(base, rate('2026-01-01'));
    const cloud = await copy(base, rate('2026-02-01'));

    const { data } = await mergeCopies(base, local, cloud);

    expect(await rows(data!, 'SELECT date FROM fx_rates ORDER BY date')).toHaveLength(2);
  });

  it('lists what one copy changed against another', async () => {
    const base = await baseCopy();
    const local = await copy(
      base,
      snapshot('2026-11-01', { cash: 150, save: 200 }),
      setting('ui_collapse_state', '{}'),
    );

    const { changes } = await diffCopies(base, local);

    expect(changes).toMatchObject([{ table: 'snapshots', field: 'cash', before: 100, after: 150 }]);
  });
});

describe('mergeCopies with data that only clashes when combined', () => {
  const sale = (id: string, type: string, shares: number): Statement => [
    `INSERT INTO transactions VALUES (?, '2026-01-01', 'x', ?, 'Fund', 'IE00TEST', ?, 10, 100, 0, 0,
       'EUR', 0, '', '')`,
    [id, type, shares],
  ];

  it('merges properties one by one', async () => {
    const property = (id: string) => ({
      id,
      label: id,
      use: 'Home',
      value: 100,
      share: 100,
      valueDate: '2026-01-01',
      mortgage: 'none',
      debt: null,
      debtDate: null,
    });
    const register = (...ids: string[]) =>
      setting('property_register', JSON.stringify({ version: 1, properties: ids.map(property) }));
    const base = await copy(await baseCopy(), register('a'));
    const local = await copy(base, register('a', 'b'));
    const cloud = await copy(base, register('a', 'c'));

    const { conflicts, data } = await mergeCopies(base, local, cloud);

    expect(conflicts).toEqual([]);
    const [[value]] = await rows(data!, "SELECT value FROM settings WHERE key='property_register'");
    expect(JSON.parse(String(value)).properties).toHaveLength(3);
  });

  it('keeps this device’s rowids', async () => {
    const base = await copy(await baseCopy(), sale('a', 'BUY', 1), sale('b', 'BUY', 1));
    const local = await copy(base, sale('c', 'BUY', 1));
    const cloud = await copy(base, sale('d', 'BUY', 1));

    const { data } = await mergeCopies(base, local, cloud);
    const ids = "SELECT rowid, id FROM transactions WHERE id != 'd' ORDER BY rowid";

    expect(await rows(data!, ids)).toEqual(await rows(local, ids));
  });

  it('refuses a result that sells the same shares twice', async () => {
    const base = await copy(await baseCopy(), sale('buy', 'BUY', 10));
    const local = await copy(base, sale('s1', 'SELL', 10));
    const cloud = await copy(base, sale('s2', 'SELL', 10));

    expect((await mergeCopies(base, local, cloud)).data).toBeNull();
  });

  it('refuses a value for an account the other side deleted', async () => {
    const base = await copy(await baseCopy(), account('spare'));
    const local = await copy(base, ["DELETE FROM accounts WHERE id = 'spare'"]);
    const cloud = await copy(base, snapshot('2026-11-01', { cash: 100, save: 200, spare: 5 }));

    expect((await mergeCopies(base, local, cloud)).data).toBeNull();
  });
});

describe('mergeCopies ordering and figures', () => {
  it('keeps a reorder made on this device', async () => {
    const goals = (...labels: string[]) =>
      setting('goals', JSON.stringify(labels.map((label) => ({ label, targetNetWorth: 1 }))));
    const base = await copy(await baseCopy(), goals('a', 'b'));
    const local = await copy(base, goals('b', 'a'));
    const cloud = await copy(base, setting('a_later_row', '1'), goals('a', 'b'));

    const { data } = await mergeCopies(base, local, cloud);

    const [[value]] = await rows(data!, "SELECT value FROM settings WHERE key = 'goals'");
    expect(JSON.parse(String(value)).map((g: { label: string }) => g.label)).toEqual(['b', 'a']);
  });

  it('shows the differing parts of a nested setting', async () => {
    const mapping = (name: string) =>
      setting('snapshot_import_mappings', JSON.stringify({ version: 1, mappings: { a: name } }));
    const base = await copy(await baseCopy(), mapping('x'));
    const found = await mergeCopies(
      base,
      await copy(base, mapping('phone')),
      await copy(base, mapping('laptop')),
    );

    const [shown] = describeConflicts(found.conflicts, found.sides);

    expect(shown.local).toContain('phone');
    expect(shown.cloud).toContain('laptop');
  });

  it('asks once about the figures and still combines the rest of a transaction', async () => {
    const base = await copy(await baseCopy(), [
      `INSERT INTO transactions VALUES ('t', '2026-01-01', 'x', 'BUY', 'Fund', 'IE00TEST', 1, 10, 10,
         0, 0, 'EUR', 0, '', '')`,
    ]);
    const local = await copy(base, ['UPDATE transactions SET fee = 1']);
    const cloud = await copy(base, ["UPDATE transactions SET fee = 2, note = 'drive'"]);

    const found = await mergeCopies(base, local, cloud);
    expect(found.conflicts).toMatchObject([{ table: 'transactions', field: 'figures' }]);
    const [shown] = describeConflicts(found.conflicts, found.sides);
    expect(shown.local).not.toBe(shown.cloud);

    const { data } = await mergeCopies(base, local, cloud, { [found.conflicts[0].id]: 'local' });
    expect(await rows(data!, 'SELECT fee, note FROM transactions')).toEqual([[1, 'drive']]);
  });
});
