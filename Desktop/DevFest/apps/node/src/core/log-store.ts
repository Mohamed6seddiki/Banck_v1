/**
 * Dual-chain append-only log (ADR-002, Section 5.1).
 *
 * Implements:
 *  - appendEntry(): salted payload_hash, atomic IMMEDIATE transaction for
 *    seq/prev_hash/hash/Ed25519 signature/entry_payloads/entry_status=LOCAL.
 *  - verifyChains(): walk LOCAL and SHARE from seq=1 to MAX(seq), verifying
 *    prev_hash, canonical hash, and Ed25519 signature.
 */
import { createHash, createHmac, randomBytes, sign, verify } from 'node:crypto';
import type Database from 'better-sqlite3';
import { canonicalJson } from '@hospital/shared';
import { ulid } from 'ulid';
import type { ChainId, ShareClass } from '@hospital/shared';

/** 64 zero hex chars — the genesis prev_hash for seq = 1. */
export const GENESIS_PREV_HASH = '0'.repeat(64);

export interface AppendEntryInput {
  chainId: ChainId;
  orgId: string;
  patientId: string | null;
  type: string;
  /** The FHIR-shaped payload body (stored in entry_payloads, hashed via salt). */
  payload: unknown;
  authorId: string;
  shareClass: ShareClass;
  version?: number;
  supersedes?: string | null;
  createdAt?: string;
}

export interface AppendedEntry {
  entryId: string;
  chainId: ChainId;
  seq: number;
  hash: string;
  payloadHash: string;
}

/**
 * Compute the salted payload hash: sha256Hex(canonicalJson({ payload, salt })).
 */
