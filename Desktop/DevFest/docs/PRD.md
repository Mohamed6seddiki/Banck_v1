# PRD: Resilient Hospital Infrastructure for Algeria

**Event:** DevFest Algiers 2026 (GDG Algiers), Healthcare Technology & Distributed Systems track
**Team:** 4 members
**Deadline:** Saturday, 12:00 (target submission: one hour earlier)
**Companion documents:** [ARCHITECTURE.md](./ARCHITECTURE.md), [docs/SECURITY_AUDIT.md](./docs/SECURITY_AUDIT.md)
**Status:** Frozen for implementation

---

## 1. Summary

We are building a standalone hospital system for one representative Algerian hospital. It covers admission and bed management, emergency intake, laboratory, pharmacy, radiology and surgery. It keeps essential work running when a department, an outside service or the internet is unavailable, and it records every clinical fact in a tamper-evident, versioned log.

The system is designed from the first commit to become one peer in a network of hospitals, but this phase delivers a single resilient hospital. Peer consensus and cross-hospital replication are specified in ADR-010 and ADR-011 and delivered as far as time allows (see section 5).

---

## 2. Problem

### 2.1 Context
The challenge asks for a hospital system that keeps working in a crisis and can later share patient information with other hospitals without a central authority.

### 2.2 Problem statement
When a department, a dependency or the whole network fails, hospital work slows or stops, and information becomes unreliable. Staff fall back on paper, results get lost or duplicated, and nobody knows which version of a record to trust.

### 2.3 Handoff we focus on
**A referral from one hospital to another, including the lab result needed for the transfer.** Inside the single hospital, this appears as the handoff from admission to lab to the receiving ward or desk, and as the outgoing referral packet.

### 2.4 Assumptions about the current situation
These are assumptions, not findings. A pilot must verify each one.

| # | Assumption | How a pilot would verify it |
|---|-----------|------------------------------|
| A1 | Many departments work with paper, phone calls or disconnected tools for handoffs. | Shadow staff in admission, lab and pharmacy for a shift |
| A2 | Power cuts and connectivity loss happen often enough that downtime procedures matter. | Review incident logs and interview the IT or maintenance lead |
| A3 | Staff speak Arabic and French at work, with varying digital literacy. | Language and training survey |
| A4 | The hospital has a local network and at least one machine that can run the node. | Site survey |
| A5 | Patient identity is sometimes uncertain (emergency, missing documents, spelling variants). | Review registration records |

---

## 3. Users and roles

| Role | Needs | Key tasks |
|------|-------|-----------|
| **Admission clerk** | Register patients fast, find existing records, assign beds | Register, admit, transfer, discharge, schedule, resolve identity links |
| **Emergency triage nurse** | Register unknown or unconscious patients immediately | Emergency intake, temporary ID, initial ED protocol orders, handover |
| **Physician** | See orders, results and status without chasing | Order tests, read results, request referral, request meds, invoke break-glass |
| **Lab technician** | Receive orders, track specimens, release verified results | Track specimen, enter result, 2nd-person verify, release |
| **Pharmacist** | See requests, track stock and dispensing | Dispense, update stock, show fulfilment status |
| **Radiology staff** | Receive requests, schedule, publish reports | Schedule exam, update status, attach report |
| **Surgery coordinator / OR nurse** | Schedule, check readiness, hand over to post-op | Schedule, readiness checklist, handover |
| **Hospital administrator** | Manage users, review audit, run backups | Roles, audit review, break-glass review, backup/restore, peer enrollment |
| **Patient (indirect)** | Dignity, confidentiality, correct care | Not a direct user in this phase |

Secondary participants (clinics, independent labs, pharmacies) are **out of scope for this phase**, though the authorization matrix (`ARCHITECTURE.md`, Section 6) defines their scoped-token access rules for Stage 4.

---

## 4. Goals and success measures

### 4.1 Product goals
1. One hospital runs its core operations reliably and independently.
2. Essential work continues during a department or dependency failure, with nothing lost or duplicated.
3. Every shared-eligible fact has an author, organization, version and tamper-evident history.
4. The system can be upgraded to join a peer network without redesigning data or departments.

### 4.2 Measures (targets are hypotheses for the demo and a pilot)

