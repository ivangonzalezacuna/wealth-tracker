/**
 * Where the raw database file is stored in IndexedDB. Kept apart from connection.ts so the
 * end-to-end seed fixture can import the same values without loading the SQL engine.
 */
export const IDB_DB_NAME = 'wealth-tracker-sqlite';
export const IDB_STORE = 'db-store';
export const IDB_KEY = 'main.db';
