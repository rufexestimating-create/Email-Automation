import bcrypt from "bcryptjs";
import { pool } from "./db";
import type { SessionUser } from "./session";

const COST = 12;

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  email_verified_at?: Date | null;
}

const toSessionUser = (r: UserRow): SessionUser => ({ id: r.id, email: r.email, name: r.full_name });

export class DuplicateEmailError extends Error {}

export async function createUser(name: string, email: string, password: string): Promise<SessionUser> {
  const hash = await bcrypt.hash(password, COST);
  try {
    const { rows } = await pool.query<UserRow>(
      "INSERT INTO users (full_name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, full_name, email, password_hash",
      [name.trim(), email.trim().toLowerCase(), hash]
    );
    return toSessionUser(rows[0]);
  } catch (e: unknown) {
    if ((e as { code?: string }).code === "23505") throw new DuplicateEmailError();
    throw e;
  }
}

let dummyHash: Promise<string> | null = null;

export interface LoginResult {
  user: SessionUser;
  emailVerified: boolean;
}

/** The session user plus whether the address is confirmed; null when the credentials are wrong. */
export async function verifyLogin(email: string, password: string): Promise<LoginResult | null> {
  const { rows } = await pool.query<UserRow>(
    "SELECT id, full_name, email, password_hash, email_verified_at FROM users WHERE lower(email) = $1",
    [email.trim().toLowerCase()]
  );
  const user = rows[0];
  // Compare against a dummy hash for unknown emails so response time doesn't reveal which emails exist.
  dummyHash ??= bcrypt.hash("not-a-real-password", COST);
  const ok = await bcrypt.compare(password, user ? user.password_hash : await dummyHash);
  if (!user || !ok) return null;
  const emailVerified = user.email_verified_at != null;
  // Only a completed login counts: an unverified attempt must not look like activity.
  if (emailVerified) await pool.query("UPDATE users SET last_login_at = now() WHERE id = $1", [user.id]);
  return { user: toSessionUser(user), emailVerified };
}

/** For "resend confirmation": the account behind this address, if it still needs verifying. */
export async function findUnverifiedUser(email: string): Promise<{ id: number; name: string } | null> {
  const { rows } = await pool.query<{ id: number; full_name: string }>(
    "SELECT id, full_name FROM users WHERE lower(email) = $1 AND email_verified_at IS NULL",
    [email.trim().toLowerCase()]
  );
  return rows[0] ? { id: rows[0].id, name: rows[0].full_name } : null;
}

export async function setPassword(userId: number, password: string): Promise<void> {
  const hash = await bcrypt.hash(password, COST);
  await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, userId]);
}

export async function checkPassword(userId: number, password: string): Promise<boolean> {
  const { rows } = await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [userId]);
  return !!rows[0] && bcrypt.compare(password, rows[0].password_hash);
}

export async function getUserById(id: number): Promise<SessionUser | null> {
  const { rows } = await pool.query<UserRow>(
    "SELECT id, full_name, email, password_hash FROM users WHERE id = $1",
    [id]
  );
  return rows[0] ? toSessionUser(rows[0]) : null;
}