export function computePayloadHash(payload: unknown, saltHex: string): string {
  const salt = Buffer.from(saltHex, 'hex');
  const canonical = canonicalJson({ payload, salt: saltHex });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Compute the entry hash input and hash (Section 5.1).
 */
export function computeEntryHash(fields: {
  chainId: ChainId;
  seq: number;
  prevHash: string;
  entryId: string;
  orgId: string;
  patientId: string | null;
  type: string;
  payloadHash: string;
  version: number;
  supersedes: string | null;
  authorId: string;
  createdAt: string;
  shareClass: ShareClass;
}): string {
  const entryHashInput = canonicalJson({
    chain_id: fields.chainId,
    seq: fields.seq,
    prev_hash: fields.prevHash,
    entry_id: fields.entryId,
    org_id: fields.orgId,
    patient_id: fields.patientId,
    type: fields.type,
    payload_hash: fields.payloadHash,
    version: fields.version,
    supersedes: fields.supersedes,
    author_id: fields.authorId,
    created_at: fields.createdAt,
    share_class: fields.shareClass,
  });
  return createHash('sha256').update(entryHashInput, 'utf8').digest('hex');
}

/**
 * Append a new entry to the given chain. Runs in an atomic IMMEDIATE
 * transaction so seq allocation, hash chaining, and payload/status writes are
 * all-or-nothing.
 */
export function appendEntry(
  db: Database.Database,
  signingKeyPem: string,
  input: AppendEntryInput,
): AppendedEntry {
  const {
    chainId,
    orgId,
    patientId,
    type,
    payload,
    authorId,
    shareClass,
    version = 1,
    supersedes = null,
    createdAt = new Date().toISOString(),
  } = input;

  const entryId = ulid();
  const saltHex = randomBytes(16).toString('hex');
  const payloadHash = computePayloadHash(payload, saltHex);

  let seq = 0;
  let hash = '';

  const tx = db.transaction(() => {
    // Allocate the next seq for this chain (IMMEDIATE lock via transaction).
    const row = db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM log_entries WHERE chain_id = ?')
      .get(chainId) as { maxSeq: number };
    seq = row.maxSeq + 1;
    const prevHash = seq === 1 ? GENESIS_PREV_HASH : getHashAtSeq(db, chainId, seq - 1);

    hash = computeEntryHash({
      chainId,
      seq,
      prevHash,
      entryId,
      orgId,
      patientId,
      type,
      payloadHash,
      version,
      supersedes,
      authorId,
      createdAt,
      shareClass,
    });

    // Ed25519 signature over the hex-decoded hash.
    const signature = sign(null, Buffer.from(hash, 'hex'), signingKeyPem).toString('hex');

    db.prepare(
      `INSERT INTO log_entries
         (entry_id, chain_id, seq, prev_hash, hash, signature, org_id, patient_id,
          type, payload_hash, version, supersedes, author_id, created_at, share_class)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(entryId, chainId, seq, prevHash, hash, signature, orgId, patientId, type, payloadHash, version, supersedes, authorId, createdAt, shareClass);

    db.prepare(
      `INSERT INTO entry_status (entry_id, status, commit_index, updated_at)
       VALUES (?, 'LOCAL', NULL, ?)`,
    ).run(entryId, createdAt);

    db.prepare(
      `INSERT INTO entry_payloads (entry_id, payload_json, salt_hex, erased_at)
       VALUES (?, ?, ?, NULL)`,
    ).run(entryId, JSON.stringify(payload), saltHex);
  });
  tx.immediate();

  return { entryId, chainId, seq, hash, payloadHash };
}

/** Fetch the hash at a given chain/seq (assumes it exists). */
function getHashAtSeq(db: Database.Database, chainId: ChainId, seq: number): string {
  const row = db
    .prepare('SELECT hash FROM log_entries WHERE chain_id = ? AND seq = ?')
    .get(chainId, seq) as { hash: string } | undefined;
  if (!row) {
    throw new Error(`Missing entry at ${chainId} seq=${seq} while chaining.`);
  }
  return row.hash;
}

export interface ChainVerificationResult {
  chainId: ChainId;
  verified: boolean;
  /** The exact (chain_id, seq) where verification failed, if any. */
  brokenSeq: number | null;
  reason: string | null;
  totalEntries: number;
}

/**
 * Verify a single chain from seq=1 to MAX(seq). Checks prev_hash linkage,
 * recomputes the canonical hash, and verifies the Ed25519 signature.
 */
export function verifyChain(
  db: Database.Database,
  chainId: ChainId,
  signingPubPem: string,
): ChainVerificationResult {
  const rows = db
    .prepare(
      `SELECT entry_id, seq, prev_hash, hash, signature, org_id, patient_id, type,
              payload_hash, version, supersedes, author_id, created_at, share_class
       FROM log_entries WHERE chain_id = ? ORDER BY seq ASC`,
    )
    .all(chainId) as Array<{
    entry_id: string;
    seq: number;
    prev_hash: string;
    hash: string;
    signature: string;
    org_id: string;
    patient_id: string | null;
    type: string;
    payload_hash: string;
    version: number;
    supersedes: string | null;
    author_id: string;
    created_at: string;
    share_class: ShareClass;
  }>;

  let prevHash = GENESIS_PREV_HASH;
  for (const row of rows) {
    // 1. prev_hash linkage.
    if (row.prev_hash !== prevHash) {
      return {
        chainId,
        verified: false,
        brokenSeq: row.seq,
        reason: `prev_hash mismatch at seq ${row.seq}`,
        totalEntries: rows.length,
      };
    }

    // 2. Recompute canonical hash.
    const expectedHash = computeEntryHash({
      chainId,
      seq: row.seq,
      prevHash: row.prev_hash,
      entryId: row.entry_id,
      orgId: row.org_id,
      patientId: row.patient_id,
      type: row.type,
      payloadHash: row.payload_hash,
      version: row.version,
      supersedes: row.supersedes,
      authorId: row.author_id,
      createdAt: row.created_at,
      shareClass: row.share_class,
    });
    if (expectedHash !== row.hash) {
      return {
        chainId,
        verified: false,
        brokenSeq: row.seq,
        reason: `hash mismatch at seq ${row.seq}`,
        totalEntries: rows.length,
      };
    }

    // 3. Verify Ed25519 signature over the hex-decoded hash.
    const sigOk = verify(null, Buffer.from(row.hash, 'hex'), signingPubPem, Buffer.from(row.signature, 'hex'));
    if (!sigOk) {
      return {
        chainId,
        verified: false,
        brokenSeq: row.seq,
        reason: `signature verification failed at seq ${row.seq}`,
        totalEntries: rows.length,
      };
    }

    prevHash = row.hash;
  }

  return { chainId, verified: true, brokenSeq: null, reason: null, totalEntries: rows.length };
}

/**
 * Verify both LOCAL and SHARE chains. Returns per-chain results.
 */
export function verifyChains(
  db: Database.Database,
  signingPubPem: string,
): { local: ChainVerificationResult; share: ChainVerificationResult } {
  return {
    local: verifyChain(db, 'LOCAL', signingPubPem),
    share: verifyChain(db, 'SHARE', signingPubPem),
  };
}

/**
 * Compute a patient_key: HMAC-SHA256 of normalized national ID + DOB with the
 * node-local salt. Empty when there is no national ID (ADR-004).
 */
export function computePatientKey(nationalId: string | null, dob: string | null, saltHex: string): string {
  if (!nationalId) return '';
  const normalized = `${nationalId.trim().toUpperCase()}|${(dob ?? '').trim()}`;
  return createHmac('sha256', Buffer.from(saltHex, 'hex')).update(normalized).digest('hex');
}
