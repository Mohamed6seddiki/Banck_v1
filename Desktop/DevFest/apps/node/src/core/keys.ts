/**
 * Key custody (ADR-011.B). Generates or loads the three node secrets:
 *   1. node_signing_key    (Ed25519 private key)
 *   2. node_encryption_key (X25519 private key)
 *   3. patient_local_salt  (256-bit random HMAC secret)
 *
 * Keys live in KEYS_DIR (/etc/hospital-node/keys, or ./.dev-keys locally)
 * with 0600 file permissions.
 */
import {
  generateKeyPairSync,
  createPrivateKey,
  createPublicKey,
  randomBytes,
} from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, chmodSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface NodeKeys {
  /** Ed25519 private key (PEM) used to sign log entries. */
  signingKeyPem: string;
  /** Ed25519 public key (PEM) for verification. */
  signingPubPem: string;
  /** X25519 private key (PEM) used for encryption key exchange. */
  encryptionKeyPem: string;
  /** X25519 public key (PEM). */
  encryptionPubPem: string;
  /** 256-bit random salt (hex) for patient_key HMAC. */
  patientLocalSaltHex: string;
}

const SIGNING_FILE = 'node_signing_key.pem';
const ENCRYPTION_FILE = 'node_encryption_key.pem';
const SALT_FILE = 'patient_local_salt.hex';

/**
 * Resolve the keys directory. Defaults to env KEYS_DIR, else ./.dev-keys.
 */
export function resolveKeysDir(): string {
  return process.env.KEYS_DIR ?? join(process.cwd(), '.dev-keys');
}

/**
 * Ensure a file has 0600 permissions (owner read/write only).
 *
 * The world-readable check is only enforced on POSIX (Linux/macOS/Docker),
 * where chmod is meaningful. On Windows (NTFS) chmod is a no-op and the mode
 * bits are not honored, so we set the intent but skip the strict check to keep
 * local dev working.
 */
function ensureRestrictedPermissions(filePath: string): void {
  chmodSync(filePath, 0o600);
  if (process.platform === 'win32') return;
  // Fail fast if the file is world-readable (ADR-011.B boot check).
  const mode = statSync(filePath).mode & 0o777;
  if (mode & 0o044) {
    throw new Error(`Key file ${filePath} is group/other readable (mode ${mode.toString(8)}); expected 0600.`);
  }
}

/**
 * Generate a fresh Ed25519 key pair and return { privatePem, publicPem }.
 */
function generateEd25519(): { privatePem: string; publicPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }) as string,
  };
}

/**
 * Generate a fresh X25519 key pair and return { privatePem, publicPem }.
 */
function generateX25519(): { privatePem: string; publicPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync('x25519');
  return {
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }) as string,
  };
}

/**
 * Load or generate the node keys. If the keys directory is empty, all three
 * secrets are generated and written with 0600 permissions. Otherwise they are
 * loaded and their permissions are verified.
 */
export function loadOrGenerateKeys(keysDir: string = resolveKeysDir()): NodeKeys {
  mkdirSync(keysDir, { recursive: true, mode: 0o700 });

  // --- Signing key (Ed25519) ---
  const signingPath = join(keysDir, SIGNING_FILE);
  let signingKeyPem: string;
  let signingPubPem: string;
  if (existsSync(signingPath)) {
    signingKeyPem = readFileSync(signingPath, 'utf8');
    signingPubPem = createPublicKey(createPrivateKey(signingKeyPem)).export({ type: 'spki', format: 'pem' }) as string;
    ensureRestrictedPermissions(signingPath);
  } else {
    const gen = generateEd25519();
    signingKeyPem = gen.privatePem;
    signingPubPem = gen.publicPem;
    writeFileSync(signingPath, signingKeyPem, { mode: 0o600 });
    ensureRestrictedPermissions(signingPath);
  }

  // --- Encryption key (X25519) ---
  const encryptionPath = join(keysDir, ENCRYPTION_FILE);
  let encryptionKeyPem: string;
  let encryptionPubPem: string;
  if (existsSync(encryptionPath)) {
    encryptionKeyPem = readFileSync(encryptionPath, 'utf8');
    encryptionPubPem = createPublicKey(createPrivateKey(encryptionKeyPem)).export({ type: 'spki', format: 'pem' }) as string;
    ensureRestrictedPermissions(encryptionPath);
  } else {
    const gen = generateX25519();
    encryptionKeyPem = gen.privatePem;
    encryptionPubPem = gen.publicPem;
    writeFileSync(encryptionPath, encryptionKeyPem, { mode: 0o600 });
    ensureRestrictedPermissions(encryptionPath);
  }

  // --- Patient local salt (256-bit) ---
  const saltPath = join(keysDir, SALT_FILE);
  let patientLocalSaltHex: string;
  if (existsSync(saltPath)) {
    patientLocalSaltHex = readFileSync(saltPath, 'utf8').trim();
    ensureRestrictedPermissions(saltPath);
  } else {
    patientLocalSaltHex = randomBytes(32).toString('hex');
    writeFileSync(saltPath, patientLocalSaltHex, { mode: 0o600 });
    ensureRestrictedPermissions(saltPath);
  }

  return {
    signingKeyPem,
    signingPubPem,
    encryptionKeyPem,
    encryptionPubPem,
    patientLocalSaltHex,
  };
}