| Measure | Baseline | Target | How measured |
|---------|----------|--------|--------------|
| Departments still usable when lab is down | Unknown (paper or stalled) | 100% of non-lab workflows | Outage demo script |
| Lost or duplicated entries after recovery | Unknown | 0 | Automated check after queue drain |
| Time from node restart to full service | n/a | Under 60 seconds in demo | Demo timer |
| Time to detect tampering of a stored entry | n/a | Detected at next verification run | Chain verification test |
| Staff able to complete the referral journey after short training | Unknown | To be measured in pilot | Task-completion observation |
| Unauthorized access attempts denied and logged | n/a | 100% | Authorization tests |

Baselines are unknown because no field data has been collected. The solution document states this honestly.

---

## 5. Scope

### 5.1 Must have
- Single-hospital node running offline with no external dependency.
- Five core department modules in full operational loop: **admission and beds, laboratory, pharmacy, radiology, surgery**, each usable for its core workflow.
- Append-only, signed log as the source of truth, split into a `LOCAL` chain and a `SHARE` chain, with rebuildable projections.
- Outbox and event queue so work for an unavailable department waits and drains safely.
- Local authentication, centralized role/department/relationship authorization (`authorize()`), audit of reads and writes, break-glass access.
- Referral workflow with verified lab result attached, producing a referral packet with `share_class = SHAREABLE` and initial `status = LOCAL`.
- Status labels in the UI: `LOCAL`, `PENDING`, `CONFIRMED`, `DISPUTED`, plus "possibly stale" indicators.
- Outage and recovery demo (reproducible script).
- Encrypted backup and verified restore, plus printable downtime sheets.
- Privacy and security audit table (`docs/SECURITY_AUDIT.md`).
- README, four-page solution document, three to five minute video.

### 5.2 Should have
- **Emergency intake module:** rapid 3-field registration of an unknown/unconscious patient with a temporary ID and audited post-stabilization linking (`FR-30`, `FR-31`).
- Second node instance running the same code, with a minimal publish and acknowledge exchange of `SHAREABLE` entries (proves the interfaces).
- Disputed-identity workflow example.
- Arabic (RTL), French and English UI (English and French complete first; Arabic RTL enabled via `dir="rtl"` and locale files).
- Identity envelope exchange and receiver-side matching between two nodes (needs the second node).

### 5.3 Could have
- etcd/Raft adapter committing a small record per shared update (`ADR-010`).
- Encrypted replicas on peers with per-organization key wrapping (`ADR-009`).
- Secondary participant (clinic or lab) with a limited API.
- Real DICOM handling.

### 5.4 Won't have (this phase)
- Real blockchain, national ID integration, insurance or billing integration, mobile app, certified FHIR server, real device integration.

### 5.5 Scope control
The go/no-go for the second node happens at T-9 (nine hours before submission). Features freeze at T-6. After the freeze only bug fixes, docs and the video are allowed.

---

## 6. User journeys & clinical edge cases

### 6.1 Primary journey: referral with lab result

1. Admission clerk registers or finds the patient. The system shows the identity link status.
2. Physician admits the patient and orders a lab test.
3. Lab technician receives the order, tracks the specimen, enters the result, a second authorized person verifies, and the result is released to the requesting team.
4. Physician requests a transfer. The system builds a referral packet containing the patient summary, the verified lab result, and the requesting author and organization.
5. The packet is stored as a `SHAREABLE` log entry (`share_class = SHAREABLE`) with initial `status = LOCAL` (or `PENDING` when connected to a peer consensus cluster).
6. Admission desk records the transfer, frees or updates the bed, and notes the handover.
7. Everything above appears in the `LOCAL` audit trail.

### 6.2 Outage journey: lab dependency down

1. The mock lab gateway is stopped.
2. Admission, pharmacy, surgery and radiology continue normally.
3. New lab orders are accepted and shown as "awaiting lab".
4. The node process is killed and restarted. Both hash chains are verified at boot, and no data is lost.
5. The lab returns. Queued orders drain idempotently (exactly once).
6. Audit history shows the outage period and the delayed processing.

### 6.3 Emergency journey (should have)
1. Triage nurse registers an unknown patient with a temporary ID in 3 fields.
2. Care continues immediately, with orders and bed assignment.
3. Later an authorized user links the temporary record to a confirmed identity. Conflicts become `DISPUTED`, never auto-merged.

