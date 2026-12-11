/**
 * Radiology module (Phase 3.2).
 *
 * Imaging orders and reports. Uses the `schedules` table with
 * `modality_or_room` to track imaging studies.
 */
import type Database from 'better-sqlite3';
import { ulid } from 'ulid';
import { appendEntry } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';
import type { EventBus } from '../../core/event-bus.js';

export interface RadiologyDeps {
  db: Database.Database;
  signingKeyPem: string;
  orgId: string;
  bus: EventBus;
  enabled: boolean;
}

/**
 * Create an imaging order (ServiceRequest).
 */
export function createImagingOrder(
  deps: RadiologyDeps,
  actor: Actor,
  input: { patient_id: string; modality: string; body_part?: string; clinical_indication?: string; priority?: 'routine' | 'urgent' | 'stat' },
): { orderId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'radiology_surgery_report', { patientId: input.patient_id });
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const orderId = ulid();
  db.prepare(
    `INSERT INTO schedules (procedure_id, patient_id, modality_or_room, scheduled_at, status)
     VALUES (?, ?, ?, ?, 'scheduled')`,
  ).run(orderId, input.patient_id, input.modality, new Date().toISOString());

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: input.patient_id,
    type: 'ImagingOrderRequested',
    payload: {
      order_id: orderId,
      patient_id: input.patient_id,
      modality: input.modality,
      body_part: input.body_part ?? null,
      clinical_indication: input.clinical_indication ?? null,
      priority: input.priority ?? 'routine',
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('radiology', 'ImagingOrderRequested', {
    orderId,
    patientId: input.patient_id,
    modality: input.modality,
  }, `img-order-${orderId}`);

  return { orderId, status: 'scheduled' };
}

/**
 * Submit an imaging report (DiagnosticReport with ImagingStudy summary).
 */
export function submitImagingReport(
  deps: RadiologyDeps,
  actor: Actor,
  input: { order_id: string; findings: string; impression?: string; imaging_study_summary?: string },
): { reportId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'radiology_surgery_report');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const schedule = db.prepare('SELECT patient_id FROM schedules WHERE procedure_id = ?').get(input.order_id) as
    | { patient_id: string }
    | undefined;
  if (!schedule) throw new Error('NOT_FOUND: imaging order');

  const reportId = ulid();
  db.prepare(`UPDATE schedules SET status = 'completed' WHERE procedure_id = ?`).run(input.order_id);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: schedule.patient_id,
    type: 'ImagingReport',
    payload: {
      report_id: reportId,
      order_id: input.order_id,
      patient_id: schedule.patient_id,
      findings: input.findings,
      impression: input.impression ?? null,
      imaging_study_summary: input.imaging_study_summary ?? null,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('radiology', 'ImagingReportSubmitted', {
    reportId,
    orderId: input.order_id,
    patientId: schedule.patient_id,
  }, `img-report-${reportId}`);

  return { reportId, status: 'completed' };
}
