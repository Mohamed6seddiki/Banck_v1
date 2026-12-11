/**
 * Synthetic Algerian hospital dataset (Phase 2.1).
 *
 * Seeds users for all roles, 12 beds across 3 wards, initial pharmacy stock,
 * and 5 synthetic patients (with and without national IDs). All data is
 * synthetic — no real patient data (PRD.md Section 9).
 */
import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createUser } from '../core/auth.js';
import { computePatientKey } from '../core/log-store.js';

export interface SeedResult {
  users: Record<string, string>; // username -> user_id
  beds: number;
  patients: number;
  stock: number;
}

/**
 * Seed the database with synthetic fixtures. Idempotent: skips if users exist.
 */
export async function seedFixtures(
  db: Database.Database,
  patientLocalSaltHex: string,
): Promise<SeedResult> {
  const existing = (db.prepare('SELECT COUNT(*) c FROM users').get() as { c: number }).c;
  if (existing > 0) {
    return { users: {}, beds: 0, patients: 0, stock: 0 };
  }

  // --- Users (all roles) ---
  const users: Record<string, string> = {};
  const userDefs: Array<[string, string, string | null]> = [
    ['clerk1', 'admission_clerk', 'admission'],
    ['triage1', 'triage_nurse', 'emergency'],
    ['doctor1', 'physician', 'internal_medicine'],
    ['labtech1', 'lab_tech', 'laboratory'],
    ['labtech2', 'lab_tech', 'laboratory'],
    ['pharma1', 'pharmacist', 'pharmacy'],
    ['radio1', 'radiology_or_staff', 'radiology'],
    ['surgery1', 'radiology_or_staff', 'surgery'],
    ['admin1', 'hospital_admin', 'administration'],
  ];
  for (const [username, role, department] of userDefs) {
    users[username] = await createUser(db, username, 'Demo#2026', role, department);
  }

  // --- Beds: 12 across 3 wards ---
  const wards = ['ward-a', 'ward-b', 'ward-c'];
  const insertBed = db.prepare(
    `INSERT INTO beds (bed_id, ward_id, status, encounter_id) VALUES (?, ?, 'free', NULL)`,
  );
  let beds = 0;
  for (const ward of wards) {
    for (let i = 1; i <= 4; i++) {
      insertBed.run(ulid(), ward);
      beds++;
    }
  }

  // --- Pharmacy stock ---
  const insertStock = db.prepare(
    `INSERT INTO stock (medication_code, quantity, unit) VALUES (?, ?, 'unit')`,
  );
  const stockItems: Array<[string, number]> = [
    ['AMOXICILLIN-500', 200],
    ['PARACETAMOL-500', 500],
    ['IBUPROFEN-400', 300],
    ['METFORMIN-850', 150],
    ['INSULIN-GLARGINE', 40],
  ];
  let stock = 0;
  for (const [code, qty] of stockItems) {
    insertStock.run(code, qty);
    stock++;
  }

  // --- Patients: 5 synthetic Algerian patients ---
  const insertPatient = db.prepare(
    `INSERT INTO patients (patient_id, mrn, patient_key, demographics_json, is_temporary)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const patients: Array<{
    mrn: string;
    sex: 'male' | 'female' | 'unknown';
    birth_date: string | null;
    national_id: string | null;
    is_temporary: boolean;
  }> = [
    { mrn: 'MRN-0001', sex: 'male', birth_date: '1985-03-12', national_id: '108031200123', is_temporary: false },
    { mrn: 'MRN-0002', sex: 'female', birth_date: '1992-07-25', national_id: '209072500456', is_temporary: false },
    { mrn: 'MRN-0003', sex: 'male', birth_date: '1978-11-02', national_id: null, is_temporary: false },
    { mrn: 'MRN-0004', sex: 'female', birth_date: '2001-01-15', national_id: '210011500789', is_temporary: false },
    { mrn: 'MRN-0005', sex: 'unknown', birth_date: null, national_id: null, is_temporary: true },
  ];
  let patientCount = 0;
  for (const p of patients) {
    const patientId = randomUUID();
    const patientKey = computePatientKey(p.national_id, p.birth_date, patientLocalSaltHex);
    insertPatient.run(
      patientId,
      p.mrn,
      patientKey || null,
      JSON.stringify({
        sex: p.sex,
        birth_date: p.birth_date,
        national_id: p.national_id,
      }),
      p.is_temporary ? 1 : 0,
    );
    patientCount++;
  }

  return { users, beds, patients: patientCount, stock };
}