### 6.4 Total failure journey
1. The node is unavailable. Staff use printable downtime sheets (`FR-17`).
2. After restore, entries are back-entered with `original_occurred_at` and flagged `entered_late = true` (`FR-18`).

### 6.5 Clinical & operational edge cases

| Edge Case | System Behavior |
|-----------|-----------------|
| **Lab order cancelled after specimen collection** | Physician proposes a superseding `ServiceRequest` entry with `status = cancelled` and a mandatory cancellation reason; lab queue updates immediately. |
| **Hemolyzed / rejected specimen** | Lab technician records a `SpecimenRejected` event; ordering physician receives a high-priority alert and a linked re-order is generated. |
| **Referral created while network is offline** | Referral entry stays `PENDING` in `sync_outbox`; system generates a printable/exportable physical transfer summary with QR/entry ID so ambulance transport is not delayed. |
| **Conflicting edits across partitioned hospitals** | Both entries are preserved in the `SHARE` chain; the later commit is flagged `DISPUTED` in `entry_status` until a clinician issues a superseding resolution entry (`ADR-010`). |

---

## 7. Functional requirements

Priority: **M** must, **S** should, **C** could.

### 7.1 Platform and data

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-1 | All clinical facts are stored as append-only log entries with `entry_id`, `org_id`, `patient_id`, `type`, `payload`, `payload_hash`, `version`, `supersedes`, `author_id`, `created_at`, `chain_id`, `seq`, `prev_hash`, `hash`, `signature`, `share_class`. Entry `status` is kept in a separate mutable table. Cross-hospital ordering relies on consensus commit index (`ADR-010`), never `created_at`. | M |
| FR-2 | Corrections create a new entry that supersedes the earlier one (`supersedes = prev_entry_id`). Entries are never edited or deleted. | M |
| FR-3 | The node verifies each hash chain (`LOCAL` and `SHARE`) at startup and on demand, halting writes and reporting the exact broken `seq` if tampering is detected. | M |
| FR-4 | Projection tables can be rebuilt deterministically from the log with one CLI command (`rebuild-projections`). | M |
| FR-5 | All IDs are globally unique (ULID/UUIDv4) and carry the originating organization (`org_id`). | M |
| FR-6 | Payloads use FHIR R4-shaped JSON validated by Zod schemas. | M |
| FR-7 | Every record has a share class: `LOCAL_ONLY`, `SHAREABLE` or `SHARED`. | M |
| FR-8 | Entries go into one of two hash chains: `LOCAL` (audit and `LOCAL_ONLY` entries) or `SHARE` (`SHAREABLE` and `SHARED` entries). `prev_hash` links to the previous entry in the same chain. | M |
| FR-9 | The entry hash covers all immutable fields and `payload_hash`, using deterministic canonical JSON (`ARCHITECTURE.md`, Section 5.1). It does not cover `hash`, `signature` or `status`. | M |

### 7.2 Events and resilience

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-10 | Departments communicate only through durable events. No direct calls between department internals. | M |
| FR-11 | Each department has a durable queue (`event_queue`). Events for an unavailable department persist and are processed on return. | M |
| FR-12 | Event handling is idempotent (via `idempotency_key`), so repeated delivery causes no duplicates. | M |
| FR-13 | A department can be disabled from an admin control and from the demo script without stopping the others. | M |
| FR-14 | A module crash is contained by an error boundary and does not stop the process. | M |
| FR-15 | The process restarts automatically (via Docker `restart: unless-stopped`) and resumes queued work. | M |
| FR-16 | The UI shows which departments are available and which orders are waiting. | M |
| FR-17 | Printable downtime sheets exist for admission, lab, pharmacy and bed status, capturing `mrn`/Temp ID, `original_occurred_at`, clinician ID, action details, and `back_entered_by`. | M |
| FR-18 | Entries created after an outage from paper preserve `original_occurred_at` and are flagged `entered_late = true`. | S |

### 7.3 Departments

**Admission and beds**

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-20 | Search or register a patient, showing identity link status (`confirmed`, `suspected`, `disputed`). | M |
| FR-21 | Record an admission and hand the encounter to a responsible care team. | M |
| FR-22 | Track bed status (free, occupied, cleaning, blocked), transfers and discharge. | M |
| FR-23 | Schedule visits and procedures. | M |
| FR-24 | Create an outgoing referral packet (`share_class = SHAREABLE`) with an attached verified lab result. | M |

