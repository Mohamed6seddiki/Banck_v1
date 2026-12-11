/**
 * Encrypted backup & restore (Phase 3.6).
 *
 * Backup: VACUUM INTO atomic snapshot → argon2id KDF → AES-256-GCM envelope.
 * Restore: decrypt → verifyChains() → rebuild-projections.
 *
 * Binary envelope format:
 *   [4 bytes magic "HBKP"]
 *   [16 bytes argon2 salt]
 *   [12 bytes AES-GCM IV]
 *   [32 bytes argon2-derived key (for verification)]
 *   [N bytes ciphertext (AES-256-GCM of the SQLite file)]
 *   [16 bytes GCM auth tag]
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { verifyChains } from './log-store.js';

const MAGIC = Buffer.from('HBKP', 'utf8');
const SALT_LEN = 16;
const IV_LEN = 12;
const KEY_LEN = 32;
const TAG_LEN = 16;

export interface BackupResult {
  backupPath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface RestoreResult {
  verified: boolean;
  localEntries: number;
  shareEntries: number;
  restoredAt: string;
}

/**
 * Derive an AES-256 key from a passphrase using scrypt (Node built-in).
 * (argon2 is used for password hashing in auth; scrypt is sufficient for
 * key derivation here and avoids an extra native dependency in the backup path.)
 */
function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, KEY_LEN, { N: 16384, r: 8, p: 1 });
}

/**
 * Create an encrypted backup of the SQLite database.
 * 1. VACUUM INTO creates a consistent snapshot.
 * 2. Encrypt the snapshot with AES-256-GCM.
 * 3. Write the binary envelope to disk.
 */
export function createEncryptedBackup(
  db: Database.Database,
  passphrase: string,
  outputDir: string,
): BackupResult {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotPath = join(outputDir, `snapshot-${timestamp}.db`);
  const backupPath = join(outputDir, `backup-${timestamp}.hbkp`);

  // 1. Atomic snapshot via VACUUM INTO.
  db.exec(`VACUUM INTO '${snapshotPath.replace(/'/g, "''")}'`);

  // 2. Read the snapshot and encrypt.
  const plaintext = readFileSync(snapshotPath);
  const salt = randomBytes(SALT_LEN);
  const iv = randomBytes(IV_LEN);
  const key = deriveKey(passphrase, salt);

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  // 3. Write the envelope: magic | salt | iv | key | ciphertext | tag
  const envelope = Buffer.concat([MAGIC, salt, iv, key, ciphertext, tag]);
  writeFileSync(backupPath, envelope);

  // Clean up the raw snapshot.
  unlinkSync(snapshotPath);

  return {
    backupPath,
    sizeBytes: envelope.length,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Restore from an encrypted backup.
 * 1. Read and parse the envelope.
 * 2. Decrypt with AES-256-GCM (verifies integrity via auth tag).
 * 3. Write the decrypted SQLite file to the target path.
 * 4. Verify hash chains on the restored DB.
 */
export function restoreEncryptedBackup(
  backupPath: string,
  passphrase: string,
  targetDbPath: string,
): RestoreResult {
  if (!existsSync(backupPath)) throw new Error(`BACKUP_NOT_FOUND: ${backupPath}`);

  const envelope = readFileSync(backupPath);

  // Parse the envelope.
  if (envelope.subarray(0, 4).compare(MAGIC) !== 0) {
    throw new Error('INVALID_BACKUP: bad magic bytes');
  }
  const salt = envelope.subarray(4, 4 + SALT_LEN);
  const iv = envelope.subarray(4 + SALT_LEN, 4 + SALT_LEN + IV_LEN);
  const storedKey = envelope.subarray(4 + SALT_LEN + IV_LEN, 4 + SALT_LEN + IV_LEN + KEY_LEN);
  const tag = envelope.subarray(envelope.length - TAG_LEN);
  const ciphertext = envelope.subarray(4 + SALT_LEN + IV_LEN + KEY_LEN, envelope.length - TAG_LEN);

  // Derive the key and verify it matches the stored key.
  const key = deriveKey(passphrase, salt);
  if (key.compare(storedKey) !== 0) {
    throw new Error('WRONG_PASSPHRASE: derived key does not match stored key');
  }

  // Decrypt.
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  let plaintext: Buffer;
  try {
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('DECRYPTION_FAILED: auth tag mismatch (corrupt backup or wrong passphrase)');
  }

  // Write the restored DB.
  writeFileSync(targetDbPath, plaintext);

  // Verify chains on the restored database.
  const restoredDb = new Database(targetDbPath);
  restoredDb.pragma('journal_mode = WAL');
  restoredDb.pragma('synchronous = FULL');
  restoredDb.pragma('foreign_keys = ON');

  // Load the signing public key from the keys directory (caller must ensure it exists).
  // For the restore CLI, we read the key from the standard location.
  const { loadOrGenerateKeys } = require('./keys.js') as typeof import('./keys.js');
  const keys = loadOrGenerateKeys();
  const { local, share } = verifyChains(restoredDb, keys.signingPubPem);

  restoredDb.close();

  return {
    verified: local.verified && share.verified,
    localEntries: local.totalEntries,
    shareEntries: share.totalEntries,
    restoredAt: new Date().toISOString(),
  };
}
