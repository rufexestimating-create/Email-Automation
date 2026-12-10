export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { createUser, DuplicateEmailError } from "@/lib/users";
import { validateEmail, validateName, validatePassword } from "@/lib/validation";
import { clientIp, isLimited, recordHit } from "@/lib/rateLimit";
import { getUserCampaign } from "@/lib/campaign";
import { sendWelcomeEmail } from "@/lib/mailer";

const fail = (error: string, status: number, headers?: Record<string, string>) =>
  NextResponse.json({ ok: false, error }, { status, headers });

export async function POST(req: NextRequest) {
  if (process.env.ALLOW_SIGNUP === "false") return fail("Sign-ups are disabled", 403);

  const key = `signup:${clientIp(req)}`;
  const rl = isLimited(key, 10);
  if (rl.limited) return fail("Too many sign-ups from this network. Try again later.", 429, { "Retry-After": String(rl.retryAfterSec) });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid request", 400);
  }

  const name = String(body.name ?? "");
  const email = String(body.email ?? "");
  const password = String(body.password ?? "");
  const confirm = body.confirm === undefined ? password : String(body.confirm);

  const err = validateName(name) ?? validateEmail(email) ?? validatePassword(password) ?? (confirm !== password ? "Passwords do not match" : null);
  if (err) return fail(err, 400);

  recordHit(key, 60 * 60 * 1000);
  try {
    const user = await createUser(name, email, password);
    await getUserCampaign(user.id); // fresh, empty campaign for this user
    sendWelcomeEmail(email, name).catch((e) => console.error("[signup] welcome email failed:", e));
    const res = NextResponse.json({ ok: true, user });
    res.cookies.set(SESSION_COOKIE, await createSessionToken(user), sessionCookieOptions);
    return res;
  } catch (e) {
    if (e instanceof DuplicateEmailError) return fail("An account with this email already exists", 409);
    return fail("Could not create account", 500);
  }
}