**Emergency intake**

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-30 | Register an unknown patient with a temporary ID in 3 fields (sex, approximate age/notes, triage level). | S |
| FR-31 | Link a temporary record to a confirmed identity through an authorized, audited step. | S |

**Laboratory**

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-40 | Receive test orders, track specimen status (`ordered`, `collected`, `in_progress`, `rejected`, `completed`). | M |
| FR-41 | Enter results, require verification by a second authorized person, then release to the requesting team. | M |
| FR-42 | Show order status to authorized care staff. | M |

**Pharmacy**

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-50 | Receive medication requests, track stock and dispensing. | M |
| FR-51 | Show fulfilment status to authorized care staff. | M |

**Radiology**

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-60 | Receive imaging requests, schedule exams, track status. | M |
| FR-61 | Attach a report or imaging summary visible to authorized staff. | M |

**Surgery**

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-70 | Schedule procedures and track room availability and readiness. | M |
| FR-71 | Record the handover to postoperative care. | M |

### 7.4 Identity

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-80 | Each patient has a local `mrn`, a random `patient_id` (UUIDv4 + `org_id`, derived from no personal data) and, when a national ID exists, a local-only `patient_key` (HMAC-SHA256 of national ID and date of birth with a node-local salt). | M |
| FR-81 | Identity links record the origin organization and origin `patient_id`, and have a status: `confirmed`, `suspected`, `disputed`. Records are never auto-merged. | M |
| FR-82 | Suspected duplicates are surfaced to an authorized user for review. | S |
| FR-83 | `patient_key` is never written to the log and never sent to a peer. Shared entries identify the patient by (`org_id`, `patient_id`). No network-wide identity secret exists. | M |
| FR-84 | Identifiers needed for matching leave the hospital only inside an identity envelope encrypted to the receiving organization's X25519 public key (from `peer_registry`, `ADR-011`), not in the shared log. | S |
| FR-85 | The receiving node matches the envelope against its own patients using its own `patient_key`: strong or fuzzy match creates a `suspected` link, no match creates a new patient with `confirmed` link, conflicting data creates a `disputed` link. Entries for `suspected` or `disputed` links are held and labelled. | S |

### 7.5 Security and audit

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-90 | Local login with `argon2` password hashes and signed session tokens. No external identity provider. | M |
| FR-91 | A single `authorize(actor, action, resource, context)` function enforces the permissions matrix (`ARCHITECTURE.md`, Section 6) across role, department and care-relationship checks on every request. | M |
| FR-92 | Every read and write of patient data is audited in the `LOCAL` chain. | M |
| FR-93 | Break-glass access requires a reason, is clearly flagged, and appears in a review queue for the Hospital Administrator. | M |
| FR-94 | Unauthorized requests are denied and logged in the `LOCAL` chain. | M |
| FR-95 | Backups use atomic SQLite snapshots encrypted with AES-256-GCM using an offline recovery key (`ADR-011`). Restore is documented and tested. | M |
| FR-96 | Entries are signed with the node's Ed25519 key, generated at install and tracked via key history (`ADR-011`). | M |

### 7.6 Network seams

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-100 | `ConsensusPort` and `PeerTransportPort` interfaces exist. The default is `LocalConsensus`, which commits locally with `status = LOCAL`. | M |
| FR-101 | A `sync_outbox` with idempotency keys exists and is exercised by tests. | M |
| FR-102 | The UI renders `LOCAL`, `PENDING`, `CONFIRMED`, `DISPUTED` and "possibly stale". | M |
| FR-103 | A second node instance can receive and acknowledge a `SHAREABLE` entry. | S |
| FR-104 | An etcd/Raft adapter commits a small record per shared update (metadata and `payload_hash`, never the body), and a majority of voting hospitals decides finality (`ADR-010`). | C |
| FR-105 | The encrypted body is pushed to each authorized recipient and replicated as ciphertext to at least one other peer, with the data key wrapped per authorized organization (`ADR-009`). | C |
| FR-106 | `AccessGrant`, `PeerEnrolled`, `PeerKeyRotated`, and `PeerRevoked` entry types are defined in the schema (`ADR-009`, `ADR-011`). Adding a recipient later requires an agreed grant before the data key is re-wrapped for that organization. | S |
| FR-107 | A recipient decrypts a received body, recomputes `payload_hash` and compares it with the agreed entry. A mismatch is rejected, logged, and marked `DISPUTED`. | S |
| FR-108 | `payload_hash` covers the canonical payload plus a random per-entry salt. Bodies are stored in `entry_payloads`, outside the chain, so they can be replicated or erased without breaking verification. | M |

