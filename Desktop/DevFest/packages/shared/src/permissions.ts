/**
 * Role & Resource types + authorization matrix constants
 * (ARCHITECTURE.md Section 6 — `authorize()` Specification).
 *
 * The matrix maps (resource, action) to the set of roles permitted.
 * `authorize()` in `apps/node` consults this matrix centrally.
 */

/** Staff roles (PRD.md Section 3). */
export const RoleSchema = [
  'admission_clerk',
  'triage_nurse',
  'physician',
  'lab_tech',
  'pharmacist',
  'radiology_or_staff',
  'hospital_admin',
  'secondary_participant',
] as const;
export type Role = (typeof RoleSchema)[number];

/** Actions a role may perform on a resource. */
export const ActionSchema = ['read', 'propose', 'supersede', 'resolve', 'verify', 'dispense', 'toggle', 'backup', 'break_glass'] as const;
export type Action = (typeof ActionSchema)[number];

/** Resource types addressed by `authorize()`. */
export const ResourceSchema = [
  'patient_demographics',
  'identity_links',
  'admission_encounter_bed',
  'lab_order',
  'lab_result',
  'medication_request',
  'radiology_surgery_report',
  'referral_packet',
  'access_grant_peer',
  'local_audit_break_glass',
] as const;
export type Resource = (typeof ResourceSchema)[number];

/**
 * Authorization matrix: resource -> action -> allowed roles.
 * Derived from ARCHITECTURE.md Section 6.
 */
export const PERMISSION_MATRIX: Record<Resource, Partial<Record<Action, readonly Role[]>>> = {
  patient_demographics: {
    read: ['admission_clerk', 'triage_nurse', 'physician', 'lab_tech', 'pharmacist', 'radiology_or_staff', 'hospital_admin', 'secondary_participant'],
    propose: ['admission_clerk', 'triage_nurse'],
    supersede: ['admission_clerk'],
  },
  identity_links: {
    read: ['admission_clerk', 'physician', 'hospital_admin'],
    propose: ['admission_clerk', 'triage_nurse'],
    resolve: ['admission_clerk', 'hospital_admin'],
  },
  admission_encounter_bed: {
    read: ['admission_clerk', 'triage_nurse', 'physician', 'lab_tech', 'pharmacist', 'radiology_or_staff', 'hospital_admin'],
    propose: ['admission_clerk', 'triage_nurse', 'physician'],
    supersede: ['admission_clerk', 'physician'],
  },
  lab_order: {
    read: ['physician', 'lab_tech', 'hospital_admin', 'secondary_participant'],
    propose: ['triage_nurse', 'physician', 'secondary_participant'],
  },
  lab_result: {
    read: ['triage_nurse', 'physician', 'lab_tech', 'pharmacist', 'radiology_or_staff', 'hospital_admin', 'secondary_participant'],
    propose: ['lab_tech', 'secondary_participant'],
    verify: ['lab_tech'],
  },
  medication_request: {
    read: ['physician', 'pharmacist', 'radiology_or_staff', 'hospital_admin', 'secondary_participant'],
    propose: ['physician'],
    dispense: ['pharmacist'],
  },
  radiology_surgery_report: {
    read: ['admission_clerk', 'triage_nurse', 'physician', 'hospital_admin', 'secondary_participant'],
    propose: ['physician', 'radiology_or_staff'],
    supersede: ['radiology_or_staff'],
  },
  referral_packet: {
    read: ['admission_clerk', 'physician', 'lab_tech', 'hospital_admin', 'secondary_participant'],
    propose: ['physician'],
    supersede: ['physician'],
  },
  access_grant_peer: {
    propose: ['physician', 'hospital_admin'],
  },
  local_audit_break_glass: {
    read: ['hospital_admin'],
    break_glass: ['physician', 'radiology_or_staff'],
  },
};

/**
 * Check whether a role is permitted to perform an action on a resource.
 * Pure function — no side effects, safe to import from `apps/web`.
 */
export function isPermitted(role: Role, action: Action, resource: Resource): boolean {
  const allowed = PERMISSION_MATRIX[resource]?.[action];
  if (!allowed) return false;
  return allowed.includes(role);
}
