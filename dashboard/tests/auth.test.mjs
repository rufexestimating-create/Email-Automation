// End-to-end tests for login, signup, forgot/reset password and change password.
// Needs the dashboard running (npm run dev or npm start) and the database from .env.local.
//   npm test                          -> against http://localhost:3000
//   TEST_BASE_URL=https://... npm test -> against another server that uses the same database
// Creates one throwaway user (pa-test-...@example.com) and deletes it at the end.
// The server's rate limits are real: running this many times within 15 minutes can give 429s; restart the server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import pg from "pg";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const BASE = (process.env.TEST_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const SCHEMA = (process.env.DB_SCHEMA || "public").replace(/[^a-zA-Z0-9_]/g, "");
const isLocalDb = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(process.env.DATABASE_URL || "");
const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocalDb ? undefined : { rejectUnauthorized: false },
  max: 1,
  options: `-c search_path=${SCHEMA},public`,
});

const EMAIL = `pa-test-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
const UNVERIFIED_EMAIL = `pa-test-nv-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
const PW1 = "FirstPass123";
const PW2 = "SecondPass456";
const PW3 = "ThirdPass789";
let userId;

const post = (path, body, cookie) =>
  fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
    redirect: "manual",
  });
const json = async (r) => ({ status: r.status, body: await r.json() });
const sessionCookie = (r) => (r.headers.get("set-cookie") || "").split(";")[0];
const login = (password) => post("/api/auth/login", { email: EMAIL, password });

/** Puts a reset token straight into the database (the real one only exists in the email). */
async function makeToken({ expired = false } = {}) {
  const token = randomBytes(32).toString("hex");
  await db.query(
    "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + $3::interval)",
    [userId, createHash("sha256").update(token).digest("hex"), expired ? "-1 minute" : "1 hour"]
  );
  return token;
}

/** Puts a verification token straight into the database (the real one only exists in the email). */
async function makeVerifyToken(id, { expired = false } = {}) {
  const token = randomBytes(32).toString("hex");
  await db.query(
    "INSERT INTO email_verification_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + $3::interval)",
    [id, createHash("sha256").update(token).digest("hex"), expired ? "-1 minute" : "24 hours"]
  );
  return token;
}

const signup = (name, email, password) => post("/api/auth/signup", { name, email, password, confirm: password });

before(async () => {
  // Signing up no longer returns a session: the account stays unverified until the emailed link is opened.
  // 201 means the account exists but the confirmation email could not be sent, which is fine here.
  const r = await signup("Auth Test", EMAIL, PW1);
  assert.ok([200, 201].includes(r.status), `signup failed: ${await r.text()}`);
  const { rows } = await db.query("SELECT id FROM users WHERE email = $1", [EMAIL]);
  userId = rows[0].id;
  // The login/reset tests below are about passwords, so take this account past verification directly.
  await db.query("UPDATE users SET email_verified_at = now() WHERE id = $1", [userId]);
});

after(async () => {
  await db.query("DELETE FROM users WHERE email = ANY($1)", [[EMAIL, UNVERIFIED_EMAIL]]);
  await db.end();
});

// ── Pages reachable without signing in ──
for (const path of ["/login", "/signup", "/forgot-password", "/reset-password?token=abc", "/check-email", "/verify-email?status=ok"]) {
  test(`page ${path} opens without login`, async () => {
    const r = await fetch(BASE + path, { redirect: "manual" });
    assert.equal(r.status, 200, `${path} answered ${r.status} -> ${r.headers.get("location")}`);
  });
}

test("dashboard page still needs login", async () => {
  const r = await fetch(BASE + "/change-password", { redirect: "manual" });
  assert.equal(r.status, 307);
  assert.match(r.headers.get("location"), /\/login/);
});

test("login page links to forgot-password", async () => {
  const html = await (await fetch(BASE + "/login")).text();
  assert.match(html, /href="\/forgot-password"/);
});

// ── Email verification ──
test("signup: does not sign the new account in", async () => {
  const r = await signup("Unverified Test", UNVERIFIED_EMAIL, PW1);
  assert.ok([200, 201].includes(r.status), `signup failed: ${await r.text()}`);
  assert.equal(sessionCookie(r), "", "signup must not set a session cookie");

  const { rows } = await db.query("SELECT email_verified_at FROM users WHERE email = $1", [UNVERIFIED_EMAIL]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].email_verified_at, null, "a new account starts unverified");
});

test("login: an unverified account is refused", async () => {
  const { status, body } = await json(await post("/api/auth/login", { email: UNVERIFIED_EMAIL, password: PW1 }));
  assert.equal(status, 403);
  assert.equal(body.unverified, true);
});