### 7.7 Interface and language

| ID | Requirement | Pri |
|----|-------------|-----|
| FR-110 | UI available in Arabic (right-to-left), French and English. | S |
| FR-111 | Role-based screens show each user only what they need. | M |
| FR-112 | Works on commodity browsers over the local network. | M |

---

## 8. Non-functional requirements

| ID | Category | Requirement |
|----|----------|-------------|
| NFR-1 | Autonomy | Runs with no internet, cloud service or external identity provider. |
| NFR-2 | Hardware | Runs on an entry-level single machine: **minimum 2 vCPU, 4 GB RAM, 20 GB SSD** (e.g., mini-PC or refurbished workstation) paired with a 30-minute UPS for graceful shutdown. Actual usage is measured and documented. |
| NFR-3 | Durability | A process crash or power loss does not lose acknowledged writes (`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;`). |
| NFR-4 | Recovery | Restart to service in under 60 seconds in the demo. |
| NFR-5 | Integrity | Tampering with a stored entry is detected by chain verification at boot and on demand. |
| NFR-6 | Privacy | Minimum disclosure: shared entries never contain patient identifiers. Identifiers travel only in an envelope encrypted to the receiving hospital. No patient data in AI tools. |
| NFR-7 | Open source | Dependencies are open source, with licenses and credits listed. |
| NFR-8 | Portability | Site-specific items (departments, roles, languages, bed layout) are configuration, not code. |
| NFR-9 | Usability | The primary journey is completable by a new user with a short guided walkthrough. |
| NFR-10 | Reproducibility | A reviewer can install and reproduce the demo by following only the README. |

---

## 9. Data and privacy requirements

- Demo data is **synthetic only**. Fixtures are included in the repository.
- The audit (`docs/SECURITY_AUDIT.md`) lists, for each component and data flow: information touched, who can access it and why, main risks, controls, how controls were tested, and remaining risk.
- Legal context is Algerian Law 18-07 on personal data protection. The team does not claim legal compliance without formal legal review.
- Residual risks are stated honestly (e.g., unencrypted live SQLite file on disk in Phase 1; lack of technical post-delivery revocation once a recipient decrypts a body).
- There is no network-wide identity secret. Each hospital keeps its own local salt, and patient identifiers reach a peer only inside an envelope encrypted to that peer.

---

## 10. Technical constraints

Stack (details in `ARCHITECTURE.md`, ADR-008): Node.js 20 LTS, TypeScript (strict), Express, Zod, SQLite via `better-sqlite3`, Node `crypto`, `argon2`, React + Vite, Vitest, Docker Compose, npm workspaces.

Rules: no custom cryptography, one container for the node plus a mock external service, no required external service.

---

## 11. Demo requirements

The demo must be reproducible from a script with synthetic data.

| Scene | What it must show |
|-------|-------------------|
| Normal operation | Register, admit, order lab, release verified result, referral packet (`SHAREABLE`, status `LOCAL`), bed update, audit trail |
| Dependency outage | Lab gateway stopped, other departments working, lab orders queued |
| Crash recovery | Node killed and restarted, chains verified at boot, no loss |
| Recovery | Queue drains with no duplicates, audit shows the outage |
| Access control | An unauthorized request is denied and logged; break-glass flow flagged |
| Network seam | An entry labelled `LOCAL` and a clear explanation of the consensus/encryption upgrade path (plus the second node if built) |

For each run, record: the failure simulated, what stayed available, what was held, and the recovery time.

---

## 12. Deliverables and acceptance criteria

