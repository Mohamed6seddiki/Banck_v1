/**
 * Pharmacy module (Phase 3.1).
 *
 * Medication requests (physician) and dispensing (pharmacist).
 * Dispensing decrements stock and prevents negative quantities.
 */
import type Database from 'better-sqlite3';
import { ulid } from 'ulid';
import { appendEntry } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';
import type { EventBus } from '../../core/event-bus.js';

export interface PharmacyDeps {
  db: Database.Database;
  signingKeyPem: string;
  orgId: string;
  bus: EventBus;
  enabled: boolean;
}

/**
 * Create a medication request (physician proposes).
 */
export function createMedicationRequest(
  deps: PharmacyDeps,
  actor: Actor,
  input: { patient_id: string; medication_code: string; quantity: number; unit?: string; notes?: string },
): { requestId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'medication_request', { patientId: input.patient_id });
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const requestId = ulid();
  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: input.patient_id,
    type: 'MedicationRequested',
    payload: {
      request_id: requestId,
      patient_id: input.patient_id,
      medication_code: input.medication_code,
      quantity: input.quantity,
      unit: input.unit ?? 'unit',
      notes: input.notes ?? null,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('pharmacy', 'MedicationRequested', {
    requestId,
    patientId: input.patient_id,
    medicationCode: input.medication_code,
    quantity: input.quantity,
  }, `med-req-${requestId}`);

  return { requestId, status: 'pending' };
}

/**
 * Dispense a medication (pharmacist). Decrements stock; throws if insufficient.
 */
export function dispenseMedication(
  deps: PharmacyDeps,
  actor: Actor,
  input: { request_id: string; quantity?: number },
): { dispensed: number; remaining: number } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'dispense', 'medication_request');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  // Look up the request from the log (most recent MedicationRequested with this id).
  const entry = db.prepare(
    `SELECT le.patient_id, ep.payload_json
     FROM log_entries le JOIN entry_payloads ep ON ep.entry_id = le.entry_id
     WHERE le.type = 'MedicationRequested' AND ep.payload_json LIKE ?
     ORDER BY le.seq DESC LIMIT 1`,
  ).get(`%"request_id":"${input.request_id}"%`) as
    | { patient_id: string; payload_json: string }
    | undefined;
  if (!entry) throw new Error('NOT_FOUND: medication request');

  const payload = JSON.parse(entry.payload_json) as {
    medication_code: string;
    quantity: number;
    unit: string;
  };
  const dispenseQty = input.quantity ?? payload.quantity;

  // Atomic stock decrement with negative check.
  const tx = db.transaction(() => {
    const stock = db.prepare('SELECT quantity FROM stock WHERE medication_code = ?').get(payload.medication_code) as
      | { quantity: number }
      | undefined;
    if (!stock) throw new Error(`NO_STOCK: ${payload.medication_code} not in stock`);
    if (stock.quantity < dispenseQty) throw new Error(`INSUFFICIENT_STOCK: have ${stock.quantity}, need ${dispenseQty}`);

    db.prepare('UPDATE stock SET quantity = quantity - ? WHERE medication_code = ?').run(dispenseQty, payload.medication_code);
  });
  tx.immediate();

  const remaining = (db.prepare('SELECT quantity FROM stock WHERE medication_code = ?').get(payload.medication_code) as { quantity: number }).quantity;

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: entry.patient_id,
    type: 'MedicationDispensed',
    payload: {
      request_id: input.request_id,
      patient_id: entry.patient_id,
      medication_code: payload.medication_code,
      quantity: dispenseQty,
      unit: payload.unit,
      remaining_stock: remaining,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('pharmacy', 'MedicationDispensed', {
    requestId: input.request_id,
    patientId: entry.patient_id,
    medicationCode: payload.medication_code,
    quantity: dispenseQty,
  }, `med-disp-${input.request_id}`);

  return { dispensed: dispenseQty, remaining };
}
