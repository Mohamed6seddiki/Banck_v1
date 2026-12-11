# ARCHITECTURE

**Project:** Resilient Hospital Infrastructure for Algeria (DevFest Algiers 2026)
**Scope of this document:** One standalone hospital, designed so it can later join a peer network without redesign.
**Status:** Frozen for implementation

---

## 1. Goals and non-goals

### Goals
1. One hospital runs its core operations **entirely on its own**: no internet, cloud or external identity provider.
2. Essential work **continues when a department or an outside dependency is down**, and recovers without duplicates or data loss.
3. Every clinical fact is **attributable and tamper-evident** (author, organization, version, audit trail).
4. The design is **ready to become a peer** in a hospital network without a rewrite.

### Non-goals (for this phase)
- Live multi-hospital Raft cluster in Phase 1 (the ports, schemas, and consensus/registry ADRs are specified now; live Raft is Stage 2).
- A certified FHIR server. Data is FHIR-shaped, not FHIR-certified.
- Integration with real devices, national ID systems or payment/insurance systems.

---

## 2. Guiding principle

> **Build the single hospital as if it were already one peer.**

Five commitments hold from the first commit:

| # | Commitment | Why it matters later |
|---|-----------|----------------------|
| 1 | Every clinical fact is an **append-only, signed log entry**. Tables of current state are views rebuilt from it. | Peers can agree on and replicate entries as they are. |
| 2 | Every ID is **globally unique and carries its origin organization** (ULID/UUIDv4 + `org_id`). No auto-increment IDs leave the database. | No ID collisions between hospitals. |
| 3 | Anything leaving a department goes through an **event/outbox**. Departments never call each other directly. | Failures are isolated, and sync becomes "drain the outbox". |
| 4 | **Consensus and peer transport are behind interfaces** (ports), currently local stubs. | Swapping in Raft/etcd touches two adapters, not the departments. |
| 5 | Every record has a **share class** (`LOCAL_ONLY`, `SHAREABLE`, `SHARED`). | Clear boundary for what may leave the hospital. |

---

## 3. System overview

```
                  Browser clients on the hospital LAN
        (reception, wards, lab, pharmacy, radiology, surgery, admin)
                                  |
                                  v
        +-----------------------------------------------------+
        |                 HOSPITAL NODE (1 process)           |
        |                                                     |
        |   Web UI + REST API  (auth, authorize(), audit, i18n)|
        |                                                     |
        |   +-----------+ +-----+ +----------+ +---------+     |
        |   | Admission | | Lab | | Pharmacy | | Surgery | ... |
        |   |  & Beds   | |     | |          | |         |     |
        |   +-----+-----+ +--+--+ +----+-----+ +----+----+     |
        |         \          |         |            /          |
        |          v         v         v           v           |
        |     +-----------------------------------------+      |
        |     |   Event bus + durable outbox (per dept) |      |
        |     +--------------------+--------------------+      |
        |                          v                           |
        |     +-----------------------------------------+      |
        |     | Append-only signed log (LOCAL & SHARE)  |      |
        |     |  -> projections (beds, orders, stock)   |      |
        |     +--------------------+--------------------+      |
        |                          |                           |
        |     ConsensusPort        |        PeerTransportPort  |
        |     (LocalConsensus now) |        (no-op stub now)   |
        +--------------------------+---------------------------+
                                   |
                       SQLite (WAL mode) on local disk
                                   |
              Encrypted backups (VACUUM INTO), downtime sheets

   Mock external service (e.g. lab instrument gateway), stoppable in the demo
```

**Containers for the demo:** 1 hospital node, 1 mock external service (so a dependency outage can be simulated), and an optional demo-control script. Nothing else runs, and nothing external is required.

---

## 4. Architecture decisions

### ADR-001: Modular monolith with an internal event log

**Decision:** One deployable process. Departments (admission/beds, emergency intake, surgery, pharmacy, laboratory, radiology) are separate modules, each with its own projection tables and event handlers.

**Options considered**