| Deliverable | Acceptance criteria |
|-------------|---------------------|
| **Repository** | README with prerequisites, install, configuration, synthetic fixtures, normal operation, outage and recovery steps, backup and restore, troubleshooting; architecture diagram; `docs/SECURITY_AUDIT.md`; dependencies, credits, license |
| **Solution document (max 4 pages)** | Five sections in order: Problem scoping, Existing solutions, What is new, Impact, Let's launch. Every teammate has read it and can explain every claim. |
| **Video (3 to 5 minutes)** | Problem, existing approaches, the referral journey, an outage, impact and first launch step. Clear audio, subtitles, synthetic examples. |
| **Clean-install check** | Someone who did not write the code follows only the README, installs, runs the journey, and repeats the outage and recovery successfully. |

---

## 13. Milestones (about 21 working hours; T-0 is submission time)

| When | Milestone |
|------|-----------|
| T-24 to T-22 | Freeze architecture, schema, event names, API list, fixtures. Scaffold repo and Compose. |
| T-22 to T-14 | Log, chain, signing, event bus and outbox, auth, RBAC and audit. Admission, lab and pharmacy. UI shell. |
| **T-14** | **Checkpoint 1:** referral journey runs locally end to end. |
| T-14 to T-9 | Surgery, radiology, emergency intake (if on track), downtime labels, backup and restore, chain verification. |
| **T-9** | **Go/no-go** for the second node. |
| T-9 to T-6 | Outage demo script, tests, polish. |
| **T-6** | **Feature freeze.** |
| T-6 to T-3 | Security audit completion, README, solution document, video. |
| T-3 to T-1 | Clean-install check, blocker fixes only. |
| **T-1** | Submit. |

### Roles
- **P1:** log, chain, signing, outbox, ports, backup and restore.
- **P2:** departments, events, authorization, audit, break-glass.
- **P3:** UI, status labels, i18n and RTL, downtime sheets.
- **P4:** Compose, install script, fixtures, failure scripts, README, document, video.

---

## 14. Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Weak distributed-architecture score without peers | Lose part of 25% | Go/no-go for second node; thorough written consensus/registry ADRs (`ADR-010`, `ADR-011`) and honest limits |
| Departments grow too deep | Core features slip | Thin status-flow modules; depth only on lab and referral |
| Event log takes too long | Everything downstream slips | Build it first (first six hours) |
| `better-sqlite3` native build fails in Docker | Install blocked | Test in the first hours; pin Node 20 LTS image |
| Security audit left to the end | Incomplete mandatory item | Starter table created now (`docs/SECURITY_AUDIT.md`); fill verification column per PR |
| No crypto specialist | Weak crypto use | Standard Node `crypto` primitives only; honest residual-risk wording |
| Clean install fails late | Reviewers cannot run it | Mandatory clean-install check at T-3 |
| Team exhaustion | Mistakes near deadline | Staggered sleep shifts; feature freeze at T-6 |
| Wrong patient match at a receiving hospital | Clinical error, privacy breach | Links stay `suspected` until an authorized person confirms; never auto-merge; held entries are labelled |

---

## 15. Resolved decisions (formerly open questions)

1. **Stack:** Confirmed Node.js 20 LTS + TypeScript strict + SQLite (`better-sqlite3`) + React/Vite (`ARCHITECTURE.md`, ADR-008).
2. **Fault model:** Confirmed **Crash-Fault Tolerant (Raft) + Ed25519 signed entries** across voting hospital nodes (`ARCHITECTURE.md`, ADR-010).
3. **Shared record payload structure:** Closed—agreed record holds metadata and salted `payload_hash` only; full body travels encrypted per authorized recipient (`ARCHITECTURE.md`, ADR-009).
4. **Arabic UI:** Confirmed `Should have` (`FR-110`); English and French ship first, with Arabic RTL enabled via `dir="rtl"` and JSON locale dictionaries.
5. **Pilot starting point:** One regional/university hospital starting with Admission and Laboratory, followed by a partner hospital peer (`Section 16`).

---

## 16. Pilot outline (for the "Let's launch" section)

- **First setting:** one hospital, starting with admission and laboratory, then a partner hospital as a peer.
- **Owners:** hospital IT lead (installation, key custody, backups), head of laboratory and admissions (workflow validation), project team (support and training).
- **Approvals needed:** hospital management, data protection review (Law 18-07), clinical lead sign-off on downtime procedures.
- **Proceed criteria:** zero data loss in outage drills, staff complete the primary journey after training, audit reviewed without critical findings.
- **Stop criteria:** repeated data loss, unresolved privacy findings, or staff unable to complete core tasks after training.