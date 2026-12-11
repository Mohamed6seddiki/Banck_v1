/**
 * Restore-backup CLI (Phase 3.6).
 *
 * Usage:
 *   npm run restore-backup --workspace=apps/node -- <backupPath> <passphrase> [targetDbPath]
 *
 * Decrypts the backup, writes the SQLite file, verifies chains, and
 * rebuilds projections.
 */
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreEncryptedBackup } from '../core/backup.js';

const here = dirname(fileURLToPath(import.meta.url));

const [backupPath, passphrase, targetDbPath] = process.argv.slice(2);

if (!backupPath || !passphrase) {
  console.error('Usage: restore-backup <backupPath> <passphrase> [targetDbPath]');
  process.exit(1);
}

const target = targetDbPath ?? resolve(here, '../../data/hospital.db');

console.log(`[restore] restoring from ${backupPath} to ${target}...`);
const result = restoreEncryptedBackup(backupPath, passphrase, target);

if (!result.verified) {
  console.error(`[restore] CHAIN VERIFICATION FAILED after restore. local=${result.localEntries}, share=${result.shareEntries}`);
  process.exit(1);
}

console.log(`[restore] chains verified (local=${result.localEntries}, share=${result.shareEntries})`);

// Rebuild projections from the restored log (spawn the rebuild CLI).
console.log('[restore] rebuilding projections...');
const rebuildScript = resolve(here, 'rebuild.ts');
execSync(`node --import tsx "${rebuildScript}"`, { stdio: 'inherit', env: { ...process.env, DB_PATH: target } });

console.log('[restore] done. Node is ready to start.');