| Option | Complexity | Resilience | Team fit (24h) |
|--------|-----------|------------|----------------|
| A. Modular monolith + event log (chosen) | Low | Good (logical isolation) | High |
| B. One service per department | High | Best (process isolation) | Low |
| C. Single shared-state app, no modules | Lowest | Poor | High |

**Rules**
- Modules communicate only by publishing and consuming events (`LabOrderRequested`, `LabResultVerified`, `BedAssigned`, etc.). No cross-module imports of internals.
- Each module has a health flag and an error boundary. A crash or disable of one module must not stop the process.
- Events addressed to an unavailable module remain in `event_queue` and are processed on return, idempotently.

**Consequences:** Faster to build and run. Isolation is logical, not process-level, and the documentation states this honestly.

---

### ADR-002: Append-only signed log as the source of truth

**Decision:** All clinical facts are stored as immutable log entries. Corrections are new entries that supersede earlier ones (`supersedes = prev_entry_id`).

**Entry fields**

| Field | Purpose |
|-------|---------|
| `entry_id` | ULID, globally unique |
| `org_id` | Originating organization |
| `patient_id` | Random patient identifier assigned by the originating hospital (`ADR-004`). Derived from no personal data. |
| `type` | e.g. `LabResult`, `Encounter`, `Referral`, `AccessGrant`, `PeerEnrolled` |
| `payload_hash` | SHA-256 of canonical JSON `{ payload, salt }` (`ADR-009`). Stored in `entry_payloads`. |
| `version`, `supersedes` | Versioning and corrections |
| `author_id` | Staff or system actor who created it |
| `created_at` | ISO-8601 UTC timestamp (informational only; never used for cross-hospital ordering) |
| `chain_id`, `seq` | Chain identifier (`LOCAL` or `SHARE`) and monotonically increasing integer sequence per chain |
| `prev_hash`, `hash` | SHA-256 of the previous entry in the same chain, and this entry's own hash |
| `signature` | Ed25519 signature over `hash` by the node's active signing key |
| `share_class` | `LOCAL_ONLY` / `SHAREABLE` / `SHARED` |
| `status` | `LOCAL`, `PENDING`, `CONFIRMED`, `DISPUTED`. Stored outside hashed content in `entry_status`. |

**Two chains**

| Chain | Contains | Leaves the hospital? |
|-------|----------|----------------------|
| `LOCAL` | Audit entries (reads, writes, break-glass), `LOCAL_ONLY` clinical entries | Never |
| `SHARE` | `SHAREABLE` and `SHARED` entries (clinical metadata + governance entries) | Yes; every voting peer replicates the full `SHARE` chain metadata |

`prev_hash` always points to the previous entry **in the same chain** (`0000...0000` for `seq = 1`). Because every peer replicates the full `SHARE` chain metadata (tiny footprint, ~250 bytes/entry), any peer can verify the entire `SHARE` hash chain from `seq = 1` without ever seeing `LOCAL` entries or unencrypted payloads of other hospitals.

**Consequences:** Versioning and audit trails are built in. Both chains are verified at boot and on demand. An entry cannot move between chains; sharing a previously `LOCAL_ONLY` fact creates a new entry in the `SHARE` chain.

---

### ADR-003: SQLite in WAL mode, with rebuildable projections

**Decision:** `log_entries` is the source of truth. Tables such as `beds`, `encounters`, `orders`, `stock`, and `peer_registry` are projections rebuilt deterministically from the log.

- SQLite runs with `PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;`.
- Backups use SQLite's atomic `VACUUM INTO` snapshot encrypted with AES-256-GCM (Section 5.3).
- A `rebuild-projections` CLI command drops and replays all projection tables from `log_entries` and `entry_payloads`.

**Residual risk:** Live database-file encryption (e.g., SQLCipher) is omitted in Phase 1 to avoid native build fragility under hackathon time constraints; this is documented in `docs/SECURITY_AUDIT.md`.

---

### ADR-004: Patient identity without a shared secret

**Decision:** Each patient has three identifiers:

