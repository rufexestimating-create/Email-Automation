export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { consumeVerificationToken } from "@/lib/verificationTokens";
import { appUrl } from "@/lib/appUrl";

/** Opened from the emailed link. Marks the address confirmed, then sends the person to the login page. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  // Behind the reverse proxy the request origin is the private bind address, which no browser can reach.
  const base = appUrl(req);

  try {
    const user = await consumeVerificationToken(token);
    // Confirmed accounts go straight to the login page; only failures need explaining on their own page.
    return NextResponse.redirect(user ? `${base}/login?verified=1` : `${base}/verify-email?status=invalid`);
  } catch (e) {
    console.error("[verify-email]", e instanceof Error ? e.message : e);
    return NextResponse.redirect(`${base}/verify-email?status=error`);
  }
}
