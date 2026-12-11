# MVP_PLAN.md — Agent Execution Blueprint

**Target Tools:** OpenCode & Antigravity (Autonomous Coding Agents)
**Source of Truth:** `PRD.md`, `ARCHITECTURE.md`, `docs/SECURITY_AUDIT.md`
**Deadline Target:** 21-hour sprint (Feature freeze at T-6, Clean-install check at T-3)
**Scope:** Single-hospital resilient node (`Phase 1` / `Stage 0`), architected as a network-ready peer (`ADR-001` through `ADR-011`).

---

## 0. Session Handoff & Progress Tracker

> **Agent Instruction:** At the end of every session or completed milestone, mark completed items as `[x]` below and inside the corresponding phase checklist. Before starting work in a new session, read this tracker and resume from the first unchecked `[ ]` item.

- [x] **Phase 0:** Workspace Scaffold & Docker Verification (T-24 to T-22)
- [ ] **Phase 1:** Cryptographic Log, Event Bus, Auth & RBAC Core (T-22 to T-18)
- [ ] **Phase 2:** Core Clinical Journey — Admission, Lab & Referral (**Checkpoint 1**, T-18 to T-14)
- [ ] **Phase 3:** Remaining Departments, Emergency Intake & Encrypted Backup (**Go/No-Go**, T-14 to T-9)
- [ ] **Phase 4:** Frontend Web Application (`apps/web`) (T-16 to T-7)
- [ ] **Phase 5:** Automated Outage Demo Script & Documentation Freeze (T-7 to T-3)
- [ ] **Phase 6:** Clean-Install Verification Gate (T-3 to T-1)

---

## 1. Agent Operating Rules & Guardrails

1. **Read Before Writing:** Before generating any module, read `PRD.md` and `ARCHITECTURE.md` to ensure field names, event names, and API routes match the frozen specification.
2. **Zero Custom Cryptography:** Use **only** Node.js built-in `node:crypto` (`sha256`, `ed25519`, `x25519`, `aes-256-gcm`, `hkdfSync`, `randomBytes`), `argon2`, and `jose`. Never roll custom crypto primitives.
3. **Strict Monorepo Boundaries (`npm workspaces`):**
   * `packages/shared`: Pure TypeScript, Zod schemas, canonical JSON serializer, and inferred types. **No Node `fs`, `crypto`, or SQLite imports here** so `apps/web` can import it cleanly.
   * `apps/node`: Express API, SQLite (`better-sqlite3`), append-only log engine, event bus/outbox, department modules, CLI scripts.
   * `apps/web`: React + Vite + TypeScript UI with i18n (`en`, `fr`, `ar` with RTL support).
4. **Module Isolation (`ADR-001`):** Department modules (`admission`, `lab`, `pharmacy`, `radiology`, `surgery`, `emergency`) **must never import each other's internal services or DB queries**. All cross-department triggers must go through `event_queue` via `EventBus.publish()`.
5. **Audit & Security Audit Sync:** Whenever a security-critical test passes (chain tamper detection, RBAC denial, break-glass logging, encrypted backup/restore), immediately update the **Verification / Test Evidence** column in `docs/SECURITY_AUDIT.md`.
6. **Commit / Checkpoint Discipline:** After completing each Phase below, run `npm test` and `npm run build` across all workspaces, check off the completed boxes in `MVP_PLAN.md`, and do not advance to the next phase if tests fail.

---

## 2. Repository Directory Blueprint

Agents must scaffold and maintain this exact folder layout:

