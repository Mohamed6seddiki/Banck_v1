/**
 * SQLite client (ADR-003). Opens the database with WAL mode,
 * synchronous=FULL, and foreign_keys=ON, and applies schema.sql.
 */
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface DbOptions {
  /** Path to the SQLite file. Defaults to env DB_PATH or a local dev file. */
  path?: string;
}

/**
 * Open (or create) the hospital node database and ensure the schema exists.
 * Returns a configured `better-sqlite3` instance.
 */
export function openDb(options: DbOptions = {}): Database.Database {
  const path = options.path ?? process.env.DB_PATH ?? join(__dirname, '..', '..', 'hospital.db');

  const db = new Database(path);

  // ADR-003: WAL + synchronous=FULL + foreign_keys=ON.
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = FULL');
  db.pragma('foreign_keys = ON');

  // Apply schema (idempotent — uses IF NOT EXISTS).
  const schemaSql = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schemaSql);

  return db;
}

/**
 * Close a database opened by {@link openDb}.
 */
export function closeDb(db: Database.Database): void {
  db.close();
}