test("verify-email: unknown and expired tokens are refused", async () => {
  const { rows } = await db.query("SELECT id FROM users WHERE email = $1", [UNVERIFIED_EMAIL]);
  const bogus = randomBytes(32).toString("hex");
  const expired = await makeVerifyToken(rows[0].id, { expired: true });

  for (const t of [bogus, expired]) {
    const r = await fetch(`${BASE}/api/auth/verify-email?token=${t}`, { redirect: "manual" });
    assert.match(r.headers.get("location"), /status=invalid/);
  }
  const { rows: after } = await db.query("SELECT email_verified_at FROM users WHERE email = $1", [UNVERIFIED_EMAIL]);
  assert.equal(after[0].email_verified_at, null, "a refused token must not verify the account");
});

test("verify-email: a valid token verifies the account and sends the person to the login page", async () => {
  const { rows } = await db.query("SELECT id FROM users WHERE email = $1", [UNVERIFIED_EMAIL]);
  const token = await makeVerifyToken(rows[0].id);

  const r = await fetch(`${BASE}/api/auth/verify-email?token=${token}`, { redirect: "manual" });
  assert.match(r.headers.get("location"), /\/login\?verified=1/);

  // A mail scanner may open the link before the person does, so the second visit must not look like a failure.
  const again = await fetch(`${BASE}/api/auth/verify-email?token=${token}`, { redirect: "manual" });
  assert.match(again.headers.get("location"), /\/login\?verified=1/, "reuse on a verified account still succeeds");

  const login2 = await post("/api/auth/login", { email: UNVERIFIED_EMAIL, password: PW1 });
  assert.equal(login2.status, 200, "a verified account can log in");
  assert.match(sessionCookie(login2), /^pa_session=/);
});

