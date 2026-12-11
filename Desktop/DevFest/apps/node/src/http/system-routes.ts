/**
 * System routes: health check + break-glass override (FR-93).
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import { verifyChains } from '../core/log-store.js';
import { invokeBreakGlass } from '../core/authorize.js';
import type { AuthRequest } from './auth.js';

export function buildSystemRouter(ctx: NodeContext): Router {
  const router = Router();

  router.get('/system/health', (_req, res) => {
    const { local, share } = verifyChains(ctx.db, ctx.keys.signingPubPem);
    const queueDepth = (ctx.db.prepare(`SELECT COUNT(*) c FROM event_queue WHERE status IN ('PENDING','PROCESSING')`).get() as { c: number }).c;
    res.json({
      modules: { admission: { enabled: true }, lab: { enabled: true }, pharmacy: { enabled: true } },
      queue_depths: { event_queue: queueDepth },
      chain_status: { local_verified: local.verified, share_verified: share.verified },
      read_only: ctx.readOnly,
    });
  });

  router.post('/break-glass', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const { patient_id, reason } = req.body ?? {};
    if (!patient_id) return res.status(400).json({ error: 'patient_id required' });
    const result = invokeBreakGlass(ctx.db, ctx.keys.signingKeyPem, ctx.orgId, actor, patient_id, reason ?? '');
    res.status(result.allowed ? 200 : 403).json(result);
  });

  return router;
}
