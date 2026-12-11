/**
 * FHIR R4-shaped clinical resources (ADR-007). Data is FHIR-shaped, not
 * FHIR-certified. These are the canonical payload bodies stored in
 * `entry_payloads` and referenced by log entries.
 */
import { z } from 'zod';

/** Patient demographics (FHIR Patient-shaped). */
export const PatientSchema = z.object({
  patient_id: z.string().min(1),
  mrn: z.string().min(1),
  sex: z.enum(['male', 'female', 'other', 'unknown']).default('unknown'),
  birth_date: z.string().min(1).nullable(),
  national_id: z.string().min(1).nullable(),
  is_temporary: z.boolean().default(false),
  notes: z.string().optional(),
});
export type Patient = z.infer<typeof PatientSchema>;

/** Identity link between an origin patient and a local patient (ADR-004). */
export const IdentityLinkSchema = z.object({
  link_id: z.string().min(1),
  origin_org_id: z.string().min(1),
  origin_patient_id: z.string().min(1),
  local_patient_id: z.string().min(1),
  status: z.enum(['confirmed', 'suspected', 'disputed']),
});
export type IdentityLink = z.infer<typeof IdentityLinkSchema>;

/** Encounter (admission) — FHIR Encounter-shaped. */
export const EncounterSchema = z.object({
  encounter_id: z.string().min(1),
  patient_id: z.string().min(1),
  ward_id: z.string().min(1),
  attending_id: z.string().min(1),
  status: z.enum(['active', 'discharged', 'cancelled']).default('active'),
  admitted_at: z.string().min(1),
});
export type Encounter = z.infer<typeof EncounterSchema>;

/** Bed operational state. */
export const BedSchema = z.object({
  bed_id: z.string().min(1),
  ward_id: z.string().min(1),
  status: z.enum(['free', 'occupied', 'cleaning', 'blocked']).default('free'),
  encounter_id: z.string().min(1).nullable(),
});
export type Bed = z.infer<typeof BedSchema>;

/** Lab order — FHIR ServiceRequest-shaped. */
export const ServiceRequestSchema = z.object({
  order_id: z.string().min(1),
  patient_id: z.string().min(1),
  encounter_id: z.string().min(1).nullable(),
  test_codes: z.array(z.string().min(1)).min(1),
  priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
  status: z
    .enum(['awaiting_lab', 'in_progress', 'result_ready', 'verified', 'cancelled'])
    .default('awaiting_lab'),
});
export type ServiceRequest = z.infer<typeof ServiceRequestSchema>;

/** Lab result — FHIR DiagnosticReport-shaped. */
export const DiagnosticReportSchema = z.object({
  result_id: z.string().min(1),
  order_id: z.string().min(1),
  patient_id: z.string().min(1),
  author_id: z.string().min(1),
  verifier_id: z.string().min(1).nullable(),
  values_json: z.string().min(1),
  status: z.enum(['draft', 'verified']).default('draft'),
});
export type DiagnosticReport = z.infer<typeof DiagnosticReportSchema>;

/** Medication request. */
export const MedicationRequestSchema = z.object({
  med_request_id: z.string().min(1),
  patient_id: z.string().min(1),
  medication_code: z.string().min(1),
  dosage: z.string().min(1),
  status: z.enum(['requested', 'dispensed', 'cancelled']).default('requested'),
});
export type MedicationRequest = z.infer<typeof MedicationRequestSchema>;

/** Imaging / surgery schedule. */
export const ImagingOrSurgeryScheduleSchema = z.object({
  procedure_id: z.string().min(1),
  patient_id: z.string().min(1),
  modality_or_room: z.string().min(1),
  scheduled_at: z.string().min(1),
  status: z.enum(['scheduled', 'ready', 'completed', 'cancelled']).default('scheduled'),
});
export type ImagingOrSurgerySchedule = z.infer<typeof ImagingOrSurgeryScheduleSchema>;

/** Referral packet (SHAREABLE). */
export const ReferralSchema = z.object({
  referral_id: z.string().min(1),
  patient_id: z.string().min(1),
  target_org_id: z.string().min(1),
  attached_result_ids: z.array(z.string().min(1)).default([]),
  summary: z.string().optional(),
});
export type Referral = z.infer<typeof ReferralSchema>;
