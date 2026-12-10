export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createResetToken } from "@/lib/resetTokens";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { validateEmail } from "@/lib/validation";
import { clientIp, isLimited, recordHit } from "@/lib/rateLimit";
import { appUrl } from "@/lib/appUrl";

const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("Invalid request"); }

  const email = String(body.email ?? "").trim().toLowerCase();
  if (validateEmail(email)) return fail("Enter a valid email address");

  const key = `forgot:${clientIp(req)}`;
  const rl = isLimited(key, 5);
  if (rl.limited) {
    const mins = Math.ceil(rl.retryAfterSec / 60);
    return fail(`Too many requests. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, 429);
  }
  recordHit(key, 15 * 60 * 1000);

  try {
    const created = await createResetToken(email);
    if (created) {
      await sendPasswordResetEmail(created.userId, email, `${appUrl(req)}/reset-password?token=${created.token}`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[forgot-password]", msg);
    // Surface "No sender" as a 503 with actionable text; keep other errors generic.
    if (msg.startsWith("No sender")) return fail(msg, 503);
    return fail("Could not send the reset email right now. Please try again later.", 500);
  }

  // Same answer whether or not the email has an account, so this cannot be used to look up users.
  return NextResponse.json({ ok: true });
}
