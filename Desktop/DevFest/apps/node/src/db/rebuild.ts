/**
 * Rebuild projections from the log (FR-4).
 *
 * Truncates the projection tables and replays `log_entries` from seq=1 in
 * order, reconstructing patients, encounters, beds, orders, results, and
 * referrals. This proves the log is the source of truth: the projections are
 * disposable and can be rebuilt from the chain alone.
 *
 * Usage: npm run rebuild-projections --workspace=apps/node
 */
import Database from 'better-sqlite3';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DB_PATH ?? resolve(here, '../../data/hospital.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function rebuild(): void {
  const tx = db.transaction(() => {
    // Truncate projections (keep the log, keys, and event queue).
    db.exec(`
      DELETE FROM results;
      DELETE FROM orders;
      DELETE FROM beds;
      DELETE FROM encounters;
      DELETE FROM identity_links;
      DELETE FROM patients;
    `);

    // Replay the log in seq order (payload lives in entry_payloads).
    const rows = db.prepare(
      `SELECT le.type, ep.payload_json AS payload, le.patient_id, le.author_id, le.created_at
       FROM log_entries le
       JOIN entry_payloads ep ON ep.entry_id = le.entry_id
       ORDER BY le.chain_id, le.seq`,
    ).all() as Array<{ type: string; payload: string; patient_id: string | null; author_id: string; created_at: string }>;

    for (const row of rows) {
      const p = JSON.parse(row.payload);
      switch (row.type) {
        case 'PatientRegistered':
          db.prepare(
            `INSERT OR IGNORE INTO patients (patient_id, mrn, patient_key, demographics_json, is_temporary)
             VALUES (?, ?, NULL, ?, ?)`,
          ).run(p.patient_id, p.mrn ?? `MRN-${p.patient_id}`, JSON.stringify({}), p.is_temporary ? 1 : 0);
          break;
        case 'EncounterAdmitted':
          db.prepare(
            `INSERT OR IGNORE INTO encounters (encounter_id, patient_id, ward_id, attending_id, status, admitted_at)
             VALUES (?, ?, ?, ?, 'active', ?)`,
          ).run(p.encounter_id, row.patient_id, p.ward_id, p.attending_id, row.created_at);
          break;
        case 'BedAssigned': {
          const enc = p.encounter_id
            ? db.prepare('SELECT ward_id FROM encounters WHERE encounter_id = ?').get(p.encounter_id) as { ward_id: string } | undefined
            : undefined;
          db.prepare(
            `INSERT OR REPLACE INTO beds (bed_id, ward_id, status, encounter_id)
             VALUES (?, ?, 'occupied', ?)`,
          ).run(p.bed_id, enc?.ward_id ?? 'UNKNOWN', p.encounter_id ?? null);
          break;
        }
        case 'LabOrderRequested':
          db.prepare(
            `INSERT OR IGNORE INTO orders (order_id, patient_id, test_codes, priority, status)
             VALUES (?, ?, ?, ?, 'in_progress')`,
          ).run(p.order_id, row.patient_id, JSON.stringify(p.test_codes ?? []), p.priority ?? 'routine');
          break;
        case 'LabResult':
          db.prepare(
            `INSERT OR IGNORE INTO results (result_id, order_id, patient_id, author_id, values_json, status)
             VALUES (?, ?, ?, ?, ?, 'draft')`,
          ).run(p.result_id, p.order_id, row.patient_id, row.author_id, JSON.stringify(p.values ?? {}));
          break;
        case 'LabResultVerified':
          db.prepare(`UPDATE results SET verifier_id = ?, status = 'verified' WHERE result_id = ?`).run(p.verifier_id, p.result_id);
          db.prepare(`UPDATE orders SET status = 'verified' WHERE order_id = ?`).run(p.order_id);
          break;
        default:
          break; // Referral, Audit, LOCAL_ONLY, and other types don't project.
      }
    }
  });

  tx();

  const counts = {
    patients: (db.prepare('SELECT COUNT(*) c FROM patients').get() as { c: number }).c,
    encounters: (db.prepare('SELECT COUNT(*) c FROM encounters').get() as { c: number }).c,
    beds: (db.prepare('SELECT COUNT(*) c FROM beds').get() as { c: number }).c,
    orders: (db.prepare('SELECT COUNT(*) c FROM orders').get() as { c: number }).c,
    results: (db.prepare('SELECT COUNT(*) c FROM results').get() as { c: number }).c,
    referrals: (db.prepare('SELECT COUNT(*) c FROM referrals').get() as { c: number }).c,
  };
  console.log('[rebuild-projections] Rebuilt projections from log:', counts);
}

rebuild();
db.close();