| Identifier | What it is | Where it is used |
|------------|-----------|------------------|
| `mrn` | Local hospital number | Staff, screens, printable downtime sheets |
| `patient_id` | Random identifier created at registration (`UUIDv4` + `org_id`). Derived from no personal data. | Log entries and shared metadata |
| `patient_key` | HMAC-SHA256 of normalized national ID + DOB with a **node-local** 256-bit salt | Local lookup only. Never written to the log, never sent to a peer. Empty when there is no national ID. |

There is **no network-wide secret**. Hospitals never compute the same key for the same person.

**Sharing a patient with a peer**
- Shared entries identify the patient solely as (`org_id`, `patient_id`).
- Matching identifiers (national ID, name, DOB, sex) leave the hospital only inside an **identity envelope** encrypted to the receiving hospital's X25519 public key (looked up in `peer_registry`, `ADR-011`) using ephemeral X25519 ECDH + HKDF-SHA256 + AES-256-GCM via Node `crypto`.
- The envelope is transmitted point-to-point with the first referral and is not stored in the `SHARE` chain.

**Matching at the receiver**
The receiving node decrypts the envelope, computes its own `patient_key`, searches local patients, and creates an `identity_links` row:

| Result | Link status | Next step |
|--------|-------------|-----------|
| One strong match (same national ID and DOB) | `suspected` | Authorized clerk/admin confirms |
| Fuzzy match or multiple candidates | `suspected` | Authorized clerk/admin reviews |
| No match | `confirmed` (new local patient created) | None |
| Conflicting data (e.g., same national ID, different DOB) | `disputed` | Authorized clerk/admin resolves |

- Entries linked to `suspected` or `disputed` patients are held and visibly labelled in the UI until resolved. **Records are never auto-merged.**

---

### ADR-005: Ports and adapters for consensus and peer transport

**Decision**
- `ConsensusPort.propose(entry) -> receipt`
- `PeerTransportPort.send(peerId, envelope) / receive(handler)`
- Phase 1 uses `LocalConsensus` (commits locally with `status = LOCAL`) and a no-op/loopback `PeerTransportPort`.
- Stage 2 swaps in the Raft/etcd consensus adapter (`ADR-010`) and encrypted payload transport (`ADR-009`).

---

### ADR-006: Offline authentication, authorization and audit

**Decision**
- Local users with `argon2id` password hashes and signed JWT session tokens (`jose`). No external identity provider.
- A single `authorize(actor, action, resource, context)` function enforces the permissions matrix (Section 6) across role, department, and active care relationships.
- **Break-glass** emergency access requires a written reason, grants temporary read access, flags the event in the `LOCAL` chain, and places it in the Hospital Administrator's review queue.
- **Every read and write** of patient data appends an audit entry to the `LOCAL` chain.

---

### ADR-007: FHIR R4-shaped data

**Decision:** Payloads use FHIR R4 resource shapes (`Patient`, `Encounter`, `ServiceRequest`, `DiagnosticReport`, `ImagingStudy`, `MedicationRequest`, `Location`) validated by Zod schemas in `packages/shared`. We do not run a full FHIR server.

---

### ADR-008: Stack

**Decision:** Node.js 20 LTS + TypeScript (strict mode), Express, Zod, SQLite (`better-sqlite3`), Node built-in `crypto` (SHA-256, Ed25519, X25519, AES-256-GCM), `argon2`, `ulid`, `jose`, React + Vite, Vitest, Docker Compose, npm workspaces (`packages/shared`, `apps/node`, `apps/web`). **Zero custom cryptography.**

---

### ADR-009: Shared records are agreed metadata plus encrypted bodies

**Decision**

| Part | Content | How it travels | Who can read it |
|------|---------|----------------|-----------------|
| **Agreed record** | `org_id`, `patient_id`, `type`, `version`, `supersedes`, `payload_hash`, author, signature, chain position | Committed to the `SHARE` chain via consensus | All voting hospitals |
| **Encrypted body** | Full FHIR-shaped payload + 128-bit random salt | Pushed point-to-point to authorized recipients and replicated as ciphertext to at least one backup peer | Only organizations holding a wrapped AES-256 data key |

