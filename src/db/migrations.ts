/** MIGRATIONS[v] upgrades schema v-1 to v; version 0 is SCHEMA_DDL. */

export const MIGRATIONS: string[][] = [
  [],
  [
    `CREATE TABLE IF NOT EXISTS transactions_v2 (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      isin TEXT NOT NULL DEFAULT '',
      shares REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      fee REAL NOT NULL DEFAULT 0,
      tax REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'EUR',
      fx_rate REAL NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT ''
    )`,
    `INSERT INTO transactions_v2 (id, date, source, type, name, isin, shares, price, amount, fee, tax, currency, fx_rate, note)
     SELECT id, date, source, type, name, COALESCE(NULLIF(isin,''), symbol), shares, price, amount, fee, tax, currency, fx_rate, note FROM transactions`,
    `DROP TABLE transactions`,
    `ALTER TABLE transactions_v2 RENAME TO transactions`,
    `CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date)`,
    `CREATE INDEX IF NOT EXISTS idx_tx_isin ON transactions(isin)`,
    `CREATE TABLE IF NOT EXISTS holdings_v2 (
      isin TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      short_name TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      acc INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      contrib_amount REAL NOT NULL DEFAULT 0,
      contrib_interval TEXT NOT NULL DEFAULT 'weekly',
      asset_class TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      fold_into TEXT NOT NULL DEFAULT '',
      "order" INTEGER NOT NULL DEFAULT 0
    )`,
    `INSERT INTO holdings_v2 (isin, name, short_name, color, acc, active, contrib_amount, contrib_interval, asset_class, region, fold_into, "order")
     SELECT isin, name, ticker, color, acc, active, contrib_amount, contrib_interval, asset_class, region, fold_into, "order" FROM holdings`,
    `DROP TABLE holdings`,
    `ALTER TABLE holdings_v2 RENAME TO holdings`,
  ],
  // Empty slot keeps indices aligned with versions.
  [],
  [
    `ALTER TABLE accounts ADD COLUMN locked INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN locked_until TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE accounts ADD COLUMN extra_contrib REAL NOT NULL DEFAULT 0`,
  ],
  [`ALTER TABLE transactions ADD COLUMN category TEXT NOT NULL DEFAULT ''`],
  [`ALTER TABLE holdings ADD COLUMN ter REAL NOT NULL DEFAULT 0`],
  [
    `CREATE TABLE IF NOT EXISTS holdings_v6 (
      isin TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      short_name TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      acc INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      target_pct REAL NOT NULL DEFAULT 0,
      asset_class TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      fold_into TEXT NOT NULL DEFAULT '',
      "order" INTEGER NOT NULL DEFAULT 0,
      ter REAL NOT NULL DEFAULT 0
    )`,
    `INSERT INTO holdings_v6 (isin, name, short_name, color, acc, active, target_pct, asset_class, region, fold_into, "order", ter)
     SELECT
       isin, name, short_name, color, acc, active,
       CASE
         WHEN active = 1 AND contrib_amount > 0 AND (
           SELECT SUM(
             contrib_amount * CASE contrib_interval
               WHEN 'weekly' THEN 52
               WHEN 'biweekly' THEN 26
               WHEN 'monthly' THEN 12
               WHEN 'quarterly' THEN 4
               ELSE 12
             END)
           FROM holdings
           WHERE active = 1 AND contrib_amount > 0
         ) > 0
         THEN ROUND(
           contrib_amount * CASE contrib_interval
             WHEN 'weekly' THEN 52
             WHEN 'biweekly' THEN 26
             WHEN 'monthly' THEN 12
             WHEN 'quarterly' THEN 4
             ELSE 12
           END * 100.0 / (
             SELECT SUM(
               contrib_amount * CASE contrib_interval
                 WHEN 'weekly' THEN 52
                 WHEN 'biweekly' THEN 26
                 WHEN 'monthly' THEN 12
                 WHEN 'quarterly' THEN 4
                 ELSE 12
               END)
             FROM holdings
             WHERE active = 1 AND contrib_amount > 0
           ), 1)
         ELSE 0
       END,
       asset_class, region, fold_into, "order", ter
     FROM holdings`,
    `DROP TABLE holdings`,
    `ALTER TABLE holdings_v6 RENAME TO holdings`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('calibration_interval', 'monthly')`,
  ],
  [`INSERT OR IGNORE INTO settings (key, value) VALUES ('contribution_interval', 'monthly')`],
  [`ALTER TABLE holdings ADD COLUMN notes TEXT NOT NULL DEFAULT ''`],
  [`ALTER TABLE accounts ADD COLUMN country TEXT NOT NULL DEFAULT ''`],
  [`ALTER TABLE accounts ADD COLUMN "group" TEXT NOT NULL DEFAULT ''`],
  [
    `CREATE TABLE IF NOT EXISTS fx_rates (
      base TEXT NOT NULL,
      target TEXT NOT NULL,
      date TEXT NOT NULL,
      rate REAL NOT NULL,
      effective_date TEXT NOT NULL DEFAULT '',
      fetched_at TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (base, target, date)
    )`,
    `ALTER TABLE accounts ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR'`,
    `CREATE TABLE IF NOT EXISTS fx_telemetry (
      id INTEGER PRIMARY KEY,
      last_fetch_at TEXT NOT NULL DEFAULT '',
      last_error_at TEXT NOT NULL DEFAULT '',
      last_error TEXT NOT NULL DEFAULT '',
      fetch_count INTEGER NOT NULL DEFAULT 0,
      cache_hit_count INTEGER NOT NULL DEFAULT 0
    )`,
    `INSERT OR IGNORE INTO fx_telemetry (id) VALUES (1)`,
  ],
  [
    `ALTER TABLE fx_telemetry ADD COLUMN prefetch_attempt_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE fx_telemetry ADD COLUMN prefetch_success_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE fx_telemetry ADD COLUMN prefetch_failure_count INTEGER NOT NULL DEFAULT 0`,
  ],
  [`ALTER TABLE fx_telemetry ADD COLUMN last_request_url TEXT NOT NULL DEFAULT ''`],
  [
    `ALTER TABLE fx_telemetry ADD COLUMN normalize_attempt_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE fx_telemetry ADD COLUMN normalize_success_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE fx_telemetry ADD COLUMN normalize_failure_count INTEGER NOT NULL DEFAULT 0`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS fx_telemetry_monthly (
      month TEXT PRIMARY KEY,
      fetch_count INTEGER NOT NULL DEFAULT 0,
      cache_hit_count INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0
    )`,
  ],
  [`ALTER TABLE accounts ADD COLUMN closed_periods_json TEXT NOT NULL DEFAULT '[]'`],
  [`DELETE FROM settings WHERE key GLOB 'rule_[0-9]*_label' OR key GLOB 'rule_[0-9]*_value'`],
  [
    `CREATE TABLE holdings_v18 (
      isin TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      short_name TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'fund',
      details TEXT NOT NULL DEFAULT '{}',
      active INTEGER NOT NULL DEFAULT 1,
      target_pct REAL NOT NULL DEFAULT 0,
      fold_into TEXT NOT NULL DEFAULT '',
      "order" INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT ''
    )`,
    `INSERT INTO holdings_v18 (isin, name, short_name, color, kind, details, active, target_pct, fold_into, "order", notes)
     SELECT isin, name, short_name, color,
       CASE WHEN asset_class IN ('commodity', 'crypto') THEN 'etc' ELSE 'fund' END,
       json_patch('{}', CASE WHEN asset_class IN ('commodity', 'crypto')
         THEN json_object(
           'underlying', CASE asset_class WHEN 'crypto' THEN 'crypto' ELSE 'other_commodity' END,
           'ter', CASE WHEN ter > 0 AND ter <= 5 THEN ter END)
         ELSE json_object(
           'acc', json(CASE acc WHEN 1 THEN 'true' ELSE 'false' END),
           'assetClass', CASE WHEN asset_class IN ('equity', 'bond', 'money_market', 'reit', 'mixed') THEN asset_class ELSE 'other' END,
           'region', CASE WHEN region IN ('developed', 'emerging', 'global', 'europe', 'us', 'other') THEN region END,
           'ter', CASE WHEN ter > 0 AND ter <= 5 THEN ter END)
         END),
       active, target_pct, fold_into, "order", notes
     FROM holdings`,
    `DROP TABLE holdings`,
    `ALTER TABLE holdings_v18 RENAME TO holdings`,
  ],
  [
    `UPDATE transactions SET amount = ROUND(amount + tax, 8)
     WHERE source = 'trade_republic' AND type IN ('DIVIDEND', 'INTEREST') AND tax != 0`,
  ],
  [
    // Goals saved before they had a start month start at the latest snapshot.
    `UPDATE settings SET value = (
       SELECT json_group_array(json(json_insert(g.value, '$.since', COALESCE(
         (SELECT substr(MAX(date), 1, 7) FROM snapshots),
         strftime('%Y-%m', 'now', 'start of month', '-1 day')))))
       FROM json_each(settings.value) AS g WHERE g.type = 'object')
     WHERE key = 'goals' AND json_valid(value)`,
  ],
];