```
/
├── docker-compose.yml              # 1 hospital-node container + 1 mock-lab-gateway container
├── Dockerfile                      # Multi-stage Node 20 LTS build (compiles better-sqlite3)
├── package.json                    # npm workspaces: ["packages/*", "apps/*"]
├── PRD.md
├── ARCHITECTURE.md
├── MVP_PLAN.md
├── docs/
│   ├── SECURITY_AUDIT.md
│   └── SOLUTION.md                 # 4-page solution summary (generated in Phase 5)
├── packages/
│   └── shared/
│       └── src/
│           ├── index.ts
│           ├── canonical-json.ts   # Deterministic RFC-style canonical JSON (Section 5.1)
│           ├── schemas/
│           │   ├── log.ts          # LogEntry, ShareClass, EntryStatus, AccessGrant, PeerEnrolled
│           │   ├── fhir.ts         # Patient, Encounter, ServiceRequest, DiagnosticReport, etc.
│           │   ├── events.ts       # Domain event union types (Section 7.1)
│           │   └── api.ts          # Request/Response Zod DTOs
│           └── permissions.ts      # Role & Resource types + matrix constants
├── apps/
│   ├── node/
│   │   ├── src/
│   │   │   ├── index.ts            # Boot sequence (Section 8.1) & Express server
│   │   │   ├── db/
│   │   │   │   ├── client.ts       # better-sqlite3 init (WAL, synchronous=FULL, foreign_keys=ON)
│   │   │   │   ├── schema.sql      # All tables from ARCHITECTURE.md Section 5.2
│   │   │   │   └── rebuild.ts      # rebuild-projections CLI & function (FR-4)
│   │   │   ├── core/
│   │   │   │   ├── keys.ts         # Key generation/loading (/etc/hospital-node/keys/)
│   │   │   │   ├── log-store.ts    # Append-only LOCAL & SHARE chains, signing, hash verification
│   │   │   │   ├── event-bus.ts    # Durable event_queue + error boundaries + retry worker
│   │   │   │   ├── outbox.ts       # sync_outbox + ConsensusPort + PeerTransportPort stubs
│   │   │   │   ├── auth.ts         # argon2id login + jose JWT session verification
│   │   │   │   ├── authorize.ts    # Centralized authorize() + mandatory LOCAL read/write audit
│   │   │   │   └── backup.ts       # VACUUM INTO + AES-256-GCM encrypted backup/restore
│   │   │   ├── modules/
│   │   │   │   ├── admission/      # Patients, identity_links, encounters, beds, referrals
│   │   │   │   ├── lab/            # Orders, specimen tracking, 2nd-person result verification
│   │   │   │   ├── pharmacy/       # Medication requests, dispensing, stock tracking
│   │   │   │   ├── radiology/      # Imaging requests & reports
│   │   │   │   ├── surgery/        # Procedure scheduling, readiness, post-op handover
│   │   │   │   ├── emergency/      # 3-field unknown patient intake & linking (FR-30, FR-31)
│   │   │   │   └── admin/          # Health flags, module toggle, audit view, break-glass queue
│   │   │   └── seed/
│   │   │       └── fixtures.ts     # Synthetic Algerian hospital dataset (staff, beds, patients)
│   │   └── tests/                  # Vitest integration & security test suites
│   ├── mock-lab-gateway/
│   │   └── src/index.ts            # Lightweight HTTP/poll mock service (stoppable for outage demo)
│   └── web/
│       └── src/
│           ├── i18n/               # en.json, fr.json, ar.json (with RTL dir="rtl" toggle)
│           ├── components/         # StatusBadge (LOCAL/PENDING/CONFIRMED/DISPUTED), ModuleHealthBar
│           ├── pages/              # Role-scoped views: Admission, Lab, Pharmacy, Radiology, Surgery, Referral, Admin, DowntimePrint
│           └── App.tsx
└── scripts/
    ├── demo-outage.sh              # Automated reproducible outage & crash recovery demo (Section 11)
    └── verify-clean-install.sh     # Automated clean-install check
```

---

## 3. Phased Execution Plan & Checklists

### Phase 0: Workspace Scaffold & Docker Verification (T-24 to T-22)

**Goal:** Establish the monorepo, TypeScript strict config, and verify `better-sqlite3` compiles cleanly inside Docker.

- [x] **0.1 Monorepo & TypeScript Config:** Initialize root `package.json` with workspaces (`packages/shared`, `apps/node`, `apps/web`, `apps/mock-lab-gateway`) and `tsconfig.base.json` (`"strict": true`, `"target": "ES2022"`).
- [x] **0.2 Docker & Compose:** Create multi-stage `Dockerfile` (`node:20-bookworm-slim` with `python3 make g++` for `better-sqlite3`) and `docker-compose.yml` defining `hospital-node` and `mock-lab-gateway` with persistent volumes for `/var/lib/hospital-node` and `/etc/hospital-node/keys`.
- [x] **0.3 Canonical JSON Serializer:** Build `packages/shared/src/canonical-json.ts` implementing deterministic key sorting, `undefined` omission, `-0` normalization, and NFC string normalization (`ARCHITECTURE.md` Section 5.1).
- [x] **0.4 Shared Zod Schemas & Permissions:** Define Zod schemas in `packages/shared/src/schemas/` (`log.ts`, `fhir.ts`, `events.ts`, `api.ts`) and role/resource constants in `packages/shared/src/permissions.ts`.
- [x] **Gate 0.A (Docker Build):** `docker compose build` succeeds with zero native module errors.
- [x] **Gate 0.B (Canonical Test):** Vitest unit test in `packages/shared` confirms identical canonical JSON output regardless of object key insertion order.

