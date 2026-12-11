/**
 * Pharmacy routes: medication requests & dispensing.
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import { createMedicationRequest, dispenseMedication, type PharmacyDeps } from '../modules/pharmacy/index.js';
import type { AuthRequest } from './auth.js';

export function buildPharmacyRouter(ctx: NodeContext): Router {
  const router = Router();
  const deps: PharmacyDeps = {
    db: ctx.db,
    signingKeyPem: ctx.keys.signingKeyPem,
    orgId: ctx.orgId,
    bus: ctx.bus,
    enabled: true,
  };

  // Create a medication request (physician).
  router.post('/pharmacy/requests', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = createMedicationRequest(deps, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Dispense a medication (pharmacist).
  router.post('/pharmacy/dispense', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = dispenseMedication(deps, actor, req.body ?? {});
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  return router;
}
