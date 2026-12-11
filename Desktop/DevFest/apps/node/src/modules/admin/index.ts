/**
 * Admin module (Phase 3.5).
 *
 * Module health flags, module toggle (FR-13), and audit view
 * (including break-glass review queue).
 */
import type Database from 'better-sqlite3';
import { appendEntry } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';

export interface AdminDeps {
  db: Database.Database;
  signingKeyPem: string;
  orgId: string;
}

/**
 * Toggle a module's enabled/disabled state (FR-13).
 * Stored in a lightweight `module_flags` table (created on first use).
 */
export function toggleModule(
  deps: AdminDeps,
  actor: Actor,
  moduleName: string,
  enabled: boolean,
): { module: string; enabled: boolean } {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'toggle', 'local_audit_break_glass');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  // Ensure the module_flags table exists.
  db.exec(`CREATE TABLE IF NOT EXISTS module_flags (
    module_name TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  )`);

  db.prepare(
    `INSERT INTO module_flags (module_name, enabled, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(module_name) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`,
  ).run(moduleName, enabled ? 1 : 0, new Date().toISOString());

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: null,
    type: 'ModuleToggled',
    payload: { module: moduleName, enabled, actor_id: actor.userId },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  return { module: moduleName, enabled };
}

/**
 * Get all module health flags.
 */
export function getModuleFlags(db: Database.Database): Record<string, boolean> {
  db.exec(`CREATE TABLE IF NOT EXISTS module_flags (
    module_name TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  )`);
  const rows = db.prepare('SELECT module_name, enabled FROM module_flags').all() as Array<{ module_name: string; enabled: number }>;
  const flags: Record<string, boolean> = {};
  for (const row of rows) {
    flags[row.module_name] = row.enabled === 1;
  }
  return flags;
}

/**
 * Get the audit log (LOCAL chain entries of type Audit, BreakGlass, ModuleToggled).
 */
export function getAuditLog(
  deps: AdminDeps,
  actor: Actor,
  limit = 50,
): Array<{ entryId: string; type: string; payload: unknown; authorId: string; createdAt: string }> {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'read', 'local_audit_break_glass');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const rows = db.prepare(
    `SELECT le.entry_id, le.type, le.author_id, le.created_at, ep.payload_json
     FROM log_entries le
     JOIN entry_payloads ep ON ep.entry_id = le.entry_id
     WHERE le.type IN ('Audit', 'BreakGlass', 'ModuleToggled')
     ORDER BY le.seq DESC
     LIMIT ?`,
  ).all(limit) as Array<{ entry_id: string; type: string; author_id: string; created_at: string; payload_json: string }>;

  return rows.map((r) => ({
    entryId: r.entry_id,
    type: r.type,
    payload: JSON.parse(r.payload_json),
    authorId: r.author_id,
    createdAt: r.created_at,
  }));
}

/**
 * Get the break-glass review queue (all BreakGlass entries).
 */
export function getBreakGlassQueue(
  deps: AdminDeps,
  actor: Actor,
): Array<{ entryId: string; payload: unknown; authorId: string; createdAt: string }> {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'read', 'local_audit_break_glass');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const rows = db.prepare(
    `SELECT le.entry_id, le.author_id, le.created_at, ep.payload_json
     FROM log_entries le
     JOIN entry_payloads ep ON ep.entry_id = le.entry_id
     WHERE le.type = 'BreakGlass'
     ORDER BY le.seq DESC`,
  ).all() as Array<{ entry_id: string; author_id: string; created_at: string; payload_json: string }>;

  return rows.map((r) => ({
    entryId: r.entry_id,
    payload: JSON.parse(r.payload_json),
    authorId: r.author_id,
    createdAt: r.created_at,
  }));
}