### Phase 1: Cryptographic Log, Event Bus, Auth & RBAC Core (T-22 to T-18)

**Goal:** Build the tamper-evident dual-chain ledger, durable queues, and centralized `authorize()` engine before any clinical UI or department logic.

- [ ] **1.1 SQLite Client & Schema (`apps/node/src/db/client.ts`, `schema.sql`):** Implement all tables from `ARCHITECTURE.md` Section 5.2 (`log_entries`, `entry_status`, `entry_payloads`, `replica_store`, `peer_registry`, `access_grants`, `event_queue`, `sync_outbox`, `patients`, `identity_links`, `encounters`, `beds`, `orders`, `results`, `stock`, `schedules`, `users`, `care_relationships`) with `PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;`.
- [ ] **1.2 Key Custody (`apps/node/src/core/keys.ts`):** Generate or load `node_signing_key` (Ed25519), `node_encryption_key` (X25519), and `patient_local_salt` (32 bytes) in `KEYS_DIR` (`/etc/hospital-node/keys` or `./.dev-keys` locally) with `0600` file permissions.
- [ ] **1.3 Dual-Chain Append-Only Log (`apps/node/src/core/log-store.ts`):** Implement `appendEntry()` (salted `payload_hash`, atomic `IMMEDIATE` transaction for `seq`, `prev_hash`, `hash`, Ed25519 `signature`, `entry_payloads`, `entry_status = LOCAL`) and `verifyChains()` walking `LOCAL` and `SHARE` from `seq = 1` to `MAX(seq)`.
- [ ] **1.4 Durable Event Bus & Outbox (`apps/node/src/core/event-bus.ts`, `outbox.ts`):** Implement `event_queue` with `idempotency_key`, per-module health flags (`enabled: boolean`), error boundaries (`try/catch` per handler), exponential backoff retries, crash recovery (`PROCESSING` $\rightarrow$ `PENDING` on boot), `ConsensusPort` (`LocalConsensus`), `PeerTransportPort` (`NoopPeerTransport`), and `sync_outbox`.
- [ ] **1.5 Auth, `authorize()` & Audit (`apps/node/src/core/auth.ts`, `authorize.ts`):** Implement `POST /api/v1/auth/login` (`argon2` + `jose` JWT), centralized `authorize(actor, action, resource, context)` logging every `ALLOW` and `DENY` to `LOCAL` (`FR-92`, `FR-94`), and `POST /api/v1/break-glass` (`FR-93`).
- [ ] **Gate 1.A (Tamper Detection):** Vitest confirms modifying 1 byte of `payload_json` or `author_id` in SQLite is caught by `verifyChains()` with the exact broken `seq` (update `docs/SECURITY_AUDIT.md`).
- [ ] **Gate 1.B (RBAC & Audit):** Vitest confirms unauthorized role access returns `403 Forbidden` and appends a `DENY` entry to the `LOCAL` chain (update `docs/SECURITY_AUDIT.md`).
- [ ] **Gate 1.C (Idempotency):** Vitest confirms duplicate event delivery with the same `idempotency_key` executes the handler once.

### Phase 2: Core Clinical Journey — Admission, Lab & Referral (T-18 to T-14)

**Goal:** Reach **Checkpoint 1**: the end-to-end referral with verified lab result runs locally with full audit trails.

