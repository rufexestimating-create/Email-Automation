import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { GUEST_ONLY_PAGES, EMAIL_LINK_PAGES } from "@/lib/authPages";

const PUBLIC_API = [
  "/api/auth/login", "/api/auth/signup", "/api/auth/logout",
  "/api/auth/forgot-password", "/api/auth/reset-password",
  "/api/auth/verify-email", "/api/auth/resend-verification",
];
// Opened by email recipients, who are not signed in. Every URL carries an unguessable per-email token.
const PUBLIC_PREFIXES = ["/api/t/"];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC_API.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (EMAIL_LINK_PAGES.includes(pathname)) return NextResponse.next();

  const user = await readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);

  if (GUEST_ONLY_PAGES.includes(pathname)) {
    if (!user) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (user) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff|woff2)$).*)"],
};
