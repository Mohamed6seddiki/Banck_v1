-- Core Tables & Queue Schemas (ARCHITECTURE.md Section 5.2).
-- log_entries is the source of truth; the rest are projections/queues/local.

PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
PRAGMA foreign_keys = ON;

-- ============================================================
-- TRUTH: append-only signed log (LOCAL & SHARE chains)
-- ============================================================
CREATE TABLE IF NOT EXISTS log_entries (
    entry_id     TEXT PRIMARY KEY,
    chain_id     TEXT NOT NULL CHECK (chain_id IN ('LOCAL', 'SHARE')),
    seq          INTEGER NOT NULL,
    prev_hash    TEXT NOT NULL,
    hash         TEXT NOT NULL,
    signature    TEXT NOT NULL,
    org_id       TEXT NOT NULL,
    patient_id   TEXT,
    type         TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    version      INTEGER NOT NULL DEFAULT 1,
    supersedes   TEXT,
    author_id    TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    share_class  TEXT NOT NULL CHECK (share_class IN ('LOCAL_ONLY', 'SHAREABLE', 'SHARED')),
    UNIQUE (chain_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_log_entries_chain_seq ON log_entries (chain_id, seq);

-- Mutable status row (status lives outside hashed content).
CREATE TABLE IF NOT EXISTS entry_status (
    entry_id     TEXT PRIMARY KEY REFERENCES log_entries(entry_id),
    status       TEXT NOT NULL CHECK (status IN ('LOCAL', 'PENDING', 'CONFIRMED', 'DISPUTED')),
    commit_index INTEGER,
    updated_at   TEXT NOT NULL
);

-- Encrypted body (payload stored outside the hash chain).
CREATE TABLE IF NOT EXISTS entry_payloads (
    entry_id     TEXT PRIMARY KEY REFERENCES log_entries(entry_id),
    payload_json TEXT NOT NULL,
    salt_hex     TEXT NOT NULL,
    erased_at    TEXT
);

-- ============================================================
-- LOCAL: encrypted replicas (Stage 3)
-- ============================================================
CREATE TABLE IF NOT EXISTS replica_store (
    entry_id          TEXT PRIMARY KEY,
    owner_org_id      TEXT NOT NULL,
    ciphertext        BLOB NOT NULL,
    wrapped_keys_json TEXT NOT NULL
);

-- ============================================================
-- PROJECTION: peer registry (built from SHARE governance entries)
-- ============================================================
CREATE TABLE IF NOT EXISTS peer_registry (
    org_id             TEXT PRIMARY KEY,
    signing_pub_key    TEXT NOT NULL,
    encryption_pub_key TEXT NOT NULL,
    valid_from_seq     INTEGER NOT NULL,
    valid_until_seq    INTEGER,
    status             TEXT NOT NULL CHECK (status IN ('active', 'revoked'))
);

-- PROJECTION: access grants.
CREATE TABLE IF NOT EXISTS access_grants (
    grant_id       TEXT PRIMARY KEY,
    grantee_org_id TEXT NOT NULL,
    scope_type     TEXT NOT NULL CHECK (scope_type IN ('ENTRY', 'PATIENT')),
    scope_id       TEXT NOT NULL,
    expires_at     TEXT
);

-- ============================================================
-- QUEUE: durable internal event queue
-- ============================================================
CREATE TABLE IF NOT EXISTS event_queue (
    event_id        TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    target_module   TEXT NOT NULL,
    event_type      TEXT NOT NULL,
    payload_json    TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'PROCESSING', 'DONE', 'DEAD_LETTER')),
    attempt_count   INTEGER NOT NULL DEFAULT 0,
    next_retry_at   TEXT,
    last_error      TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_queue_status ON event_queue (status, next_retry_at);

-- QUEUE: sync outbox (entries awaiting peer delivery).
CREATE TABLE IF NOT EXISTS sync_outbox (
    outbox_id           TEXT PRIMARY KEY,
    idempotency_key     TEXT NOT NULL UNIQUE,
    entry_id            TEXT NOT NULL REFERENCES log_entries(entry_id),
    target_peer_org_id  TEXT,
    status              TEXT NOT NULL DEFAULT 'PENDING'
                        CHECK (status IN ('PENDING', 'SENT', 'ACKED')),
    attempt_count       INTEGER NOT NULL DEFAULT 0,
    next_retry_at       TEXT
);

-- ============================================================
-- PROJECTION: clinical operational views (rebuilt from log)
-- ============================================================
CREATE TABLE IF NOT EXISTS patients (
    patient_id      TEXT PRIMARY KEY,
    mrn             TEXT NOT NULL UNIQUE,
    patient_key     TEXT,
    demographics_json TEXT NOT NULL,
    is_temporary    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS identity_links (
    link_id           TEXT PRIMARY KEY,
    origin_org_id     TEXT NOT NULL,
    origin_patient_id TEXT NOT NULL,
    local_patient_id  TEXT NOT NULL,
    status            TEXT NOT NULL CHECK (status IN ('confirmed', 'suspected', 'disputed'))
);

CREATE TABLE IF NOT EXISTS encounters (
    encounter_id TEXT PRIMARY KEY,
    patient_id   TEXT NOT NULL REFERENCES patients(patient_id),
    ward_id      TEXT NOT NULL,
    attending_id TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'discharged', 'cancelled')),
    admitted_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS beds (
    bed_id       TEXT PRIMARY KEY,
    ward_id      TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'free'
                 CHECK (status IN ('free', 'occupied', 'cleaning', 'blocked')),
    encounter_id TEXT REFERENCES encounters(encounter_id)
);

CREATE TABLE IF NOT EXISTS orders (
    order_id     TEXT PRIMARY KEY,
    patient_id   TEXT NOT NULL REFERENCES patients(patient_id),
    encounter_id TEXT REFERENCES encounters(encounter_id),
    test_codes   TEXT NOT NULL,
    priority     TEXT NOT NULL DEFAULT 'routine'
                 CHECK (priority IN ('routine', 'urgent', 'stat')),
    status       TEXT NOT NULL DEFAULT 'awaiting_lab'
                 CHECK (status IN ('awaiting_lab', 'in_progress', 'result_ready', 'verified', 'cancelled'))
);

CREATE TABLE IF NOT EXISTS results (
    result_id   TEXT PRIMARY KEY,
    order_id    TEXT NOT NULL REFERENCES orders(order_id),
    patient_id  TEXT NOT NULL REFERENCES patients(patient_id),
    author_id   TEXT NOT NULL,
    verifier_id TEXT,
    values_json TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified'))
);

CREATE TABLE IF NOT EXISTS stock (
    medication_code TEXT PRIMARY KEY,
    quantity        INTEGER NOT NULL DEFAULT 0,
    unit            TEXT NOT NULL DEFAULT 'unit'
);

CREATE TABLE IF NOT EXISTS schedules (
    procedure_id     TEXT PRIMARY KEY,
    patient_id       TEXT NOT NULL REFERENCES patients(patient_id),
    modality_or_room TEXT NOT NULL,
    scheduled_at     TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'scheduled'
                     CHECK (status IN ('scheduled', 'ready', 'completed', 'cancelled'))
);

-- ============================================================
-- LOCAL: auth & care relationships
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    user_id      TEXT PRIMARY KEY,
    username     TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role         TEXT NOT NULL,
    department   TEXT
);

CREATE TABLE IF NOT EXISTS care_relationships (
    clinician_id TEXT NOT NULL,
    patient_id   TEXT NOT NULL REFERENCES patients(patient_id),
    started_at   TEXT NOT NULL,
    ended_at     TEXT,
    PRIMARY KEY (clinician_id, patient_id)
);
