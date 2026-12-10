import type { NextRequest } from "next/server";
import { trackingEnv } from "./tracking";

/** Never built from request headers: a forged Host/Origin would send the victim's link to another site. */
export function appUrl(req: NextRequest): string {
  const fromEnv = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  return fromEnv || trackingEnv().baseUrl || req.nextUrl.origin;
}