**Mechanics & Residual Risks**
- Originating node encrypts `{ payload, salt }` once with a fresh AES-256-GCM Content Encryption Key (CEK), wraps the CEK for each authorized recipient's X25519 public key, and computes `payload_hash = SHA-256(canonicalJson({ payload, salt }))`.
- Recipients verify the agreed `SHARE` entry signature, decrypt the body, recompute `payload_hash`, and reject/flag `DISPUTED` on mismatch.
- Adding a recipient later requires committing an `AccessGrant` entry to the `SHARE` chain before any key holder re-wraps the CEK.
- **Honest residual risk:** Once an authorized recipient decrypts a body, technical revocation cannot delete their plaintext copy (documented for Law 18-07 legal review).

---

### ADR-010: Multi-Hospital Consensus, Partition Handling, and Ordering

**Decision (Stage 2 Network Architecture)**

- **Voting Membership:** Only full hospital nodes are voting members. Clinics, independent labs, and pharmacies are non-voting secondary participants (`Stage 4`) interacting via scoped APIs.
- **Fault Model:** **Crash-Fault Tolerant (CFT) via Raft** (`etcd`/Raft adapter behind `ConsensusPort`), combined with **Ed25519 signatures** on every entry.
  - *Quorum & Limits:* Raft tolerates $\lfloor(N-1)/2\rfloor$ failed/partitioned nodes and requires at least **3 voting hospitals** to survive 1 failure. A 2-node deployment cannot survive a partition and will never be claimed as fault-tolerant in the demo. Because hospitals are institutional peers rather than anonymous adversaries, CFT + signed entries provides non-repudiation and crash safety without BFT message overhead (compromise of a majority of hospital keys remains a documented residual risk).
- **Global Ordering:** Cross-hospital ordering of shared facts is defined strictly by the **Raft commit index** in the `SHARE` chain, never by local wall-clock timestamps (`created_at`).
- **Finality:** Entries transition `LOCAL` $\rightarrow$ `PENDING` upon submission to `ConsensusPort`, and reach `CONFIRMED` only when committed by a strict majority quorum.
- **Partition Behavior:**
  - *Majority partition:* Continues committing `SHAREABLE` updates to `CONFIRMED`.
  - *Minority / isolated hospital:* Continues full local clinical care. Outgoing `SHAREABLE` entries append to the local `SHARE` chain and queue in `sync_outbox` with `status = PENDING` and an explicit UI warning ("Awaiting network confirmation").
- **Reconnection & Conflict Handling:**
  - Upon reconnection, `sync_outbox` drains queued entries in sequence order using `entry_id` as the idempotency key.
  - If two partitioned hospitals concurrently issued entries superseding the same prior entry (`supersedes = entry_X`), the second entry to reach consensus is still committed for auditability, automatically marked `DISPUTED` in `entry_status`, and surfaced to an authorized clinician to resolve via a new superseding entry. Records are never silently overwritten.

---

### ADR-011: Peer Registry, Key Enrollment, and Key Custody

**Decision (Stages 1–3 Network & Single-Node Security)**

#### A. Replicated Peer Registry (Eliminating Central Single Points of Failure)
- **No Central Authority Server:** `peer_registry` is a deterministic projection table built from agreed governance entries (`PeerEnrolled`, `PeerKeyRotated`, `PeerRevoked`) committed to the `SHARE` chain. Every hospital holds a complete copy locally and verifies signatures offline.
- **Bootstrapping:** Founding pilot hospitals exchange `org_id`, Ed25519 signing public keys, and X25519 encryption public keys out-of-band (in person) in a signed genesis bundle, verified via SHA-256 key fingerprints.
- **Enrollment:** An existing voting hospital proposes a `PeerEnrolled` entry after offline institutional verification; it becomes active once committed by consensus majority.
- **Rotation & Key History:** A hospital rotates keys by signing a `PeerKeyRotated` entry with its **current** active Ed25519 key (or, if compromised, a majority of peers co-sign `PeerRevoked`). `peer_registry` retains historical public keys indexed by `(org_id, valid_from_commit, valid_until_commit)` so past signatures remain verifiable indefinitely.

