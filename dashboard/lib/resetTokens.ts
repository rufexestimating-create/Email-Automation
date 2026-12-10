import { createHash, randomBytes } from "crypto";
import { pool } from "./db";

export const RESET_TOKEN_MINUTES = 60;

/** Only the hash is stored, so a database leak does not expose working reset links. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const TOKEN_RE = /^[a-f0-9]{64}$/;

/** Creates a reset link token for this email; null when no account uses it. Earlier unused links stop working. */
export async function createResetToken(email: string): Promise<{ token: string; userId: number } | null> {
  const { rows } = await pool.query<{ id: number }>(
    "SELECT id FROM users WHERE lower(email) = $1",
    [email.trim().toLowerCase()]
  );
  if (!rows[0]) return null;
  const userId = rows[0].id;

  const token = randomBytes(32).toString("hex");
  await pool.query("DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL", [userId]);
  await pool.query(
    "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))",
    [userId, hashToken(token), RESET_TOKEN_MINUTES]
  );
  return { token, userId };
}

export async function isResetTokenValid(token: string): Promise<boolean> {
  if (!TOKEN_RE.test(token)) return false;
  const { rows } = await pool.query(
    "SELECT 1 FROM password_reset_tokens WHERE token = $1 AND used_at IS NULL AND expires_at > now()",
    [hashToken(token)]
  );
  return rows.length > 0;
}

/** Marks the token used and returns its user id; null if it is unknown, used or expired. Safe against double submits. */
export async function consumeResetToken(token: string): Promise<number | null> {
  if (!TOKEN_RE.test(token)) return null;
  const { rows } = await pool.query<{ user_id: number }>(
    "UPDATE password_reset_tokens SET used_at = now() " +
    "WHERE token = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id",
    [hashToken(token)]
  );
  if (!rows[0]) return null;
  await pool.query(
    "UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL",
    [rows[0].user_id]
  );
  // Opening this link proves the address belongs to them, which is all confirming it asks for.
  // Without this an unconfirmed account could reset its password and still be refused at login.
  await pool.query(
    "UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1",
    [rows[0].user_id]
  );
  return rows[0].user_id;
}
