import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { readFileSync } from 'fs';
import initSqlJs from 'sql.js';
import { SCHEMA_DDL, SCHEMA_VERSION } from '../src/db/schema.ts';
import { MIGRATIONS } from '../src/db/migrations.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const wasmPath = resolve(__dirname, '../node_modules/sql.js/dist/sql-wasm.wasm');
const wasmBinary = new Uint8Array(readFileSync(wasmPath)).buffer;

async function main(): Promise<void> {
  console.log('wealth-tracker — schema migration dry-run\n');
  console.log(`Current SCHEMA_VERSION: ${SCHEMA_VERSION}`);
  console.log(
    `Total migration slots:  ${MIGRATIONS.length - 1} (indices 1–${MIGRATIONS.length - 1})\n`,
  );

  const SQL = await initSqlJs({ wasmBinary, useOldExtensionFunctions: false });
  const db = new SQL.Database();

  for (const stmt of SCHEMA_DDL) {
    try {
      db.run(stmt);
    } catch (err) {
      console.error('✗ SCHEMA_DDL statement failed:');
      console.error(`  ${stmt.trim().split('\n')[0]}…`);
      console.error(`  Error: ${(err as Error).message}`);
      process.exit(1);
    }
  }
  db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '${SCHEMA_VERSION}')`);
  console.log(`✓ Base schema initialised at version ${SCHEMA_VERSION} (SCHEMA_DDL).\n`);

  const pendingIndices: number[] = [];
  for (let v = SCHEMA_VERSION + 1; v < MIGRATIONS.length; v++) {
    if (MIGRATIONS[v] && MIGRATIONS[v].length > 0) {
      pendingIndices.push(v);
    }
  }

  if (pendingIndices.length === 0) {
    console.log('No pending migrations found. Schema is current.');
    console.log(
      '\nTo test a new migration, add SQL to MIGRATIONS[SCHEMA_VERSION + 1] in\n' +
        'src/db/migrations.ts (without bumping SCHEMA_VERSION yet), then re-run\n' +
        'this script.',
    );
    db.close();
    console.log('\nDry-run complete. ✓');
    return;
  }

  console.log(`Pending migrations to run: [${pendingIndices.join(', ')}]\n`);

  let applied = 0;
  for (const v of pendingIndices) {
    const stmts = MIGRATIONS[v];
    db.run('BEGIN');
    try {
      for (const stmt of stmts) {
        db.run(stmt);
      }
      db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '${v}')`);
      db.run('COMMIT');
      console.log(
        `✓ Migration [${v}] OK (${stmts.length} statement${stmts.length === 1 ? '' : 's'})`,
      );
      applied++;
    } catch (err) {
      db.run('ROLLBACK');
      console.error(`\n✗ Migration [${v}] FAILED.`);
      console.error(`  Error: ${(err as Error).message}`);
      process.exit(1);
    }
  }

  db.close();
  console.log(`\n${applied} pending migration${applied === 1 ? '' : 's'} applied successfully. ✓`);
}

main().catch((err: unknown) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