#### B. Single-Hospital Key Custody & Backup Separation
- **Node Secrets:** Each node generates three secrets at installation in `/etc/hospital-node/keys/` (`chmod 0600`, owned by the node service user), kept on a separate mount/directory from `/var/lib/hospital-node/` (SQLite data):
  1. `node_signing_key` (Ed25519 private key)
  2. `node_encryption_key` (X25519 private key)
  3. `patient_local_salt` (256-bit random HMAC secret)
- **Backup Key Separation:** Encrypted backups (`Section 5.3`) are encrypted with a key derived from an **offline Backup Recovery Passphrase** stored physically by the Hospital Administrator (safe / offline hardware token), **never stored on the host filesystem**. Losing the host disk does not compromise backup confidentiality, and having the backup archive + offline passphrase enables full recovery on replacement hardware.

---

## 5. Data model, canonicalization & operational specs

### 5.1 Deterministic Canonical JSON & Hashing Rules
To prevent hash mismatches across Node versions or serialization orders:
1. **Canonical JSON (`canonicalJson(value)`):**
   - Object keys are sorted lexicographically by UTF-16 code units.
   - Keys with `undefined` values are omitted; `null` values are preserved.
   - Arrays preserve element order; numbers use standard IEEE-754 JSON representation without trailing zeros (`-0` normalized to `0`); strings use NFC Unicode normalization.
2. **Hash Inputs:**
   - `payload_hash = sha256Hex(canonicalJson({ payload, salt }))`
   - `entry_hash_input = canonicalJson({ chain_id, seq, prev_hash, entry_id, org_id, patient_id, type, payload_hash, version, supersedes, author_id, created_at, share_class })`
   - `hash = sha256Hex(entry_hash_input)`
   - `signature = ed25519Sign(node_signing_key, Buffer.from(hash, 'hex'))`

### 5.2 Core Tables & Queue Schemas

| Table | Kind | Key Columns & Purpose |
|-------|------|-----------------------|
| `log_entries` | Truth | `entry_id` (PK), `chain_id` (`LOCAL`\|`SHARE`), `seq` (UNIQUE per chain), `prev_hash`, `hash`, `signature`, `org_id`, `patient_id`, `type`, `payload_hash`, `version`, `supersedes`, `author_id`, `created_at`, `share_class` |
| `entry_status` | Mutable | `entry_id` (PK), `status` (`LOCAL`\|`PENDING`\|`CONFIRMED`\|`DISPUTED`), `commit_index`, `updated_at` |
| `entry_payloads` | Mutable | `entry_id` (PK), `payload_json`, `salt_hex`, `erased_at` |
| `replica_store` | Local | `entry_id`, `owner_org_id`, `ciphertext`, `wrapped_keys_json` |
| `peer_registry` | Projection | `org_id`, `signing_pub_key`, `encryption_pub_key`, `valid_from_seq`, `valid_until_seq`, `status` |
| `access_grants` | Projection | `grant_id`, `grantee_org_id`, `scope_type` (`ENTRY`\|`PATIENT`), `scope_id`, `expires_at` |
| `event_queue` | Queue | `event_id` (PK), `idempotency_key` (UNIQUE), `target_module`, `event_type`, `payload_json`, `status` (`PENDING`\|`PROCESSING`\|`DONE`\|`DEAD_LETTER`), `attempt_count`, `next_retry_at`, `last_error` |
| `sync_outbox` | Queue | `outbox_id` (PK), `idempotency_key` (UNIQUE), `entry_id`, `target_peer_org_id`, `status` (`PENDING`\|`SENT`\|`ACKED`), `attempt_count`, `next_retry_at` |
| `patients` | Projection | `patient_id` (PK), `mrn` (UNIQUE), `patient_key`, `demographics_json`, `is_temporary` |
| `identity_links` | Projection | `link_id` (PK), `origin_org_id`, `origin_patient_id`, `local_patient_id`, `status` (`confirmed`\|`suspected`\|`disputed`) |
| `encounters`, `beds`, `orders`, `results`, `stock`, `schedules` | Projection | Department operational views rebuilt from `log_entries` |
| `users`, `care_relationships` | Local | Local auth (`argon2id` hash, `role`, `department`) and active clinician-patient assignments |

