/**
 * Offline authentication (ADR-006). argon2id password hashing + jose JWT
 * session tokens. No external identity provider.
 */
import argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import type Database from 'better-sqlite3';
import { ulid } from 'ulid';

/** Symmetric secret for signing session JWTs (derived from node keys in prod). */
export interface AuthOptions {
  /** 256-bit secret (Buffer) used to sign/verify session tokens. */
  sessionSecret: Buffer;
  /** Token lifetime, e.g. '8h'. Default '8h'. */
  tokenLifetime?: string;
}

export interface SessionClaims {
  sub: string; // user_id
  username: string;
  role: string;
  department: string | null;
}

/**
 * Hash a password with argon2id.
 */
export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

/**
 * Verify a password against an argon2id hash.
 */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}

/**
 * Create a user row (used by seeding). Returns the user_id.
 */
export async function createUser(
  db: Database.Database,
  username: string,
  password: string,
  role: string,
  department: string | null = null,
): Promise<string> {
  const userId = ulid();
  const passwordHash = await hashPassword(password);
  db.prepare(
    `INSERT INTO users (user_id, username, password_hash, role, department)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(userId, username, passwordHash, role, department);
  return userId;
}

/**
 * Authenticate a user. Returns session claims on success, or null on failure.
 */
export async function login(
  db: Database.Database,
  username: string,
  password: string,
): Promise<SessionClaims | null> {
  const row = db
    .prepare('SELECT user_id, username, password_hash, role, department FROM users WHERE username = ?')
    .get(username) as
    | { user_id: string; username: string; password_hash: string; role: string; department: string | null }
    | undefined;
  if (!row) return null;

  const ok = await verifyPassword(row.password_hash, password);
  if (!ok) return null;

  return {
    sub: row.user_id,
    username: row.username,
    role: row.role,
    department: row.department,
  };
}

/**
 * Issue a signed session JWT for the given claims.
 */
export async function issueToken(claims: SessionClaims, options: AuthOptions): Promise<string> {
  const secret = new TextEncoder().encode(options.sessionSecret.toString('base64'));
  return new SignJWT({ username: claims.username, role: claims.role, department: claims.department })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(options.tokenLifetime ?? '8h')
    .sign(secret);
}

/**
 * Verify a session JWT. Returns claims or null if invalid/expired.
 */
export async function verifyToken(token: string, options: AuthOptions): Promise<SessionClaims | null> {
  const secret = new TextEncoder().encode(options.sessionSecret.toString('base64'));
  try {
    const { payload } = await jwtVerify(token, secret);
    return {
      sub: payload.sub as string,
      username: payload.username as string,
      role: payload.role as string,
      department: (payload.department as string | null) ?? null,
    };
  } catch {
    return null;
  }
}
