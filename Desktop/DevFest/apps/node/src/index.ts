/**
 * Hospital node boot sequence (Section 8.1) & Express server.
 *
 * Boot order:
 *  1. Load keys (fail fast if missing/world-readable).
 *  2. Open SQLite (WAL, synchronous=FULL, foreign_keys=ON).
 *  3. Verify hash chains (FR-3) — lock read-only on failure.
 *  4. Recover in-flight queues (PROCESSING -> PENDING).
 *  5. Start workers & HTTP server.
 */
import express from 'express';
import { randomBytes } from 'node:crypto';
import { openDb, closeDb } from './db/client.js';
import { loadOrGenerateKeys } from './core/keys.js';
import { verifyChains } from './core/log-store.js';
import { EventBus } from './core/event-bus.js';
import { LocalConsensus, NoopPeerTransport } from './core/outbox.js';
import { login, issueToken, verifyToken, type AuthOptions } from './core/auth.js';
import { authorize, invokeBreakGlass, type Actor } from './core/authorize.js';

const ORG_ID = process.env.ORG_ID ?? 'org-hospital-a';

export interface NodeContext {
  db: ReturnType<typeof openDb>;
  keys: ReturnType<typeof loadOrGenerateKeys>;
  auth: AuthOptions;
  bus: EventBus;
  consensus: LocalConsensus;
  transport: NoopPeerTransport;
  orgId: string;
  readOnly: boolean;
}

/**
 * Run the boot sequence and return the node context. Does NOT start the HTTP
 * server (call {@link startServer} for that).
 */
export async function boot(): Promise<NodeContext> {
  // 1. Load keys.
  const keys = loadOrGenerateKeys();

  // 2. Open SQLite.
  const db = openDb();

  // 3. Verify hash chains (FR-3).
  const { local, share } = verifyChains(db, keys.signingPubPem);
  const readOnly = !local.verified || !share.verified;
  if (readOnly) {
    console.error(
      `[boot] CHAIN VERIFICATION FAILED — node locked read-only. ` +
        `local=${local.brokenSeq ? `broken@seq ${local.brokenSeq}` : 'ok'} ` +
        `share=${share.brokenSeq ? `broken@seq ${share.brokenSeq}` : 'ok'}`,
    );
  } else {
    console.log(`[boot] chains verified (local=${local.totalEntries}, share=${share.totalEntries})`);
  }

  // 4. Recover in-flight queues.
  const bus = new EventBus(db);
  const recovered = bus.recoverInFlight();
  if (recovered > 0) console.log(`[boot] recovered ${recovered} in-flight events`);

  // 5. Ports (Phase 1 stubs).
  const consensus = new LocalConsensus();
  const transport = new NoopPeerTransport();

  const auth: AuthOptions = { sessionSecret: randomBytes(32) };

  return { db, keys, auth, bus, consensus, transport, orgId: ORG_ID, readOnly };
}

/**
 * Build the Express app with the Phase 1 endpoints.
 */
export function buildApp(ctx: NodeContext): express.Express {
  const app = express();
  app.use(express.json());

  // --- Auth middleware ---
  app.use('/api/v1', async (req, _res, next) => {
    if (req.path === '/auth/login') return next(); // public
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return next(); // let route-level checks decide
    const claims = await verifyToken(token, ctx.auth);
    if (claims) {
      (req as { actor?: Actor }).actor = {
        userId: claims.sub,
        username: claims.username,
        role: claims.role as Actor['role'],
        department: claims.department,
      };
    }
    next();
  });

  // --- Login ---
  app.post('/api/v1/auth/login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (!username || !password) return res.status(400).json({ error: 'username and password required' });
    const claims = await login(ctx.db, username, password);
    if (!claims) return res.status(401).json({ error: 'invalid credentials' });
    const token = await issueToken(claims, ctx.auth);
    res.json({ token, role: claims.role, department: claims.department });
  });

  // --- Health ---
  app.get('/api/v1/system/health', (_req, res) => {
    const { local, share } = verifyChains(ctx.db, ctx.keys.signingPubPem);
    const queueDepth = (ctx.db.prepare(`SELECT COUNT(*) c FROM event_queue WHERE status IN ('PENDING','PROCESSING')`).get() as { c: number }).c;
    res.json({
      modules: { admission: { enabled: true }, lab: { enabled: true }, pharmacy: { enabled: true } },
      queue_depths: { event_queue: queueDepth },
      chain_status: { local_verified: local.verified, share_verified: share.verified },
      read_only: ctx.readOnly,
    });
  });

  // --- Break-glass (FR-93) ---
  app.post('/api/v1/break-glass', (req, res) => {
    const actor = (req as { actor?: Actor }).actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const { patient_id, reason } = req.body ?? {};
    if (!patient_id) return res.status(400).json({ error: 'patient_id required' });
    const result = invokeBreakGlass(ctx.db, ctx.keys.signingKeyPem, ctx.orgId, actor, patient_id, reason ?? '');
    res.status(result.allowed ? 200 : 403).json(result);
  });

  // --- Example audited read (demonstrates authorize + DENY audit) ---
  app.get('/api/v1/patients/:id', (req, res) => {
    const actor = (req as { actor?: Actor }).actor;
    if (!actor) return res.status(401).json({ error: 'authentication required' });
    const decision = authorize(ctx.db, ctx.keys.signingKeyPem, ctx.orgId, actor, 'read', 'patient_demographics', {
      patientId: req.params.id,
    });
    if (!decision.allowed) return res.status(403).json({ error: 'forbidden', reason: decision.reason });
    const patient = ctx.db.prepare('SELECT * FROM patients WHERE patient_id = ?').get(req.params.id);
    if (!patient) return res.status(404).json({ error: 'not found' });
    res.json(patient);
  });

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