### 5.3 Backup & Restore Specification (`FR-95`)
1. **Atomic Snapshot:** Execute `VACUUM INTO '/tmp/snapshot-<timestamp>.db'` inside SQLite to obtain a transactionally consistent single-file database copy without blocking active WAL readers.
2. **Encryption Envelope:** Derive a 256-bit key using `argon2id` (64 MiB memory, 3 iterations) from the offline Backup Recovery Passphrase and a random 16-byte `salt`. Encrypt the snapshot with `AES-256-GCM` (random 12-byte `iv`, 16-byte `authTag`). Write binary layout: `[MAGIC "HSPBKP01" (8B) | salt (16B) | iv (12B) | authTag (16B) | ciphertext]`, then securely unlink `/tmp/snapshot-*.db`.
3. **Verified Restore:** Decrypt archive with offline passphrase $\rightarrow$ place SQLite DB $\rightarrow$ run boot hash-chain verification (`FR-3`) $\rightarrow$ run `rebuild-projections` (`FR-4`) $\rightarrow$ start HTTP listener.

---

## 6. Permissions Matrix (`authorize()` Specification)

Enforced centrally by `authorize(actor, action, resource, context)` before any handler reads or appends entries. Every `READ`, `PROPOSE`, and `SUPERSEDE` logs an audit entry to `LOCAL`.

| Entry / Resource Type | Admission Clerk | Triage Nurse | Physician | Lab Tech | Pharmacist | Radiology / OR Staff | Hospital Admin | Secondary Participant (Clinic / Ext. Lab)* |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Patient Demographics & `mrn`** | Propose / Read / Supersede | Propose (Temp ID) / Read | Read | Read (Assigned) | Read (Assigned) | Read (Assigned) | Read (Audit) | Read (Scoped Referral Only) |
| **Identity Links (`suspected`/`disputed`)** | Propose / Read / Resolve | Propose (Temp) | Read | Deny | Deny | Deny | Read / Resolve | Deny |
| **Admission / Encounter / Bed** | Propose / Read / Supersede | Propose (ED) / Read | Propose / Read / Supersede | Read (Status) | Read (Status) | Read / Update (OR) | Read | Deny |
| **Lab Order (`ServiceRequest`)** | Deny | Propose (ED Protocol) | Propose / Read / Cancel | Read / Update Status | Deny | Deny | Read | Propose (Ext. Order) / Read Own |
| **Lab Result (`DiagnosticReport`)** | Deny | Read (ED) | Read | Propose (Draft) / Verify (2nd Tech) | Read (Relevant) | Read (Pre-op) | Read | Propose (Own Order) / Read Scoped |
| **Medication Request & Dispense** | Deny | Deny | Propose / Read / Cancel | Deny | Read / Dispense / Stock | Read (OR Meds) | Read | Read (Discharge Summary Only) |
| **Radiology / Surgery Report** | Read (Schedule) | Read (ED) | Propose Order / Read | Deny | Deny | Propose / Read / Supersede | Read | Read (Scoped Referral Only) |
| **Referral Packet (`SHAREABLE`)** | Read (Transfer Logistics) | Deny | Propose / Read / Supersede | Read (Attached Lab) | Deny | Deny | Read | Read (If Named Recipient) |
| **`AccessGrant` / `PeerEnrolled`** | Deny | Deny | Propose Grant (Care) | Deny | Deny | Deny | Propose / Approve | Deny |
| **`LOCAL` Audit Chain & Break-Glass** | Deny | Deny | Break-Glass (Logged) | Deny | Deny | Break-Glass (OR) | Read / Review Queue | Deny |

*\*Secondary participants authenticate via scoped tokens (`Stage 4`) and cannot propose consensus votes.*

---

## 7. Domain Event Catalog & Minimum REST API Contract

