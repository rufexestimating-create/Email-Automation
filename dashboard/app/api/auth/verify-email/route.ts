export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { consumeVerificationToken } from "@/lib/verificationTokens";
import { appUrl } from "@/lib/appUrl";

/** Opened from the emailed link. Marks the address confirmed, then sends the person to the login page. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  // Behind the reverse proxy the request origin is the private bind address, which no browser can reach.
  const to = (status: string) => NextResponse.redirect(`${appUrl(req)}/verify-email?status=${status}`);

  try {
    const user = await consumeVerificationToken(token);
    return to(user ? "ok" : "invalid");
  } catch (e) {
    console.error("[verify-email]", e instanceof Error ? e.message : e);
    return to("error");
  }
}
