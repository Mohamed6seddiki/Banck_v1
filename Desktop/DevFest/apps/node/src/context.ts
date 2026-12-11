/**
 * Node context & boot sequence (Section 8.1).
 *
 * Boot order:
 *  1. Load keys (fail fast if missing/world-readable).
 *  2. Open SQLite (WAL, synchronous=FULL, foreign_keys=ON).
 *  3. Verify hash chains (FR-3) — lock read-only on failure.
 *  4. Recover in-flight queues (PROCESSING -> PENDING).
 *  5. Wire ports, register module handlers, seed fixtures.
 */
import { randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import { openDb } from './db/client.js';
import { loadOrGenerateKeys, type NodeKeys } from './core/keys.js';
import { verifyChains } from './core/log-store.js';
import { EventBus } from './core/event-bus.js';
import { LocalConsensus, NoopPeerTransport } from './core/outbox.js';
import type { AuthOptions } from './core/auth.js';
import { seedFixtures } from './seed/fixtures.js';
import { registerLabHandlers } from './modules/lab/index.js';

export const ORG_ID = process.env.ORG_ID ?? 'org-hospital-a';

export interface NodeContext {
  db: Database.Database;
  keys: NodeKeys;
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

  // 5b. Register the lab module's event handlers (FR-13).
  registerLabHandlers(
    { db, signingKeyPem: keys.signingKeyPem, orgId: ORG_ID, bus, enabled: true },
    bus,
  );

  // 5c. Seed fixtures (idempotent — no-op if users already exist).
  const seed = await seedFixtures(db, keys.patientLocalSaltHex);
  console.log(`[boot] fixtures ready (${Object.keys(seed.users).length} users, ${seed.beds} beds, ${seed.patients} patients, ${seed.stock} stock items)`);

  const auth: AuthOptions = { sessionSecret: randomBytes(32) };

  return { db, keys, auth, bus, consensus, transport, orgId: ORG_ID, readOnly };
}
