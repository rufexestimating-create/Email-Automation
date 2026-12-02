import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "pa_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

const ISSUER = "power-automation";

export interface SessionUser {
  id: number;
  email: string;
  name: string;
}

function secret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET must be set in .env.local (32+ characters)");
  return new TextEncoder().encode(s);
}

export async function createSessionToken(u: SessionUser): Promise<string> {
  return new SignJWT({ email: u.email, name: u.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(u.id))
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(secret());
}

export async function readSessionToken(token?: string): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer: ISSUER, algorithms: ["HS256"] });
    const id = Number(payload.sub);
    if (!Number.isInteger(id)) return null;
    return { id, email: String(payload.email), name: String(payload.name) };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE,
};
