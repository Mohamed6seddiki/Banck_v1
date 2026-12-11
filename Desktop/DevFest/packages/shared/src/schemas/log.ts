/**
 * Log entry, share class, entry status, access grant, and peer enrollment
 * schemas (ARCHITECTURE.md ADR-002, ADR-009, ADR-011, Section 5.2).
 */
import { z } from 'zod';

/** Share class boundary for what may leave the hospital. */
export const ShareClassSchema = z.enum(['LOCAL_ONLY', 'SHAREABLE', 'SHARED']);
export type ShareClass = z.infer<typeof ShareClassSchema>;

/** Lifecycle status of a log entry. */
export const EntryStatusSchema = z.enum(['LOCAL', 'PENDING', 'CONFIRMED', 'DISPUTED']);
export type EntryStatus = z.infer<typeof EntryStatusSchema>;

/** Which chain an entry belongs to. */
export const ChainIdSchema = z.enum(['LOCAL', 'SHARE']);
export type ChainId = z.infer<typeof ChainIdSchema>;

/**
 * A single append-only, signed log entry (the source of truth).
 * `payload_hash` is SHA-256 of canonical JSON `{ payload, salt }`.
 */
export const LogEntrySchema = z.object({
  entry_id: z.string().min(1),
  chain_id: ChainIdSchema,
  seq: z.number().int().positive(),
  prev_hash: z.string().min(1),
  hash: z.string().min(1),
  signature: z.string().min(1),
  org_id: z.string().min(1),
  patient_id: z.string().min(1).nullable(),
  type: z.string().min(1),
  payload_hash: z.string().min(1),
  version: z.number().int().positive().default(1),
  supersedes: z.string().min(1).nullable(),
  author_id: z.string().min(1),
  created_at: z.string().min(1),
  share_class: ShareClassSchema,
});
export type LogEntry = z.infer<typeof LogEntrySchema>;

/** Mutable status row for a log entry. */
export const EntryStatusRowSchema = z.object({
  entry_id: z.string().min(1),
  status: EntryStatusSchema,
  commit_index: z.number().int().nonnegative().nullable(),
  updated_at: z.string().min(1),
});
export type EntryStatusRow = z.infer<typeof EntryStatusRowSchema>;

/** Encrypted body row (payload stored outside the hash chain). */
export const EntryPayloadSchema = z.object({
  entry_id: z.string().min(1),
  payload_json: z.string().min(1),
  salt_hex: z.string().min(1),
  erased_at: z.string().min(1).nullable(),
});
export type EntryPayload = z.infer<typeof EntryPayloadSchema>;

/** Access grant projection (who may read a shared entry/patient). */
export const AccessGrantSchema = z.object({
  grant_id: z.string().min(1),
  grantee_org_id: z.string().min(1),
  scope_type: z.enum(['ENTRY', 'PATIENT']),
  scope_id: z.string().min(1),
  expires_at: z.string().min(1).nullable(),
});
export type AccessGrant = z.infer<typeof AccessGrantSchema>;

/** Peer enrollment governance entry (peer_registry projection source). */
export const PeerEnrolledSchema = z.object({
  org_id: z.string().min(1),
  signing_pub_key: z.string().min(1),
  encryption_pub_key: z.string().min(1),
  valid_from_seq: z.number().int().nonnegative(),
  valid_until_seq: z.number().int().nonnegative().nullable(),
  status: z.enum(['active', 'revoked']),
});
export type PeerEnrolled = z.infer<typeof PeerEnrolledSchema>;