// The confirmation mail once pointed at the page instead of the API route, so the token was never spent.
test("verify-email: a token presented at the page path still verifies the account", async () => {
  const email = `pa-test-page-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
  const r = await signup("Page Path Test", email, PW1);
  assert.ok([200, 201].includes(r.status), `signup failed: ${await r.text()}`);

  const { rows } = await db.query("SELECT id FROM users WHERE email = $1", [email]);
  const token = await makeVerifyToken(rows[0].id);

  const page = await fetch(`${BASE}/verify-email?token=${token}`, { redirect: "manual" });
  assert.equal(page.status, 307, "the page must hand the token on, not just render");
  assert.match(page.headers.get("location"), /\/api\/auth\/verify-email\?token=/);

  // Following it through must actually verify the account.
  const done = await fetch(`${BASE}/api/auth/verify-email?token=${token}`, { redirect: "manual" });
  assert.match(done.headers.get("location"), /\/login\?verified=1/);
  const { rows: after } = await db.query("SELECT email_verified_at FROM users WHERE email = $1", [email]);
  assert.notEqual(after[0].email_verified_at, null);

  await db.query("DELETE FROM users WHERE email = $1", [email]);
});

test("verification tokens are stored hashed, never as the raw token", async () => {
  const { rows } = await db.query("SELECT id FROM users WHERE email = $1", [UNVERIFIED_EMAIL]);
  const token = await makeVerifyToken(rows[0].id);
  const { rows: raw } = await db.query("SELECT 1 FROM email_verification_tokens WHERE token = $1", [token]);
  assert.equal(raw.length, 0);
});

test("resend-verification: an unknown email gets the same OK answer (no user lookup leak)", async () => {
  const { status, body } = await json(await post("/api/auth/resend-verification", { email: `nobody-${Date.now()}@example.com` }));
  assert.equal(status, 200);
  assert.equal(body.ok, true);
});

// ── Login ──
test("login: wrong password is rejected", async () => {
  const { status, body } = await json(await login("WrongPass999"));
  assert.equal(status, 401);
  assert.equal(body.ok, false);
});

test("login: right password gives a session cookie", async () => {
  const r = await login(PW1);
  assert.equal(r.status, 200);
  assert.match(sessionCookie(r), /^pa_session=/);
});

// ── Forgot password ──
test("forgot-password: invalid email is rejected", async () => {
  const { status } = await json(await post("/api/auth/forgot-password", { email: "not-an-email" }));
  assert.equal(status, 400);
});

test("forgot-password: unknown email gets the same OK answer (no user lookup leak)", async () => {
  const { status, body } = await json(await post("/api/auth/forgot-password", { email: `nobody-${Date.now()}@example.com` }));
  assert.equal(status, 200);
  assert.equal(body.ok, true);
});

// ── Reset password ──
test("reset-password: unknown token is rejected", async () => {
  const bogus = randomBytes(32).toString("hex");
  assert.equal((await json(await fetch(`${BASE}/api/auth/reset-password?token=${bogus}`))).body.valid, false);
  const { status } = await json(await post("/api/auth/reset-password", { token: bogus, password: PW2, confirm: PW2 }));
  assert.equal(status, 400);
});

test("reset-password: expired token is rejected", async () => {
  const token = await makeToken({ expired: true });
  const { status } = await json(await post("/api/auth/reset-password", { token, password: PW2, confirm: PW2 }));
  assert.equal(status, 400);
});

test("reset-password: weak or mismatched password is rejected and the token stays usable", async () => {
  const token = await makeToken();
  assert.equal((await post("/api/auth/reset-password", { token, password: "short", confirm: "short" })).status, 400);
  assert.equal((await post("/api/auth/reset-password", { token, password: PW2, confirm: PW3 })).status, 400);
  assert.equal((await json(await fetch(`${BASE}/api/auth/reset-password?token=${token}`))).body.valid, true);
});

test("reset-password: valid token changes the password, works only once", async () => {
  const token = await makeToken();
  assert.equal((await json(await fetch(`${BASE}/api/auth/reset-password?token=${token}`))).body.valid, true);

  const { status, body } = await json(await post("/api/auth/reset-password", { token, password: PW2, confirm: PW2 }));
  assert.equal(status, 200, JSON.stringify(body));

  assert.equal((await login(PW1)).status, 401, "old password must stop working");
  assert.equal((await login(PW2)).status, 200, "new password must work");

  assert.equal((await post("/api/auth/reset-password", { token, password: PW3, confirm: PW3 })).status, 400, "token reuse");
  assert.equal((await json(await fetch(`${BASE}/api/auth/reset-password?token=${token}`))).body.valid, false);
});

test("reset-password: using one link cancels the user's other open links", async () => {
  const a = await makeToken();
  const b = await makeToken();
  assert.equal((await post("/api/auth/reset-password", { token: a, password: PW3, confirm: PW3 })).status, 200);
  assert.equal((await post("/api/auth/reset-password", { token: b, password: PW2, confirm: PW2 })).status, 400);
  assert.equal((await login(PW3)).status, 200);
});

// Opening the reset link proves the address is theirs, so it must not leave them stuck at the login page.
test("reset-password: completing a reset also confirms an unverified address", async () => {
  const email = `pa-test-reset-${Date.now()}-${randomBytes(3).toString("hex")}@example.com`;
  const r = await signup("Reset Confirms", email, PW1);
  assert.ok([200, 201].includes(r.status), `signup failed: ${await r.text()}`);

  const { rows } = await db.query("SELECT id, email_verified_at FROM users WHERE email = $1", [email]);
  assert.equal(rows[0].email_verified_at, null, "starts unverified");

  const token = randomBytes(32).toString("hex");
  await db.query(
    "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
    [rows[0].id, createHash("sha256").update(token).digest("hex")]
  );
  assert.equal((await post("/api/auth/reset-password", { token, password: PW2, confirm: PW2 })).status, 200);

  const { rows: after } = await db.query("SELECT email_verified_at FROM users WHERE id = $1", [rows[0].id]);
  assert.notEqual(after[0].email_verified_at, null, "the reset must confirm the address");

  const l = await post("/api/auth/login", { email, password: PW2 });
  assert.equal(l.status, 200, "they must be able to log in straight afterwards");

  await db.query("DELETE FROM users WHERE email = $1", [email]);
});

test("reset tokens are stored hashed, never as the raw token", async () => {
  const token = await makeToken();
  const { rows } = await db.query("SELECT 1 FROM password_reset_tokens WHERE token = $1", [token]);
  assert.equal(rows.length, 0);
});

// ── Change password (signed in) ──
test("change-password: needs a session", async () => {
  const r = await post("/api/auth/change-password", { current: PW3, password: PW1, confirm: PW1 });
  assert.equal(r.status, 401);
});

test("change-password: wrong current password is rejected, right one works", async () => {
  const cookie = sessionCookie(await login(PW3));
  assert.equal((await post("/api/auth/change-password", { current: "WrongPass999", password: PW1, confirm: PW1 }, cookie)).status, 400);
  assert.equal((await post("/api/auth/change-password", { current: PW3, password: PW1, confirm: PW1 }, cookie)).status, 200);
  assert.equal((await login(PW3)).status, 401);
  assert.equal((await login(PW1)).status, 200);
});
