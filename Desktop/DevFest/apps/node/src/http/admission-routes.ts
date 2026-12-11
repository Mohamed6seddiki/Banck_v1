/**
 * Admission routes: patients, search, identity-links, encounters, beds,
 * referrals, and transfer summary.
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import { authorize } from '../core/authorize.js';
import {
  registerPatient,
  searchPatients,
  resolveIdentityLink,
  admitPatient,
  updateBed,
  createReferral,
  buildPrintableTransferSummary,
  type AdmissionDeps,
} from '../modules/admission/index.js';
import type { AuthRequest } from './auth.js';

export function buildAdmissionRouter(ctx: NodeContext): Router {
  const router = Router();
  const admission: AdmissionDeps = {
    db: ctx.db,
    signingKeyPem: ctx.keys.signingKeyPem,
    signingPubPem: ctx.keys.signingPubPem,
    orgId: ctx.orgId,
    bus: ctx.bus,
    patientLocalSaltHex: ctx.keys.patientLocalSaltHex,
  };

  // --- Patients ---
  // Register a patient (FR-1).
  router.post('/patients', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = registerPatient(admission, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Authenticated read of a patient (audited).
  router.get('/patients/:id', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const decision = authorize(ctx.db, ctx.keys.signingKeyPem, ctx.orgId, actor, 'read', 'patient_demographics', {
      patientId: req.params.id,
    });
    if (!decision.allowed) return res.status(403).json({ error: 'forbidden', reason: decision.reason });
    const patient = ctx.db.prepare('SELECT * FROM patients WHERE patient_id = ?').get(req.params.id);
    if (!patient) return res.status(404).json({ error: 'not found' });
    res.json(patient);
  });

  // Search patients (FR-2).
  router.get('/patients/search', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const { name, national_id } = req.query as { name?: string; national_id?: string };
    if (!name && !national_id) return res.status(400).json({ error: 'name or national_id required' });
    const decision = authorize(ctx.db, ctx.keys.signingKeyPem, ctx.orgId, actor, 'read', 'patient_demographics');
    if (!decision.allowed) return res.status(403).json({ error: 'forbidden', reason: decision.reason });
    res.json(searchPatients(admission, actor, { mrn: name ?? undefined, patient_key: national_id ?? undefined }));
  });

  // --- Identity links ---
  // Resolve an identity link (FR-3).
  router.post('/identity-links/:id/resolve', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = resolveIdentityLink(admission, actor, req.params.id!, req.body?.national_id, req.body?.dob);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // --- Encounters ---
  // Admit a patient (FR-4).
  router.post('/encounters', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = admitPatient(admission, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // --- Beds ---
  // Update a bed (FR-5).
  router.patch('/beds/:id', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      updateBed(admission, actor, req.params.id!, req.body?.status, req.body?.patient_id ?? null);
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // --- Referrals (FR-24) ---
  // Create a SHAREABLE referral packet.
  router.post('/referrals', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = createReferral(admission, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Printable transfer summary (FR-24).
  router.get('/referrals/:id/summary', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const decision = authorize(ctx.db, ctx.keys.signingKeyPem, ctx.orgId, actor, 'read', 'referral_packet');
    if (!decision.allowed) return res.status(403).json({ error: 'forbidden', reason: decision.reason });
    const referral = ctx.db.prepare('SELECT * FROM referrals WHERE referral_id = ?').get(req.params.id) as
      | { referral_id: string; patient_id: string; destination: string; reason: string; attached_result_ids: string }
      | undefined;
    if (!referral) return res.status(404).json({ error: 'not found' });
    const entryId = (ctx.db.prepare('SELECT entry_id FROM log_entries WHERE type = ? AND payload LIKE ? ORDER BY seq DESC LIMIT 1').get('ReferralCreated', `%"referral_id":"${referral.referral_id}"%`) as { entry_id: string } | undefined)?.entry_id ?? '';
    res.json(buildPrintableTransferSummary(referral.referral_id, entryId, {
      patient_id: referral.patient_id,
      target_org_id: referral.destination,
      attached_result_ids: JSON.parse(referral.attached_result_ids ?? '[]'),
      summary: referral.reason,
    }, actor));
  });

  return router;
}
