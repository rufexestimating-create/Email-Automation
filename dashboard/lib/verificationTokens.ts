import { randomBytes } from "crypto";
import { pool } from "./db";
import { hashToken } from "./resetTokens";

export const VERIFY_TOKEN_HOURS = 24;

const TOKEN_RE = /^[a-f0-9]{64}$/;

/** A fresh verification link for this user. Any earlier unused link stops working. */
export async function createVerificationToken(userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await pool.query("DELETE FROM email_verification_tokens WHERE user_id = $1 AND used_at IS NULL", [userId]);
  await pool.query(
    "INSERT INTO email_verification_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + make_interval(hours => $3))",
    [userId, hashToken(token), VERIFY_TOKEN_HOURS]
  );
  return token;
}

/**
 * Marks the token used and the user verified. Returns the user, or null if the token is unknown or expired.
 * Presenting an already-used token for an account that is verified succeeds: mail scanners follow links
 * before the person does, so the click that follows must not look like a failure.
 */
export async function consumeVerificationToken(
  token: string
): Promise<{ id: number; email: string; name: string } | null> {
  if (!TOKEN_RE.test(token)) return null;
  const hashed = hashToken(token);

  const { rows } = await pool.query<{ user_id: number }>(
    "UPDATE email_verification_tokens SET used_at = now() " +
      "WHERE token = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id",
    [hashed]
  );

  let userId = rows[0]?.user_id;
  if (userId == null) {
    const { rows: spent } = await pool.query<{ user_id: number }>(
      "SELECT t.user_id FROM email_verification_tokens t JOIN users u ON u.id = t.user_id " +
        "WHERE t.token = $1 AND t.used_at IS NOT NULL AND u.email_verified_at IS NOT NULL",
      [hashed]
    );
    if (!spent[0]) return null;
    userId = spent[0].user_id;
  }

  const { rows: users } = await pool.query<{ id: number; email: string; full_name: string }>(
    "UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1 " +
      "RETURNING id, email, full_name",
    [userId]
  );
  if (!users[0]) return null;
  return { id: users[0].id, email: users[0].email, name: users[0].full_name };
}