- [ ] **2.1 Synthetic Fixtures (`apps/node/src/seed/fixtures.ts`):** Seed users for all roles (`clerk1`, `triage1`, `doctor1`, `labtech1`, `labtech2`, `pharma1`, `radio1`, `surgery1`, `admin1`), 12 beds across 3 wards, initial pharmacy stock, and 5 synthetic Algerian patients (with and without national IDs).
- [ ] **2.2 Admission, Beds & Referrals (`apps/node/src/modules/admission/`):**
  - `POST /api/v1/patients` & `GET /api/v1/patients` (`mrn`, random `patient_id`, local-only HMAC `patient_key`, read audit).
  - `POST /api/v1/identity-links/:id/resolve` (`suspected` / `disputed` resolution without auto-merge, `FR-81`).
  - `POST /api/v1/encounters` & `PATCH /api/v1/beds/:id` (emit `EncounterAdmitted`, `BedAssigned`).
  - `POST /api/v1/referrals` (verify referenced lab result is verified, append `Referral` with `share_class = SHAREABLE` to `SHARE` chain with `status = LOCAL`, enqueue in `sync_outbox`, generate printable transfer summary).
- [ ] **2.3 Laboratory & Mock Gateway (`apps/node/src/modules/lab/`, `apps/mock-lab-gateway/`):** Consume `LabOrderRequested`, queue as `awaiting_lab` when lab module/gateway is down (`FR-13`), implement `POST /api/v1/lab/results` and 2nd-person `POST /api/v1/lab/results/:id/verify` (`verifierId !== authorId`, `FR-41`), and build standalone `mock-lab-gateway`.
- [ ] **2.4 Rebuild Projections CLI (`apps/node/src/db/rebuild.ts`):** Implement `npm run rebuild-projections --workspace=apps/node` to truncate projection tables and replay `log_entries` from `seq = 1`.
- [ ] **Gate 2.A (Checkpoint 1 End-to-End Test):** Automated integration test completes Register $\rightarrow$ Admit $\rightarrow$ Assign Bed $\rightarrow$ Order Lab $\rightarrow$ Submit Result $\rightarrow$ 2nd-Tech Verify $\rightarrow$ Create `SHAREABLE` Referral Packet $\rightarrow$ `verifyChains()` $\rightarrow$ `rebuild-projections` with identical DB state.

### Phase 3: Remaining Departments, Emergency Intake & Encrypted Backup (T-14 to T-9)

**Goal:** Complete thin operational workflows for Pharmacy, Radiology, Surgery, Emergency Intake, and verified encrypted Backup/Restore.

- [ ] **3.1 Pharmacy Module (`apps/node/src/modules/pharmacy/`):** Implement `POST /api/v1/pharmacy/requests` and `POST /api/v1/pharmacy/dispense` (decrements `stock`, prevents negative stock, appends `MedicationDispensed`).
- [ ] **3.2 Radiology Module (`apps/node/src/modules/radiology/`):** Implement `POST /api/v1/radiology/orders` and `POST /api/v1/radiology/reports` (attaches `ImagingStudy` summary).
- [ ] **3.3 Surgery Module (`apps/node/src/modules/surgery/`):** Implement `POST /api/v1/surgery/schedules` and `POST /api/v1/surgery/handover` (OR readiness checklist + post-op handover).
- [ ] **3.4 Emergency Intake Module (`apps/node/src/modules/emergency/`):** Implement 3-field unknown patient intake (`sex`, `approxAgeOrNotes`, `triageLevel` $\rightarrow$ `is_temporary = true`) and audited post-stabilization identity linking (`FR-30`, `FR-31`).
- [ ] **3.5 Admin Health & Module Toggle (`apps/node/src/modules/admin/`):** Implement `GET /api/v1/system/health`, `POST /api/v1/admin/modules/:name/toggle` (`FR-13`), and `GET /api/v1/admin/audit` (including break-glass review queue).
- [ ] **3.6 Encrypted Backup & Restore (`apps/node/src/core/backup.ts`):** Implement `VACUUM INTO` atomic snapshot + `argon2id` + `AES-256-GCM` binary envelope (`POST /api/v1/admin/backup`) and CLI `npm run restore-backup` (decrypt $\rightarrow$ `verifyChains()` $\rightarrow$ `rebuild-projections`).
- [ ] **Gate 3.A (Backup & Restore Drill):** Create encrypted backup, delete live SQLite DB, restore with offline passphrase, and assert `verifyChains()` + `rebuild-projections` succeed (update `docs/SECURITY_AUDIT.md`).
- [ ] **Gate 3.B (T-9 Go/No-Go Decision):** Assess remaining time at T-9; decide whether to add optional `hospital-node-b` loopback exchange (`FR-103`) or proceed straight to UI polish and hardening.

### Phase 4: Frontend Web Application (`apps/web`) (T-16 to T-7, parallelizable)

