/**
 * Test helpers: isolated in-memory-ish DB (temp file) + fresh keys per test.
 */
import { openDb, closeDb } from '../src/db/client.js';
import { loadOrGenerateKeys } from '../src/core/keys.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';

export interface TestEnv {
  db: Database.Database;
  keys: ReturnType<typeof loadOrGenerateKeys>;
  cleanup: () => void;
}

/**
 * Create an isolated test environment: a temp SQLite DB and a temp keys dir.
 */
export function makeTestEnv(): TestEnv {
  const dir = mkdtempSync(join(tmpdir(), 'hn-test-'));
  const dbPath = join(dir, 'test.db');
  const keysDir = join(dir, 'keys');
  const db = openDb({ path: dbPath });
  const keys = loadOrGenerateKeys(keysDir);
  return {
    db,
    keys,
    cleanup: () => {
      closeDb(db);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
