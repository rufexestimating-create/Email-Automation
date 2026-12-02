import bcrypt from "bcryptjs";
import { pool } from "./db";
import type { SessionUser } from "./session";

const COST = 12;

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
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

export async function verifyLogin(email: string, password: string): Promise<SessionUser | null> {
  const { rows } = await pool.query<UserRow>(
    "SELECT id, full_name, email, password_hash FROM users WHERE lower(email) = $1",
    [email.trim().toLowerCase()]
  );
  const user = rows[0];
  // Compare against a dummy hash for unknown emails so response time doesn't reveal which emails exist.
  dummyHash ??= bcrypt.hash("not-a-real-password", COST);
  const ok = await bcrypt.compare(password, user ? user.password_hash : await dummyHash);
  if (!user || !ok) return null;
  await pool.query("UPDATE users SET last_login_at = now() WHERE id = $1", [user.id]);
  return toSessionUser(user);
}

export async function getUserById(id: number): Promise<SessionUser | null> {
  const { rows } = await pool.query<UserRow>(
    "SELECT id, full_name, email, password_hash FROM users WHERE id = $1",
    [id]
  );
  return rows[0] ? toSessionUser(rows[0]) : null;
}
