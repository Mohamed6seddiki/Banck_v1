/**
 * Resilient Hospital Node — entry point.
 *
 * Composes the Express app from the booted context and the route modules,
 * then starts the server. All business logic lives in `modules/`; all HTTP
 * wiring lives in `http/`; this file only composes them.
 */
import express from 'express';
import type { Express } from 'express';
import { closeDb } from './db/client.js';
import { boot, type NodeContext } from './context.js';
import { authMiddleware, buildAuthRouter } from './http/auth.js';
import { buildSystemRouter } from './http/system-routes.js';
import { buildAdmissionRouter } from './http/admission-routes.js';
import { buildLabRouter } from './http/lab-routes.js';
import { buildPharmacyRouter } from './http/pharmacy-routes.js';
import { buildRadiologyRouter } from './http/radiology-routes.js';
import { buildSurgeryRouter } from './http/surgery-routes.js';
import { buildEmergencyRouter } from './http/emergency-routes.js';
import { buildAdminRouter } from './http/admin-routes.js';

export { boot, type NodeContext } from './context.js';

/**
 * Build the Express app from a booted context.
 */
export function buildApp(ctx: NodeContext): Express {
  const app = express();
  app.use(express.json());

  // Auth middleware (attaches req.actor).
  app.use('/api/v1', authMiddleware(ctx.auth));

  // Routers.
  app.use('/api/v1', buildAuthRouter(ctx.db, ctx.auth));
  app.use('/api/v1', buildSystemRouter(ctx));
  app.use('/api/v1', buildAdmissionRouter(ctx));
  app.use('/api/v1', buildLabRouter(ctx));
  app.use('/api/v1', buildPharmacyRouter(ctx));
  app.use('/api/v1', buildRadiologyRouter(ctx));
  app.use('/api/v1', buildSurgeryRouter(ctx));
  app.use('/api/v1', buildEmergencyRouter(ctx));
  app.use('/api/v1', buildAdminRouter(ctx));

  return app;
}

/**
 * Start the HTTP server. Returns the http server and a stop function.
 */
export function startServer(ctx: NodeContext, port = Number(process.env.PORT ?? 8080)) {
  const app = buildApp(ctx);
  const server = app.listen(port, () => {
    console.log(`[hospital-node] listening on :${port} (org=${ctx.orgId})`);
  });
  ctx.bus.start();
  return {
    server,
    stop: () => {
      ctx.bus.stop();
      server.close();
      closeDb(ctx.db);
    },
  };
}

// Run directly (dev / docker).
if (import.meta.url === `file://${process.argv[1]}`) {
  void boot()
    .then((ctx) => startServer(ctx))
    .catch((err) => {
      console.error('[boot] fatal:', err);
      process.exit(1);
    });
}
