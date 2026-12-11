import { describe, it, expect, afterEach } from 'vitest';
import { authorize, type Actor } from '../src/core/authorize.js';
import { makeTestEnv, type TestEnv } from './helpers.js';

describe('Gate 1.B — RBAC & Audit', () => {
  let env: TestEnv;
  afterEach(() => env?.cleanup());

  function actor(role: Actor['role']): Actor {
    return { userId: `u-${role}`, username: role, role, department: null };
  }

  it('allows a permitted role and appends an ALLOW audit entry to LOCAL', () => {
    env = makeTestEnv();
    const result = authorize(env.db, env.keys.signingKeyPem, 'org-a', actor('admission_clerk'), 'read', 'patient_demographics', {
      patientId: 'p1',
    });
    expect(result.allowed).toBe(true);

    // An ALLOW audit entry must exist in the LOCAL chain.
    const audit = env.db
      .prepare(`SELECT le.type, ep.payload_json FROM log_entries le JOIN entry_payloads ep ON ep.entry_id = le.entry_id WHERE le.type = 'Audit'`)
      .all() as Array<{ type: string; payload_json: string }>;
    expect(audit.length).toBe(1);
    const payload = JSON.parse(audit[0].payload_json);
    expect(payload.decision).toBe('ALLOW');
    expect(payload.actor_role).toBe('admission_clerk');
  });

  it('denies an unauthorized role, returns 403 semantics, and appends a DENY audit entry', () => {
    env = makeTestEnv();
    // A lab_tech is NOT permitted to propose on patient_demographics.
    const result = authorize(env.db, env.keys.signingKeyPem, 'org-a', actor('lab_tech'), 'propose', 'patient_demographics', {
      patientId: 'p1',
    });
    expect(result.allowed).toBe(false);

    const audit = env.db
      .prepare(`SELECT ep.payload_json FROM log_entries le JOIN entry_payloads ep ON ep.entry_id = le.entry_id WHERE le.type = 'Audit'`)
      .all() as Array<{ payload_json: string }>;
    expect(audit.length).toBe(1);
    const payload = JSON.parse(audit[0].payload_json);
    expect(payload.decision).toBe('DENY');
    expect(payload.actor_role).toBe('lab_tech');
  });

  it('denies a role with no matrix entry for the action/resource', () => {
    env = makeTestEnv();
    // secondary_participant cannot resolve identity_links.
    const result = authorize(env.db, env.keys.signingKeyPem, 'org-a', actor('secondary_participant'), 'resolve', 'identity_links');
    expect(result.allowed).toBe(false);
  });
});
