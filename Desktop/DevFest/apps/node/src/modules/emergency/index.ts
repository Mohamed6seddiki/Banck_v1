/**
 * Emergency intake module (Phase 3.4).
 *
 * 3-field unknown patient intake (FR-30): sex, approxAgeOrNotes, triageLevel.
 * Creates a temporary patient (is_temporary = true) with no national ID.
 * Post-stabilization identity linking (FR-31): audited link to a known patient.
 */
import type Database from 'better-sqlite3';
import { ulid } from 'ulid';
import { appendEntry, computePatientKey } from '../../core/log-store.js';
import { authorize, type Actor } from '../../core/authorize.js';
import type { EventBus } from '../../core/event-bus.js';

export interface EmergencyDeps {
  db: Database.Database;
  signingKeyPem: string;
  orgId: string;
  bus: EventBus;
  patientLocalSaltHex: string;
  enabled: boolean;
}

/**
 * 3-field unknown patient intake (FR-30).
 * Creates a temporary patient with no national ID, no MRN collision.
 */
export function emergencyIntake(
  deps: EmergencyDeps,
  actor: Actor,
  input: { sex: 'male' | 'female' | 'unknown'; approx_age_or_notes: string; triage_level: 'red' | 'yellow' | 'green' | 'blue' },
): { patientId: string; mrn: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'patient_demographics');
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const patientId = ulid();
  // Generate a unique temporary MRN: EMG-<ulid suffix>
  const mrn = `EMG-${patientId.slice(-8).toUpperCase()}`;

  db.prepare(
    `INSERT INTO patients (patient_id, mrn, patient_key, demographics_json, is_temporary)
     VALUES (?, ?, '', ?, 1)`,
  ).run(patientId, mrn, JSON.stringify({
    sex: input.sex,
    approx_age_or_notes: input.approx_age_or_notes,
    triage_level: input.triage_level,
    is_unknown: true,
  }));

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId,
    type: 'EmergencyIntake',
    payload: {
      patient_id: patientId,
      mrn,
      sex: input.sex,
      approx_age_or_notes: input.approx_age_or_notes,
      triage_level: input.triage_level,
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('emergency', 'EmergencyIntake', {
    patientId,
    mrn,
    triageLevel: input.triage_level,
  }, `emg-intake-${patientId}`);

  return { patientId, mrn, status: 'intake' };
}

/**
 * Post-stabilization identity linking (FR-31).
 * Links a temporary emergency patient to a known patient by national ID.
 * The link is recorded as 'suspected' and requires resolution by admission.
 */
export function linkEmergencyIdentity(
  deps: EmergencyDeps,
  actor: Actor,
  input: { emergency_patient_id: string; national_id: string; dob?: string },
): { linkId: string; status: string } {
  const { db, signingKeyPem, orgId, bus } = deps;
  const decision = authorize(db, signingKeyPem, orgId, actor, 'propose', 'identity_links', { patientId: input.emergency_patient_id });
  if (!decision.allowed) throw new Error(`FORBIDDEN: ${decision.reason}`);

  const emgPatient = db.prepare('SELECT * FROM patients WHERE patient_id = ?').get(input.emergency_patient_id) as
    | { patient_id: string; mrn: string; is_temporary: number }
    | undefined;
  if (!emgPatient) throw new Error('NOT_FOUND: emergency patient');
  if (!emgPatient.is_temporary) throw new Error('NOT_TEMPORARY: patient is not a temporary emergency intake');

  // Compute the patient_key for the known identity.
  const patientKey = computePatientKey(input.national_id, input.dob ?? null, deps.patientLocalSaltHex);

  // Find or create the known patient by patient_key.
  let knownPatient = db.prepare('SELECT patient_id FROM patients WHERE patient_key = ? AND patient_key != \'\'').get(patientKey) as
    | { patient_id: string }
    | undefined;

  if (!knownPatient) {
    // Create the known patient record.
    const knownId = ulid();
    const knownMrn = `MRN-${knownId.slice(-8).toUpperCase()}`;
    db.prepare(
      `INSERT INTO patients (patient_id, mrn, patient_key, demographics_json, is_temporary)
       VALUES (?, ?, ?, ?, 0)`,
    ).run(knownId, knownMrn, patientKey, JSON.stringify({ national_id: input.national_id, dob: input.dob ?? null }));
    knownPatient = { patient_id: knownId };
  }

  const linkId = ulid();
  db.prepare(
    `INSERT INTO identity_links (link_id, origin_org_id, origin_patient_id, local_patient_id, status)
     VALUES (?, ?, ?, ?, 'suspected')`,
  ).run(linkId, orgId, input.emergency_patient_id, knownPatient.patient_id);

  appendEntry(db, signingKeyPem, {
    chainId: 'LOCAL',
    orgId,
    patientId: input.emergency_patient_id,
    type: 'EmergencyIdentityLinked',
    payload: {
      link_id: linkId,
      emergency_patient_id: input.emergency_patient_id,
      known_patient_id: knownPatient.patient_id,
      national_id: input.national_id,
      status: 'suspected',
    },
    authorId: actor.userId,
    shareClass: 'LOCAL_ONLY',
  });

  bus.publish('emergency', 'EmergencyIdentityLinked', {
    linkId,
    emergencyPatientId: input.emergency_patient_id,
    knownPatientId: knownPatient.patient_id,
  }, `emg-link-${linkId}`);

  return { linkId, status: 'suspected' };
}
