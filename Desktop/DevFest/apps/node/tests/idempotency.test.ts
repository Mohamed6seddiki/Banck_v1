import { describe, it, expect, afterEach } from 'vitest';
import { EventBus } from '../src/core/event-bus.js';
import { makeTestEnv, type TestEnv } from './helpers.js';

describe('Gate 1.C — Idempotency', () => {
  let env: TestEnv;
  afterEach(() => env?.cleanup());

  it('executes the handler once for duplicate delivery with the same idempotency_key', async () => {
    env = makeTestEnv();
    const bus = new EventBus(env.db, { pollIntervalMs: 10 });

    let calls = 0;
    bus.registerHandler('lab', () => {
      calls++;
    });

    // Publish the same logical event twice with the same idempotency_key.
    const first = bus.publish('lab', 'LabOrderRequested', { orderId: 'o1' }, 'idem-key-1');
    const second = bus.publish('lab', 'LabOrderRequested', { orderId: 'o1' }, 'idem-key-1');

    // The duplicate publish is suppressed (returns null).
    expect(first).not.toBeNull();
    expect(second).toBeNull();

    // Only one row in the queue.
    const count = (env.db.prepare('SELECT COUNT(*) c FROM event_queue').get() as { c: number }).c;
    expect(count).toBe(1);

    // Drain: handler runs exactly once.
    await bus.drainOnce();
    expect(calls).toBe(1);

    // The event is now DONE.
    const status = (env.db.prepare('SELECT status FROM event_queue LIMIT 1').get() as { status: string }).status;
    expect(status).toBe('DONE');
  });

  it('retries a failing handler with backoff and eventually dead-letters', async () => {
    env = makeTestEnv();
    const bus = new EventBus(env.db, { maxAttempts: 3, baseBackoffMs: 1, pollIntervalMs: 1 });

    let calls = 0;
    bus.registerHandler('pharmacy', () => {
      calls++;
      throw new Error('boom');
    });

    bus.publish('pharmacy', 'MedicationDispensed', { medRequestId: 'm1' }, 'idem-key-2');

    // Force next_retry_at to now so each drain processes it immediately.
    for (let i = 0; i < 3; i++) {
      env.db.prepare(`UPDATE event_queue SET next_retry_at = NULL WHERE status = 'PENDING'`).run();
      await bus.drainOnce();
    }

    expect(calls).toBe(3);
    const status = (env.db.prepare('SELECT status FROM event_queue LIMIT 1').get() as { status: string }).status;
    expect(status).toBe('DEAD_LETTER');
  });

  it('recovers in-flight (PROCESSING) events back to PENDING on boot', () => {
    env = makeTestEnv();
    const bus = new EventBus(env.db);
    bus.publish('lab', 'LabOrderRequested', { orderId: 'o9' }, 'idem-key-3');
    // Simulate a crash mid-processing.
    env.db.prepare(`UPDATE event_queue SET status = 'PROCESSING'`).run();

    const recovered = bus.recoverInFlight();
    expect(recovered).toBe(1);
    const status = (env.db.prepare('SELECT status FROM event_queue LIMIT 1').get() as { status: string }).status;
    expect(status).toBe('PENDING');
  });
});
