/**
 * Centralized authorization (ADR-006, Section 6).
 *
 * authorize(actor, action, resource, context) enforces the permissions matrix
 * and appends a mandatory audit entry to the LOCAL chain for every ALLOW and
 * DENY (FR-92, FR-94). Break-glass (FR-93) is handled here too.
 */
import type Database from 'better-sqlite3';
import { isPermitted, type Action, type Resource, type Role } from '@hospital/shared';
import { appendEntry } from './log-store.js';

export interface Actor {
  userId: string;
  username: string;
  role: Role;
  department: string | null;
}

export interface AuthorizeContext {
  patientId?: string | null;
  /** True when the actor holds an active break-glass override for this patient. */
  breakGlassActive?: boolean;
}

export interface AuthorizeResult {
  allowed: boolean;
  reason: string;
  /** The audit entry id appended to the LOCAL chain. */
  auditEntryId: string;
}

/**
 * Authorize an action and append a mandatory audit entry to the LOCAL chain.
 * Every call (ALLOW or DENY) is logged — this is the read/write audit trail.
 */
export function authorize(
  db: Database.Database,
  signingKeyPem: string,
  orgId: string,
  actor: Actor,
  action: Action,
  resource: Resource,
  context: AuthorizeContext = {},
): AuthorizeResult {
  const permitted = isPermitted(actor.role, action, resource);

  // Break-glass: a clinician with an active override may read patient data
  // even if the matrix would deny it (logged, time-boxed).
  const breakGlassOverride =
    context.breakGlassActive === true && action === 'read' && resource === 'patient_demographics';

  const allowed = permitted || breakGlassOverride;
  const reason = permitted
    ? `role ${actor.role} permitted ${action} on ${resource}`
    : breakGlassOverride
      ? `break-glass override for ${actor.username}`
      : `role ${actor.role} not permitted ${action} on ${resource}`;

  // Mandatory audit entry to the LOCAL chain (never leaves the hospital).
  const audit = appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: context.patientId ?? null,
    type: 'Audit',
    payload: {
      decision: allowed ? 'ALLOW' : 'DENY',
      actor_id: actor.userId,
      actor_username: actor.username,
      actor_role: actor.role,
      action,
      resource,
      patient_id: context.patientId ?? null,
      reason,
      break_glass: breakGlassOverride,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  return { allowed, reason, auditEntryId: audit.entryId };
}

export interface BreakGlassResult {
  allowed: boolean;
  reason: string;
  auditEntryId: string;
  expiresAt: string;
}

/**
 * Invoke break-glass emergency access (FR-93). Requires a written reason,
 * grants temporary read access, flags the event in the LOCAL chain, and
 * places it in the admin review queue.
 */
export function invokeBreakGlass(
  db: Database.Database,
  signingKeyPem: string,
  orgId: string,
  actor: Actor,
  patientId: string,
  reason: string,
  ttlMinutes = 30,
): BreakGlassResult {
  if (!reason || reason.trim().length < 5) {
    // Still audit the attempt (DENY) so abuse is visible.
    const audit = appendEntry(db, signingKeyPem, {
      chainId: 'LOCAL',
      orgId,
      patientId,
      type: 'BreakGlass',
      payload: { decision: 'DENY', actor_id: actor.userId, reason: 'insufficient reason', patient_id: patientId },
      authorId: actor.userId,
      shareClass: 'LOCAL_ONLY',
    });
    return {
      allowed: false,
      reason: 'Break-glass requires a written reason (min 5 chars).',
      auditEntryId: audit.entryId,
      expiresAt: new Date().toISOString(),
    };
  }

  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();
  const audit = appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId,
    type: 'BreakGlass',
    payload: {
      decision: 'ALLOW',
      actor_id: actor.userId,
      actor_username: actor.username,
      actor_role: actor.role,
      patient_id: patientId,
      reason,
      expires_at: expiresAt,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  return { allowed: true, reason: 'break-glass granted', auditEntryId: audit.entryId, expiresAt };
}
