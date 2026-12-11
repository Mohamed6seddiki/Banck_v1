/**
 * Emergency intake routes: 3-field intake + identity linking.
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import { emergencyIntake, linkEmergencyIdentity, type EmergencyDeps } from '../modules/emergency/index.js';
import type { AuthRequest } from './auth.js';

export function buildEmergencyRouter(ctx: NodeContext): Router {
  const router = Router();
  const deps: EmergencyDeps = {
    db: ctx.db,
    signingKeyPem: ctx.keys.signingKeyPem,
    orgId: ctx.orgId,
    bus: ctx.bus,
    patientLocalSaltHex: ctx.keys.patientLocalSaltHex,
    enabled: true,
  };

  // 3-field unknown patient intake (FR-30).
  router.post('/emergency/intake', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = emergencyIntake(deps, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Post-stabilization identity linking (FR-31).
  router.post('/emergency/:id/link', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = linkEmergencyIdentity(deps, actor, {
        emergency_patient_id: req.params.id!,
        national_id: req.body?.national_id,
        dob: req.body?.dob,
      });
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  return router;
}
