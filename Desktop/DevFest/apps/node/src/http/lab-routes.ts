/**
 * Lab routes: orders, specimen, results, verify.
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import {
  createLabOrder,
  updateSpecimen,
  submitLabResult,
  verifyLabResult,
  type LabDeps,
} from '../modules/lab/index.js';
import type { AuthRequest } from './auth.js';

export function buildLabRouter(ctx: NodeContext): Router {
  const router = Router();
  const lab: LabDeps = {
    db: ctx.db,
    signingKeyPem: ctx.keys.signingKeyPem,
    orgId: ctx.orgId,
    bus: ctx.bus,
    enabled: true,
  };

  // Create a lab order (FR-13).
  router.post('/lab/orders', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = createLabOrder(lab, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Update specimen status (FR-40).
  router.patch('/lab/orders/:id/specimen', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      updateSpecimen(lab, actor, req.params.id!, req.body?.status, req.body?.reason);
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Submit a draft lab result.
  router.post('/lab/results', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const r = submitLabResult(lab, actor, req.body ?? {});
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // 2nd-person verify a lab result (FR-41).
  router.post('/lab/results/:id/verify', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      verifyLabResult(lab, actor, req.params.id!);
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  return router;
}
