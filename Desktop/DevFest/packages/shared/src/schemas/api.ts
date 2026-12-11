/**
 * Request/Response Zod DTOs for the REST API (ARCHITECTURE.md Section 7.2).
 */
import { z } from 'zod';

// --- Auth ---
export const LoginRequestSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.object({
  token: z.string().min(1),
  role: z.string().min(1),
  department: z.string().min(1).nullable(),
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

// --- Patients ---
export const CreatePatientRequestSchema = z.object({
  mrn: z.string().min(1),
  sex: z.enum(['male', 'female', 'other', 'unknown']).default('unknown'),
  birth_date: z.string().min(1).nullable().optional(),
  national_id: z.string().min(1).nullable().optional(),
  is_temporary: z.boolean().default(false),
  notes: z.string().optional(),
});
export type CreatePatientRequest = z.infer<typeof CreatePatientRequestSchema>;

export const PatientResponseSchema = z.object({
  patient_id: z.string().min(1),
  mrn: z.string().min(1),
  sex: z.string(),
  birth_date: z.string().nullable(),
  national_id: z.string().nullable(),
  is_temporary: z.boolean(),
});
export type PatientResponse = z.infer<typeof PatientResponseSchema>;

// --- Identity links ---
export const ResolveIdentityLinkRequestSchema = z.object({
  resolution: z.enum(['confirmed', 'disputed']),
  note: z.string().optional(),
});
export type ResolveIdentityLinkRequest = z.infer<typeof ResolveIdentityLinkRequestSchema>;

// --- Encounters & beds ---
export const CreateEncounterRequestSchema = z.object({
  patient_id: z.string().min(1),
  ward_id: z.string().min(1),
  attending_id: z.string().min(1),
});
export type CreateEncounterRequest = z.infer<typeof CreateEncounterRequestSchema>;

export const UpdateBedRequestSchema = z.object({
  status: z.enum(['free', 'occupied', 'cleaning', 'blocked']),
  encounter_id: z.string().min(1).nullable().optional(),
});
export type UpdateBedRequest = z.infer<typeof UpdateBedRequestSchema>;

// --- Lab ---
export const CreateLabOrderRequestSchema = z.object({
  patient_id: z.string().min(1),
  encounter_id: z.string().min(1).nullable().optional(),
  test_codes: z.array(z.string().min(1)).min(1),
  priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
});
export type CreateLabOrderRequest = z.infer<typeof CreateLabOrderRequestSchema>;

export const SubmitLabResultRequestSchema = z.object({
  order_id: z.string().min(1),
  values_json: z.string().min(1),
});
export type SubmitLabResultRequest = z.infer<typeof SubmitLabResultRequestSchema>;

export const VerifyLabResultRequestSchema = z.object({
  verifier_id: z.string().min(1),
});
export type VerifyLabResultRequest = z.infer<typeof VerifyLabResultRequestSchema>;

// --- Pharmacy ---
export const CreateMedicationRequestSchema = z.object({
  patient_id: z.string().min(1),
  medication_code: z.string().min(1),
  dosage: z.string().min(1),
});
export type CreateMedicationRequest = z.infer<typeof CreateMedicationRequestSchema>;

export const DispenseMedicationRequestSchema = z.object({
  med_request_id: z.string().min(1),
  dispensed_by: z.string().min(1),
});
export type DispenseMedicationRequest = z.infer<typeof DispenseMedicationRequestSchema>;

// --- Radiology ---
export const CreateRadiologyOrderRequestSchema = z.object({
  patient_id: z.string().min(1),
  modality: z.string().min(1),
  scheduled_at: z.string().min(1),
});
export type CreateRadiologyOrderRequest = z.infer<typeof CreateRadiologyOrderRequestSchema>;

export const SubmitRadiologyReportRequestSchema = z.object({
  procedure_id: z.string().min(1),
  report_summary: z.string().min(1),
});
export type SubmitRadiologyReportRequest = z.infer<typeof SubmitRadiologyReportRequestSchema>;

// --- Surgery ---
export const CreateSurgeryScheduleRequestSchema = z.object({
  patient_id: z.string().min(1),
  room: z.string().min(1),
  scheduled_at: z.string().min(1),
});
export type CreateSurgeryScheduleRequest = z.infer<typeof CreateSurgeryScheduleRequestSchema>;

export const SurgeryHandoverRequestSchema = z.object({
  procedure_id: z.string().min(1),
  readiness_checklist_json: z.string().min(1),
  post_op_notes: z.string().min(1),
});
export type SurgeryHandoverRequest = z.infer<typeof SurgeryHandoverRequestSchema>;

// --- Referrals ---
export const CreateReferralRequestSchema = z.object({
  patient_id: z.string().min(1),
  target_org_id: z.string().min(1),
  attached_result_ids: z.array(z.string().min(1)).default([]),
  summary: z.string().optional(),
});
export type CreateReferralRequest = z.infer<typeof CreateReferralRequestSchema>;

// --- Break-glass ---
export const BreakGlassRequestSchema = z.object({
  patient_id: z.string().min(1),
  reason: z.string().min(1),
});
export type BreakGlassRequest = z.infer<typeof BreakGlassRequestSchema>;

// --- Admin ---
export const ToggleModuleRequestSchema = z.object({
  enabled: z.boolean(),
});
export type ToggleModuleRequest = z.infer<typeof ToggleModuleRequestSchema>;

export const HealthResponseSchema = z.object({
  modules: z.record(z.string(), z.object({ enabled: z.boolean() })),
  queue_depths: z.record(z.string(), z.number().int().nonnegative()),
  chain_status: z.object({
    local_verified: z.boolean(),
    share_verified: z.boolean(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
