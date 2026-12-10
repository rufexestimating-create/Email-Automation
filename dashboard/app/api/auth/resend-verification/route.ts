export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { findUnverifiedUser } from "@/lib/users";
import { createVerificationToken } from "@/lib/verificationTokens";
import { sendVerificationEmail } from "@/lib/mailer";
import { validateEmail } from "@/lib/validation";
import { clientIp, isLimited, recordHit } from "@/lib/rateLimit";
import { appUrl } from "@/lib/appUrl";

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 }); }

  const email = String(body.email ?? "").trim().toLowerCase();
  if (validateEmail(email)) return NextResponse.json({ ok: false, error: "Enter a valid email address" }, { status: 400 });

  const key = `resend:${clientIp(req)}`;
  const rl = isLimited(key, 5);
  if (rl.limited) {
    const mins = Math.ceil(rl.retryAfterSec / 60);
    return NextResponse.json({ ok: false, error: `Too many requests. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` }, { status: 429 });
  }
  recordHit(key, 15 * 60 * 1000);

  try {
    const user = await findUnverifiedUser(email);
    if (user) {
      const token = await createVerificationToken(user.id);
      // The API route consumes the token; /verify-email is only the page it redirects to afterwards.
      await sendVerificationEmail(email, user.name, `${appUrl(req)}/api/auth/verify-email?token=${token}`);
    }
  } catch (e) {
    console.error("[resend-verification]", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: "Could not send the email right now. Please try again later." }, { status: 500 });
  }

  // Same answer either way, so this cannot be used to find out which addresses have accounts.
  return NextResponse.json({ ok: true });
}
