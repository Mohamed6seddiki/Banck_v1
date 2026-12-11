/**
 * Surgery module (Phase 3.3).
 *
 * Procedure scheduling, OR readiness checklist, and post-op handover.
 * Uses the `schedules` table with `modality_or_room` = OR room.
 */
import type Database from 'better-sqlite3';
import { ulid } from 'ulid';
import { appendEntry } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';
import type { EventBus } from '../../core/event-bus.js';

export interface SurgeryDeps {
  db: Database.Database;
  signingKeyPem: string;
  orgId: string;
  bus: EventBus;
  enabled: boolean;
}

/**
 * Schedule a surgical procedure.
 */
export function scheduleProcedure(
  deps: SurgeryDeps,
  actor: Actor,
  input: { patient_id: string; procedure_name: string; or_room: string; scheduled_at: string; surgeon_id?: string },
): { procedureId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'radiology_surgery_report', { patientId: input.patient_id });
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const procedureId = ulid();
  db.prepare(
    `INSERT INTO schedules (procedure_id, patient_id, modality_or_room, scheduled_at, status)
     VALUES (?, ?, ?, ?, 'scheduled')`,
  ).run(procedureId, input.patient_id, input.or_room, input.scheduled_at);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: input.patient_id,
    type: 'SurgeryScheduled',
    payload: {
      procedure_id: procedureId,
      patient_id: input.patient_id,
      procedure_name: input.procedure_name,
      or_room: input.or_room,
      scheduled_at: input.scheduled_at,
      surgeon_id: input.surgeon_id ?? null,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('surgery', 'SurgeryScheduled', {
    procedureId,
    patientId: input.patient_id,
    orRoom: input.or_room,
  }, `surg-sched-${procedureId}`);

  return { procedureId, status: 'scheduled' };
}

/**
 * Mark OR readiness (checklist complete).
 */
export function markOrReady(
  deps: SurgeryDeps,
  actor: Actor,
  procedureId: string,
  checklist: Record<string, boolean>,
): void {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'radiology_surgery_report');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const schedule = db.prepare('SELECT patient_id FROM schedules WHERE procedure_id = ?').get(procedureId) as
    | { patient_id: string }
    | undefined;
  if (!schedule) throw new Error('NOT_FOUND: procedure');

  db.prepare(`UPDATE schedules SET status = 'ready' WHERE procedure_id = ?`).run(procedureId);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: schedule.patient_id,
    type: 'OrReadinessConfirmed',
    payload: { procedure_id: procedureId, patient_id: schedule.patient_id, checklist },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });
}

/**
 * Post-operative handover.
 */
export function postOpHandover(
  deps: SurgeryDeps,
  actor: Actor,
  input: { procedure_id: string; outcome: string; handover_notes: string; receiving_unit?: string },
): { handoverId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'radiology_surgery_report');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const schedule = db.prepare('SELECT patient_id FROM schedules WHERE procedure_id = ?').get(input.procedure_id) as
    | { patient_id: string }
    | undefined;
  if (!schedule) throw new Error('NOT_FOUND: procedure');

  const handoverId = ulid();
  db.prepare(`UPDATE schedules SET status = 'completed' WHERE procedure_id = ?`).run(input.procedure_id);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: schedule.patient_id,
    type: 'PostOpHandover',
    payload: {
      handover_id: handoverId,
      procedure_id: input.procedure_id,
      patient_id: schedule.patient_id,
      outcome: input.outcome,
      handover_notes: input.handover_notes,
      receiving_unit: input.receiving_unit ?? null,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('surgery', 'PostOpHandover', {
    handoverId,
    procedureId: input.procedure_id,
    patientId: schedule.patient_id,
  }, `surg-handover-${handoverId}`);

  return { handoverId, status: 'completed' };
}
