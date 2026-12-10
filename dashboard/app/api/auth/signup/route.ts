export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createUser, DuplicateEmailError } from "@/lib/users";
import { validateEmail, validateName, validatePassword } from "@/lib/validation";
import { clientIp, isLimited, recordHit } from "@/lib/rateLimit";
import { getUserCampaign } from "@/lib/campaign";
import { createVerificationToken } from "@/lib/verificationTokens";
import { sendVerificationEmail } from "@/lib/mailer";
import { appUrl } from "@/lib/appUrl";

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

  let userId: number;
  try {
    const user = await createUser(name, email, password);
    userId = user.id;
    await getUserCampaign(user.id); // fresh, empty campaign for this user
  } catch (e) {
    if (e instanceof DuplicateEmailError) return fail("An account with this email already exists", 409);
    return fail("Could not create account", 500);
  }

  // The account exists but stays unverified until the emailed link is opened, so no session is issued here.
  try {
    const token = await createVerificationToken(userId);
    // The API route consumes the token; /verify-email is only the page it redirects to afterwards.
    await sendVerificationEmail(email, name, `${appUrl(req)}/api/auth/verify-email?token=${token}`);
  } catch (e) {
    console.error("[signup] verification email failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { ok: true, emailSent: false, error: "Account created, but the confirmation email could not be sent. Use “Resend” on the login page." },
      { status: 201 }
    );
  }

  return NextResponse.json({ ok: true, emailSent: true, email });
}