### 7.1 Internal Domain Events (`event_queue`)

| Event Name | Producer | Consumer(s) | Payload Summary |
|------------|----------|-------------|-----------------|
| `PatientRegistered` | Admission / ED | Audit, Search Index | `{ patientId, mrn, isTemporary }` |
| `EncounterAdmitted` | Admission | Beds, Nursing, Audit | `{ encounterId, patientId, wardId, attendingId }` |
| `BedAssigned` | Admission | Beds Projection | `{ bedId, encounterId, status }` |
| `LabOrderRequested` | Physician / ED | Laboratory | `{ orderId, patientId, encounterId, testCodes, priority }` |
| `SpecimenUpdated` | Laboratory | Ordering Physician | `{ orderId, specimenStatus, reason? }` |
| `LabResultVerified` | Laboratory | Physician, Referral Builder | `{ resultId, orderId, patientId, verifierId }` |
| `MedicationRequested` | Physician | Pharmacy | `{ medRequestId, patientId, medicationCode, dosage }` |
| `MedicationDispensed` | Pharmacy | Physician, Stock | `{ medRequestId, dispensedBy, stockDelta }` |
| `ImagingOrSurgeryScheduled` | Physician | Radiology / Surgery | `{ procedureId, patientId, modalityOrRoom, scheduledAt }` |
| `ReferralPacketCreated` | Physician | Admission, `sync_outbox` | `{ referralId, patientId, targetOrgId, attachedResultIds }` |
| `BreakGlassInvoked` | Clinician | Admin Review Queue | `{ actorId, patientId, reason, expiresAt }` |

### 7.2 REST API Endpoints (`/api/v1`)

| Method & Path | Role(s) | Description |
|---------------|---------|-------------|
| `POST /auth/login` | Public | Authenticates user (`argon2id`), issues signed session cookie/token |
| `GET /system/health` | Authenticated | Returns department module health flags, queue depths, and chain verification status |
| `POST /admin/modules/:name/toggle` | Hospital Admin | Enables/disables a department module for outage simulation (`FR-13`) |
| `POST /admin/backup` | Hospital Admin | Triggers `VACUUM INTO` + AES-256-GCM encrypted backup (`FR-95`) |
| `GET /admin/audit` | Hospital Admin | Queries `LOCAL` audit projection and break-glass review queue |
| `POST /patients` / `GET /patients` | Admission, ED, Clinicians | Register or search patients (`mrn` / `patient_key`); logs read audit |
| `POST /identity-links/:id/resolve` | Admission, Admin | Confirms or resolves `suspected` / `disputed` links (`FR-81`) |
| `POST /encounters` & `PATCH /beds/:id` | Admission, Physician | Admit/discharge patient and update bed status |
| `POST /lab/orders` & `GET /lab/orders` | Physician, Lab Tech | Create or view lab test orders |
| `POST /lab/results` & `POST /lab/results/:id/verify` | Lab Tech | Submit draft result and perform mandatory 2nd-person verification (`FR-41`) |
| `POST /pharmacy/requests` & `POST /pharmacy/dispense` | Physician, Pharmacist | Request medication and record dispensing / stock update |
| `POST /radiology/orders` & `POST /radiology/reports` | Physician, Radiology | Request imaging and attach report |
| `POST /surgery/schedules` & `POST /surgery/handover` | Physician, OR Staff | Schedule surgery and record post-op handover |
| `POST /referrals` & `GET /referrals/:id` | Physician, Admission | Create `SHAREABLE` referral packet with verified lab result (`FR-24`) |
| `POST /break-glass` | Physician, OR Staff | Request audited emergency override with mandatory reason (`FR-93`) |

---

## 8. Resilience & startup crash-recovery sequence

