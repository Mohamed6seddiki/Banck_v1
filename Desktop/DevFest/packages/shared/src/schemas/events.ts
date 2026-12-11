/**
 * Internal domain event union types (ARCHITECTURE.md Section 7.1).
 * These are the payloads carried in `event_queue`.
 */
import { z } from 'zod';

export const PatientRegisteredEventSchema = z.object({
  patientId: z.string().min(1),
  mrn: z.string().min(1),
  isTemporary: z.boolean().default(false),
});
export type PatientRegisteredEvent = z.infer<typeof PatientRegisteredEventSchema>;

export const EncounterAdmittedEventSchema = z.object({
  encounterId: z.string().min(1),
  patientId: z.string().min(1),
  wardId: z.string().min(1),
  attendingId: z.string().min(1),
});
export type EncounterAdmittedEvent = z.infer<typeof EncounterAdmittedEventSchema>;

export const BedAssignedEventSchema = z.object({
  bedId: z.string().min(1),
  encounterId: z.string().min(1),
  status: z.enum(['free', 'occupied', 'cleaning', 'blocked']),
});
export type BedAssignedEvent = z.infer<typeof BedAssignedEventSchema>;

export const LabOrderRequestedEventSchema = z.object({
  orderId: z.string().min(1),
  patientId: z.string().min(1),
  encounterId: z.string().min(1).nullable(),
  testCodes: z.array(z.string().min(1)).min(1),
  priority: z.enum(['routine', 'urgent', 'stat']).default('routine'),
});
export type LabOrderRequestedEvent = z.infer<typeof LabOrderRequestedEventSchema>;

export const SpecimenUpdatedEventSchema = z.object({
  orderId: z.string().min(1),
  specimenStatus: z.string().min(1),
  reason: z.string().optional(),
});
export type SpecimenUpdatedEvent = z.infer<typeof SpecimenUpdatedEventSchema>;

export const LabResultVerifiedEventSchema = z.object({
  resultId: z.string().min(1),
  orderId: z.string().min(1),
  patientId: z.string().min(1),
  verifierId: z.string().min(1),
});
export type LabResultVerifiedEvent = z.infer<typeof LabResultVerifiedEventSchema>;

export const MedicationRequestedEventSchema = z.object({
  medRequestId: z.string().min(1),
  patientId: z.string().min(1),
  medicationCode: z.string().min(1),
  dosage: z.string().min(1),
});
export type MedicationRequestedEvent = z.infer<typeof MedicationRequestedEventSchema>;

export const MedicationDispensedEventSchema = z.object({
  medRequestId: z.string().min(1),
  dispensedBy: z.string().min(1),
  stockDelta: z.number().int(),
});
export type MedicationDispensedEvent = z.infer<typeof MedicationDispensedEventSchema>;

export const ImagingOrSurgeryScheduledEventSchema = z.object({
  procedureId: z.string().min(1),
  patientId: z.string().min(1),
  modalityOrRoom: z.string().min(1),
  scheduledAt: z.string().min(1),
});
export type ImagingOrSurgeryScheduledEvent = z.infer<typeof ImagingOrSurgeryScheduledEventSchema>;

export const ReferralPacketCreatedEventSchema = z.object({
  referralId: z.string().min(1),
  patientId: z.string().min(1),
  targetOrgId: z.string().min(1),
  attachedResultIds: z.array(z.string().min(1)).default([]),
});
export type ReferralPacketCreatedEvent = z.infer<typeof ReferralPacketCreatedEventSchema>;

export const BreakGlassInvokedEventSchema = z.object({
  actorId: z.string().min(1),
  patientId: z.string().min(1),
  reason: z.string().min(1),
  expiresAt: z.string().min(1),
});
export type BreakGlassInvokedEvent = z.infer<typeof BreakGlassInvokedEventSchema>;

/** Discriminated union of all internal domain events. */
export const DomainEventSchema = z.discriminatedUnion('event_type', [
  PatientRegisteredEventSchema.extend({ event_type: z.literal('PatientRegistered') }),
  EncounterAdmittedEventSchema.extend({ event_type: z.literal('EncounterAdmitted') }),
  BedAssignedEventSchema.extend({ event_type: z.literal('BedAssigned') }),
  LabOrderRequestedEventSchema.extend({ event_type: z.literal('LabOrderRequested') }),
  SpecimenUpdatedEventSchema.extend({ event_type: z.literal('SpecimenUpdated') }),
  LabResultVerifiedEventSchema.extend({ event_type: z.literal('LabResultVerified') }),
  MedicationRequestedEventSchema.extend({ event_type: z.literal('MedicationRequested') }),
  MedicationDispensedEventSchema.extend({ event_type: z.literal('MedicationDispensed') }),
  ImagingOrSurgeryScheduledEventSchema.extend({
    event_type: z.literal('ImagingOrSurgeryScheduled'),
  }),
  ReferralPacketCreatedEventSchema.extend({ event_type: z.literal('ReferralPacketCreated') }),
  BreakGlassInvokedEventSchema.extend({ event_type: z.literal('BreakGlassInvoked') }),
]);
export type DomainEvent = z.infer<typeof DomainEventSchema>;

/** Event type name literal union. */
export type DomainEventType = DomainEvent['event_type'];
