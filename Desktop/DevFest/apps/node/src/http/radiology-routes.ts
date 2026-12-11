/**
 * Radiology routes: imaging orders & reports.
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import { createImagingOrder, submitImagingReport, type RadiologyDeps } from '../modules/radiology/index.js';
import type { AuthRequest } from './auth.js';

export function buildRadiologyRouter(ctx: NodeContext): Router {
  const router = Router();
  const deps: RadiologyDeps = {
    db: ctx.db,
    signingKeyPem: ctx.keys.signingKeyPem,
    orgId: ctx.orgId,
    bus: ctx.bus,
    enabled: true,
  };

  // Create an imaging order.
  router.post('/radiology/orders', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = createImagingOrder(deps, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Submit an imaging report.
  router.post('/radiology/reports', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = submitImagingReport(deps, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  return router;
}
