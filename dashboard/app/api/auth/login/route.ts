export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { verifyLogin } from "@/lib/users";
import { clearHits, clientIp, isLimited, recordHit } from "@/lib/rateLimit";

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const fail = (error: string, status: number, headers?: Record<string, string>) =>
  NextResponse.json({ ok: false, error }, { status, headers });

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid request", 400);
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password || password.length > 200) return fail("Enter your email and password", 400);

  const key = `login:${clientIp(req)}:${email}`;
  const rl = isLimited(key, MAX_FAILURES);
  if (rl.limited) {
    const mins = Math.ceil(rl.retryAfterSec / 60);
    return fail(`Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, 429, { "Retry-After": String(rl.retryAfterSec) });
  }

  try {
    const result = await verifyLogin(email, password);
    if (!result) {
      recordHit(key, WINDOW_MS);
      return fail("Invalid email or password", 401);
    }
    clearHits(key);
    if (!result.emailVerified) {
      return NextResponse.json(
        { ok: false, error: "Confirm your email address before logging in.", unverified: true },
        { status: 403 }
      );
    }
    const res = NextResponse.json({ ok: true, user: result.user });
    res.cookies.set(SESSION_COOKIE, await createSessionToken(result.user), sessionCookieOptions);
    return res;
  } catch {
    return fail("Login failed. Please try again.", 500);
  }
}
