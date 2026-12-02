export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { getUserById } from "@/lib/users";

export async function GET(req: NextRequest) {
  const session = await readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  const user = session ? await getUserById(session.id) : null;
  if (!user) {
    const res = NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
    return res;
  }
  return NextResponse.json({ ok: true, user });
}
