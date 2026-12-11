/**
 * Admission module (Phase 2.2).
 *
 * Patients, identity links, encounters, beds, and referrals. All clinical
 * facts are appended to the log; projections are updated. Cross-department
 * triggers go through the event bus (ADR-001).
 */
import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { appendEntry, computePatientKey } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';
import type { EventBus } from '../../core/event-bus.js';

export interface AdmissionDeps {
  db: Database.Database;
  signingKeyPem: string;
  signingPubPem?: string;
  orgId: string;
  patientLocalSaltHex?: string;
  bus: EventBus;
}

/**
 * Register a patient. Creates the patients projection row and appends a
 * PatientRegistered event + a LOCAL audit entry.
 */
export function registerPatient(
  deps: AdmissionDeps,
  actor: Actor,
  input: {
    mrn: string;
    sex: 'male' | 'female' | 'other' | 'unknown';
    birth_date?: string | null;
    national_id?: string | null;
    is_temporary?: boolean;
    notes?: string;
  },
): { patientId: string; patientKey: string } {
  const { db, signingKeyPem, orgId, patientLocalSaltHex, bus } = deps;

  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'patient_demographics');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const patientId = randomUUID();
  const patientKey = computePatientKey(input.national_id ?? null, input.birth_date ?? null, patientLocalSaltHex ?? '');

  db.prepare(
    `INSERT INTO patients (patient_id, mrn, patient_key, demographics_json, is_temporary)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    patientId,
    input.mrn,
    patientKey || null,
    JSON.stringify({
      sex: input.sex,
      birth_date: input.birth_date ?? null,
      national_id: input.national_id ?? null,
      notes: input.notes ?? null,
    }),
    input.is_temporary ? 1 : 0,
  );

  // Audit the write to the LOCAL chain.
  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId,
    type: 'PatientRegistered',
    payload: { patient_id: patientId, mrn: input.mrn, is_temporary: input.is_temporary ?? false },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  // Emit the domain event (idempotency key derived from the patient id).
  bus.publish('admission', 'PatientRegistered', { patientId, mrn: input.mrn, isTemporary: input.is_temporary ?? false }, `patient-registered-${patientId}`);

  return { patientId, patientKey };
}

/**
 * Search patients by mrn or patient_key. Logs a read audit entry.
 */
export function searchPatients(
  deps: AdmissionDeps,
  actor: Actor,
  query: { mrn?: string; patient_key?: string },
): Array<Record<string, unknown>> {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'read', 'patient_demographics');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  let rows: Array<Record<string, unknown>>;
  if (query.mrn) {
    rows = db.prepare('SELECT * FROM patients WHERE mrn = ?').all(query.mrn) as Array<Record<string, unknown>>;
  } else if (query.patient_key) {
    rows = db.prepare('SELECT * FROM patients WHERE patient_key = ?').all(query.patient_key) as Array<Record<string, unknown>>;
  } else {
    rows = db.prepare('SELECT * FROM patients').all() as Array<Record<string, unknown>>;
  }

  // Read audit (FR-92).
  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: null,
    type: 'Audit',
    payload: { decision: 'ALLOW', action: 'read', resource: 'patient_search', actor_id: actor.userId, count: rows.length },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  return rows;
}

/**
 * Resolve an identity link (FR-81). Confirms or disputes a suspected/disputed
 * link. Records are never auto-merged.
 */
export function resolveIdentityLink(
  deps: AdmissionDeps,
  actor: Actor,
  linkId: string,
  resolution: 'confirmed' | 'disputed',
  note?: string,
): void {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'resolve', 'identity_links');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const link = db.prepare('SELECT * FROM identity_links WHERE link_id = ?').get(linkId) as
    | { link_id: string; status: string }
    | undefined;
  if (!link) throw new Error('NOT_FOUND: identity link');
  if (link.status === 'confirmed') throw new Error('ALREADY_CONFIRMED');

  db.prepare('UPDATE identity_links SET status = ? WHERE link_id = ?').run(resolution, linkId);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: null,
    type: 'IdentityLinkResolved',
    payload: { link_id: linkId, resolution, note: note ?? null, actor_id: actor.userId },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });
}

/**
 * Admit a patient (create an encounter) and assign a bed. Emits
 * EncounterAdmitted and BedAssigned events.
 */
export function admitPatient(
  deps: AdmissionDeps,
  actor: Actor,
  input: { patient_id: string; ward_id: string; attending_id: string; bed_id?: string },
): { encounterId: string; bedId: string | null } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'admission_encounter_bed');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const encounterId = ulid();
  const admittedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO encounters (encounter_id, patient_id, ward_id, attending_id, status, admitted_at)
     VALUES (?, ?, ?, ?, 'active', ?)`,
  ).run(encounterId, input.patient_id, input.ward_id, input.attending_id, admittedAt);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: input.patient_id,
    type: 'EncounterAdmitted',
    payload: { encounter_id: encounterId, patient_id: input.patient_id, ward_id: input.ward_id, attending_id: input.attending_id },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('admission', 'EncounterAdmitted', { encounterId, patientId: input.patient_id, wardId: input.ward_id, attendingId: input.attending_id }, `encounter-admitted-${encounterId}`);

  // Assign a bed if one is provided (or pick a free bed in the ward).
  let bedId: string | null = null;
  if (input.bed_id) {
    bedId = input.bed_id;
    db.prepare(`UPDATE beds SET status = 'occupied', encounter_id = ? WHERE bed_id = ?`).run(encounterId, bedId);
  } else {
    const freeBed = db.prepare(`SELECT bed_id FROM beds WHERE ward_id = ? AND status = 'free' LIMIT 1`).get(input.ward_id) as { bed_id: string } | undefined;
    if (freeBed) {
      bedId = freeBed.bed_id;
      db.prepare(`UPDATE beds SET status = 'occupied', encounter_id = ? WHERE bed_id = ?`).run(encounterId, bedId);
    }
  }

  if (bedId) {
    appendEntry(db, signingKeyPem, {
      chainId: 'LOCAL',
      orgId,
      patientId: input.patient_id,
      type: 'BedAssigned',
      payload: { bed_id: bedId, encounter_id: encounterId, status: 'occupied' },
      authorId: actor.userId,
      shareClass: 'LOCAL_ONLY',
    });
    bus.publish('admission', 'BedAssigned', { bedId, encounterId, status: 'occupied' }, `bed-assigned-${bedId}-${encounterId}`);
  }

  return { encounterId, bedId };
}

