import type { NextRequest } from "next/server";

interface Bucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __rateBuckets: Map<string, Bucket> | undefined;
}

const buckets = (global.__rateBuckets ??= new Map<string, Bucket>());

export function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

function live(key: string): Bucket | undefined {
  const b = buckets.get(key);
  if (b && b.resetAt <= Date.now()) {
    buckets.delete(key);
    return undefined;
  }
  return b;
}

export function isLimited(key: string, max: number): { limited: boolean; retryAfterSec: number } {
  const b = live(key);
  if (!b || b.count < max) return { limited: false, retryAfterSec: 0 };
  return { limited: true, retryAfterSec: Math.ceil((b.resetAt - Date.now()) / 1000) };
}

export function recordHit(key: string, windowMs: number): void {
  const b = live(key);
  if (b) b.count++;
  else buckets.set(key, { count: 1, resetAt: Date.now() + windowMs });
}

export function clearHits(key: string): void {
  buckets.delete(key);
}
