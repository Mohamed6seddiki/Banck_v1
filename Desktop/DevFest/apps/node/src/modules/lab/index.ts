/**
 * Laboratory module (Phase 2.3).
 *
 * Consumes LabOrderRequested events, tracks specimens, submits results, and
 * enforces mandatory 2nd-person verification (FR-41). When the lab module or
 * gateway is down, orders queue as `awaiting_lab` (FR-13).
 */
import type Database from 'better-sqlite3';
import { ulid } from 'ulid';
import { appendEntry } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';
import type { EventBus } from '../../core/event-bus.js';

export interface LabDeps {
  db: Database.Database;
  signingKeyPem: string;
  orgId: string;
  bus: EventBus;
  /** Health flag for the lab module (FR-13). */
  enabled: boolean;
}

/**
 * Create a lab order (ServiceRequest). If the lab module is disabled, the
 * order is accepted but stays `awaiting_lab` (FR-13).
 */
export function createLabOrder(
  deps: LabDeps,
  actor: Actor,
  input: { patient_id: string; encounter_id?: string | null; test_codes: string[]; priority?: 'routine' | 'urgent' | 'stat' },
): { orderId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'lab_order');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const orderId = ulid();
  const status = deps.enabled ? 'awaiting_lab' : 'awaiting_lab';
  db.prepare(
    `INSERT INTO orders (order_id, patient_id, encounter_id, test_codes, priority, status)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(orderId, input.patient_id, input.encounter_id ?? null, JSON.stringify(input.test_codes), input.priority ?? 'routine', status);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: input.patient_id,
    type: 'LabOrderRequested',
    payload: { order_id: orderId, patient_id: input.patient_id, test_codes: input.test_codes, priority: input.priority ?? 'routine' },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  // Emit the event to the lab module (queues if lab is down).
  bus.publish('lab', 'LabOrderRequested', { orderId, patientId: input.patient_id, encounterId: input.encounter_id ?? null, testCodes: input.test_codes, priority: input.priority ?? 'routine' }, `lab-order-${orderId}`);

  return { orderId, status };
}

/**
 * Update specimen status (FR-40).
 */
export function updateSpecimen(
  deps: LabDeps,
  actor: Actor,
  orderId: string,
  specimenStatus: 'ordered' | 'collected' | 'in_progress' | 'rejected' | 'completed',
  reason?: string,
): void {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'lab_order');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const order = db.prepare('SELECT patient_id FROM orders WHERE order_id = ?').get(orderId) as { patient_id: string } | undefined;
  if (!order) throw new Error('NOT_FOUND: order');

  const newStatus = specimenStatus === 'completed' ? 'result_ready' : 'in_progress';
  db.prepare('UPDATE orders SET status = ? WHERE order_id = ?').run(newStatus, orderId);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: order.patient_id,
    type: 'SpecimenUpdated',
    payload: { order_id: orderId, specimen_status: specimenStatus, reason: reason ?? null },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('lab', 'SpecimenUpdated', { orderId, specimenStatus, reason }, `specimen-${orderId}-${specimenStatus}`);
}

/**
 * Submit a draft lab result (DiagnosticReport).
 */
export function submitLabResult(
  deps: LabDeps,
  actor: Actor,
  input: { order_id: string; values_json: string },
): { resultId: string } {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'lab_result');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const order = db.prepare('SELECT patient_id FROM orders WHERE order_id = ?').get(input.order_id) as { patient_id: string } | undefined;
  if (!order) throw new Error('NOT_FOUND: order');

  const resultId = ulid();
  db.prepare(
    `INSERT INTO results (result_id, order_id, patient_id, author_id, verifier_id, values_json, status)
     VALUES (?, ?, ?, ?, NULL, ?, 'draft')`,
  ).run(resultId, input.order_id, order.patient_id, actor.userId, input.values_json);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: order.patient_id,
    type: 'LabResult',
    payload: { result_id: resultId, order_id: input.order_id, author_id: actor.userId, status: 'draft' },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  return { resultId };
}

/**
 * Mandatory 2nd-person verification (FR-41). The verifier is the authenticated
 * actor making the call and must be a different person than the author.
 */
export function verifyLabResult(
  deps: LabDeps,
  actor: Actor,
  resultId: string,
): void {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'verify', 'lab_result');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const result = db.prepare('SELECT * FROM results WHERE result_id = ?').get(resultId) as
    | { result_id: string; order_id: string; patient_id: string; author_id: string; status: string }
    | undefined;
  if (!result) throw new Error('NOT_FOUND: result');
  if (result.status === 'verified') throw new Error('ALREADY_VERIFIED');

  // FR-41: verifier (the authenticated actor) must differ from the author.
  if (actor.userId === result.author_id) {
    throw new Error('VERIFIER_MUST_DIFFER_FROM_AUTHOR');
  }

  db.prepare('UPDATE results SET verifier_id = ?, status = \'verified\' WHERE result_id = ?').run(actor.userId, resultId);
  db.prepare('UPDATE orders SET status = \'verified\' WHERE order_id = ?').run(result.order_id);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: result.patient_id,
    type: 'LabResultVerified',
    payload: { result_id: resultId, order_id: result.order_id, verifier_id: actor.userId },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('lab', 'LabResultVerified', { resultId, orderId: result.order_id, patientId: result.patient_id, verifierId: actor.userId }, `lab-verified-${resultId}`);
}

/**
 * Register the lab module's event handlers on the bus.
 */
export function registerLabHandlers(deps: LabDeps, bus: EventBus): void {
  // LabOrderRequested: mark the order as in_progress when the lab is up.
  bus.registerHandler('lab', async (payload) => {
    const p = payload as { orderId: string };
    if (!deps.enabled) return; // stays awaiting_lab
    deps.db.prepare(`UPDATE orders SET status = 'in_progress' WHERE order_id = ? AND status = 'awaiting_lab'`).run(p.orderId);
  });
}