**Goal:** Build a clean, role-scoped, multilingual (EN / FR / AR RTL) hospital UI over the REST API.

- [ ] **4.1 Shell, Auth & i18n (`en.json`, `fr.json`, `ar.json`):** Build login screen with synthetic demo quick-fill accounts, language switcher setting `document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'`, and top status bar showing active role, `org_id`, hash-chain health badge, and department health indicators (`FR-16`).
- [ ] **4.2 Shared Clinical Components:** Build `StatusBadge` (`LOCAL`, `PENDING`, `CONFIRMED`, `DISPUTED`, `POSSIBLY STALE`), `IdentityLinkBanner` (with review modal for `suspected`/`disputed`), and `BreakGlassModal` (emergency reason prompt + active override banner).
- [ ] **4.3 Admission, Beds & Referral Views:** Build patient search/registration, bed board grid (`free`/`occupied`/`cleaning`/`blocked`), encounter admission, referral packet builder, and printable transfer summary.
- [ ] **4.4 Clinical Department Views:** Build role-scoped workspaces for Emergency Intake (3-field form), Laboratory (order queue, specimen stepper, result entry, 2nd-person verify), Pharmacy (requests & stock dispensing), Radiology (imaging requests & reports), and Surgery (schedules & post-op handover).
- [ ] **4.5 Admin Console & Printable Downtime Sheets:** Build Admin view (module toggles, audit log, break-glass queue, chain verification, backup trigger) and `@media print` `/downtime-sheets` route (`FR-17`) plus "Back-Enter Late Record" toggle (`entered_late = true`, `FR-18`).
- [ ] **Gate 4.A (Frontend Build & Smoke Check):** `npm run build --workspace=apps/web` compiles cleanly with zero TypeScript errors and renders EN, FR, and AR (RTL) layouts properly.

### Phase 5: Automated Outage Demo Script & Documentation Freeze (T-7 to T-3)

**Goal:** Produce reproducible demo automation, finalize `docs/SECURITY_AUDIT.md`, and write `README.md` + `docs/SOLUTION.md`.

- [ ] **5.1 Automated Outage Demo Script (`scripts/demo-outage.sh`):** Automate all 6 required scenes (`PRD.md` Section 11: normal referral journey, lab gateway outage while other depts run, `SIGKILL` node crash & `< 60s` boot chain verification, queue drain with 0 duplicates, `403` RBAC denial + break-glass audit, and `SHARE` chain seam inspection) with structured timing output.
- [ ] **5.2 Complete `docs/SECURITY_AUDIT.md`:** Replace all `*TODO*` entries in `docs/SECURITY_AUDIT.md` with actual Vitest test names, CLI verification outputs, and measured recovery timings.
- [ ] **5.3 Write `README.md`:** Document prerequisites, 1-command `docker compose up`, synthetic fixture credentials, step-by-step demo walkthrough, backup/restore commands, peer enrollment overview, open-source licenses/credits, and troubleshooting.
- [ ] **5.4 Write `docs/SOLUTION.md` ($\le 4$ pages):** Write the 5 required sections in order: 1. Problem scoping, 2. Existing solutions, 3. What is new, 4. Impact, 5. Let's launch (`PRD.md` Section 16).
- [ ] **Gate 5.A (Demo Script Execution):** `./scripts/demo-outage.sh` runs end-to-end against Docker Compose and exits with code `0`.

### Phase 6: Clean-Install Verification Gate (T-3 to T-1)

**Goal:** Guarantee any judge can clone the repo and run everything from scratch without undocumented steps.

- [ ] **6.1 Fresh Clone Test:** Clone repository into an empty temporary directory (`git clone ... /tmp/clean-check && cd /tmp/clean-check`).
- [ ] **6.2 README-Only Boot:** Follow **only** `README.md` instructions (`docker compose up -d --build`) and verify services start cleanly.
- [ ] **6.3 Automated Demo & Recovery Check:** Run `./scripts/demo-outage.sh` and confirm exit code `0` and node restart-to-service time `< 60s`.
- [ ] **6.4 Backup & Restore Verification:** Execute backup creation, wipe SQLite DB, restore backup with offline passphrase, and verify `verifyChains()` + `rebuild-projections`.
- [ ] **6.5 Privacy & Hygiene Audit:** Confirm zero real patient data, private keys, or hardcoded secrets exist anywhere in the repository or git history.