### 8.1 Boot & Crash-Recovery Sequence (`NFR-3`, `NFR-4`)
On process start, before binding the HTTP server:
1. **Load Keys:** Read `node_signing_key`, `node_encryption_key`, and `patient_local_salt` from `/etc/hospital-node/keys/` (fail fast if missing or permissions are world-readable).
2. **Open SQLite:** Enable `WAL` mode, `synchronous = FULL`, and `foreign_keys = ON`.
3. **Verify Hash Chains (`FR-3`):** Walk `LOCAL` and `SHARE` chains from `seq = 1` to `MAX(seq)`, verifying `prev_hash`, canonical `hash`, and Ed25519 `signature`. If any entry fails, lock the node into read-only diagnostic mode and report the exact `(chain_id, seq)`.
4. **Recover In-Flight Queues:** Reset any `event_queue` or `sync_outbox` rows stuck in `PROCESSING` / `SENT` at crash time back to `PENDING` so workers resume idempotently without data loss.
5. **Start Workers & HTTP Server:** Start per-module queue consumers (wrapped in error boundaries) and listen on LAN port.

### 8.2 Failure Matrix

| Failure | Keeps working | Held or degraded | Recovery |
|---------|---------------|------------------|----------|
| Internet or outside services down | Everything | `sync_outbox` entries stay `PENDING` | Drains idempotently on reconnect |
| Lab module or instrument gateway down | Admission, pharmacy, surgery, radiology | New lab orders queue, status "awaiting lab" | Backlog drains on return, idempotent |
| User workstation fails | All other users (any LAN browser) | Unsaved form data unless autosaved | Log in elsewhere |
| Process crash or power loss | Durable data via WAL | Last uncommitted in-flight HTTP request | Auto-restart (`< 60s`), chains verified at boot |
| Total node failure | Paper **downtime sheets** (`FR-17`) | Entries made late flagged `entered_late` | Restore from encrypted backup (`Section 5.3`), back-enter |
| Corruption or tampering | None for affected range | Affected range | Hash-chain check detects exact `seq`; restore from backup |

---

## 9. Upgrade path to a hospital network

| Stage | Change | Touches |
|-------|--------|---------|
| **0 (now)** | Single hospital, `LocalConsensus`, local chains | Nothing external |
| **1** | Second node instance running identical code; publish/acknowledge `SHAREABLE` entries + X25519 identity envelope exchange (`ADR-004`, `ADR-011`) | `PeerTransportPort` adapter |
| **2** | etcd/Raft adapter commits metadata + `payload_hash` per shared update across $\ge 3$ voting hospitals; majority decides finality (`ADR-010`) | `ConsensusPort` adapter |
| **3** | Encrypted replicas on peers (CEK wrapped per authorized org) + `AccessGrant` entries (`ADR-009`) | Replication & key-wrapping worker |
| **4** | Secondary participants (clinics, independent labs, pharmacies) with scoped tokens (`Section 6`) | `authorize()` remote-actor path |

Departments, the log format, identity design and the UI status vocabulary do not change at any stage.

---

## 10. Build plan (about 21 working hours; T-0 is submission time)

| When | Goal |
|------|------|
| T-24 to T-22 | Freeze ADRs, entry schema, event names, API list, fixtures. Scaffold repo and Compose. |
| T-22 to T-14 | Core: log, hash chain, signing, event bus/outbox, `authorize()`/audit. Then admission/beds, lab, pharmacy. UI shell in parallel. |
| **T-14** | **Checkpoint 1:** the referral journey runs locally end to end. |
| T-14 to T-9 | Surgery, radiology, emergency intake (if on track). Downtime labels. Encrypted backup/restore. Chain verification. |
| **T-9** | **Go/no-go for stage 1 of the upgrade path** (second node). If Checkpoint 1 is weak, harden instead. |
| T-9 to T-6 | Outage demo script, tests, polish. **Feature freeze at T-6.** |
| T-6 to T-3 | Complete `docs/SECURITY_AUDIT.md`, README, four-page solution document, video. |
| T-3 to T-1 | Clean-install check by someone who did not write the code. Submit by T-1. |

**Roles:** P1 log, chain, signing, outbox, ports, backup. P2 departments, events, `authorize()`/audit, break-glass. P3 UI, status labels, i18n/RTL, downtime sheets. P4 Compose, install script, fixtures, failure scripts, README, document, video.