/**
 * Update a bed's status (FR-22).
 */
export function updateBed(
  deps: AdmissionDeps,
  actor: Actor,
  bedId: string,
  status: 'free' | 'occupied' | 'cleaning' | 'blocked',
  encounterId?: string | null,
): void {
  const { db, signingKeyPem, orgId } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'admission_encounter_bed');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  db.prepare('UPDATE beds SET status = ?, encounter_id = ? WHERE bed_id = ?').run(status, encounterId ?? null, bedId);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: null,
    type: 'BedAssigned',
    payload: { bed_id: bedId, status, encounter_id: encounterId ?? null },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });
}

/**
 * Create an outgoing referral packet (FR-24). The referenced lab result must
 * be verified. Appends a SHAREABLE entry to the SHARE chain with status=LOCAL,
 * enqueues it in sync_outbox, and generates a printable transfer summary.
 */
export function createReferral(
  deps: AdmissionDeps,
  actor: Actor,
  input: { patient_id: string; target_org_id: string; attached_result_ids: string[]; summary?: string },
): { referralId: string; entryId: string; printableSummary: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'referral_packet');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  // Verify all attached lab results are verified (FR-24).
  for (const resultId of input.attached_result_ids) {
    const result = db.prepare('SELECT status FROM results WHERE result_id = ?').get(resultId) as { status: string } | undefined;
    if (!result) throw new Error(`NOT_FOUND: lab result ${resultId}`);
    if (result.status !== 'verified') throw new Error(`LAB_RESULT_NOT_VERIFIED: ${resultId}`);
  }

  const referralId = ulid();
  const payload = {
    referral_id: referralId,
    patient_id: input.patient_id,
    target_org_id: input.target_org_id,
    attached_result_ids: input.attached_result_ids,
    summary: input.summary ?? null,
    author_id: actor.userId,
    author_org_id: orgId,
  };

  // Append to the SHARE chain (SHAREABLE, status=LOCAL).
  const entry = appendEntry(db, signingKeyPem, {
    chainId: 'SHARE',
    orgId,
    patientId: input.patient_id,
    type: 'Referral',
    payload,
    authorId: actor.userId,
    shareClass: 'SHAREABLE',
  });

  // Enqueue in sync_outbox (idempotency key = entry_id).
  db.prepare(
    `INSERT INTO sync_outbox (outbox_id, idempotency_key, entry_id, target_peer_org_id, status, attempt_count, next_retry_at)
     VALUES (?, ?, ?, ?, 'PENDING', 0, NULL)`,
  ).run(ulid(), entry.entryId, entry.entryId, input.target_org_id);

  // Emit the domain event.
  bus.publish('admission', 'ReferralPacketCreated', { referralId, patientId: input.patient_id, targetOrgId: input.target_org_id, attachedResultIds: input.attached_result_ids }, `referral-created-${referralId}`);

  // Printable transfer summary (FR-24 / edge case: offline referral).
  const printableSummary = buildPrintableTransferSummary(referralId, entry.entryId, input, actor);

  return { referralId, entryId: entry.entryId, printableSummary };
}

/**
 * Build a printable/exportable physical transfer summary with the entry ID so
 * ambulance transport is not delayed when the network is offline.
 */
export function buildPrintableTransferSummary(
  referralId: string,
  entryId: string,
  input: { patient_id: string; target_org_id: string; attached_result_ids: string[]; summary?: string },
  actor: Actor,
): string {
  return [
    '=== HOSPITAL TRANSFER SUMMARY ===',
    `Referral ID:   ${referralId}`,
    `Log Entry ID:  ${entryId}`,
    `Patient ID:    ${input.patient_id}`,
    `Target Org:    ${input.target_org_id}`,
    `Attached Labs: ${input.attached_result_ids.join(', ') || '(none)'}`,
    `Requested By:  ${actor.username}`,
    `Summary:       ${input.summary ?? '(none)'}`,
    '================================',
  ].join('\n');
}
