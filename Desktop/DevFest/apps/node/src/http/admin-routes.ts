/**
 * Admin routes: module toggle, audit log, break-glass queue, backup.
 */
import { Router } from 'express';
import type { NodeContext } from '../context.js';
import { toggleModule, getModuleFlags, getAuditLog, getBreakGlassQueue, type AdminDeps } from '../modules/admin/index.js';
import { createEncryptedBackup } from '../core/backup.js';
import type { AuthRequest } from './auth.js';

export function buildAdminRouter(ctx: NodeContext): Router {
  const router = Router();
  const deps: AdminDeps = {
    db: ctx.db,
    signingKeyPem: ctx.keys.signingKeyPem,
    orgId: ctx.orgId,
  };

  // Toggle a module (FR-13).
  router.post('/admin/modules/:name/toggle', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const enabled = req.body?.enabled !== false;
      const r = toggleModule(deps, actor, req.params.name!, enabled);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Get module flags.
  router.get('/admin/modules', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    res.json(getModuleFlags(ctx.db));
  });

  // Audit log.
  router.get('/admin/audit', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const limit = Number(req.query.limit ?? 50);
      const entries = getAuditLog(deps, actor, limit);
      res.json({ entries });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Break-glass review queue.
  router.get('/admin/break-glass', (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    try {
      const entries = getBreakGlassQueue(deps, actor);
      res.json({ entries });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // Create encrypted backup.
  router.post('/admin/backup', async (req: AuthRequest, res) => {
    const actor = req.actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const { passphrase, output_dir } = req.body ?? {};
    if (!passphrase) return res.status(400).json({ error: 'passphrase required' });
    try {
      const result = createEncryptedBackup(ctx.db, passphrase, output_dir ?? './backups');
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  return router;
}
