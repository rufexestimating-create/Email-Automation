import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { pool } from "./db";
import { readSessionToken, SESSION_COOKIE } from "./session";

/** One row of `campaigns`. Every signed-in user owns exactly one. */
export interface CampaignRow {
  id: number;
  key: string;
  label: string;
  signature_title: string | null;
  phone: string | null;
  schedule: string[];
  emails_per_account: number;
  delay_seconds: number;
  user_id: number;
  track_opens: boolean;
  track_clicks: boolean;
  timezone: string | null;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Not signed in");
  }
}

async function currentUserId(): Promise<number> {
  const session = await readSessionToken(cookies().get(SESSION_COOKIE)?.value);
  if (!session) throw new UnauthorizedError();
  return session.id;
}

/** Bad input from the user; shown to them as-is with HTTP 400. */
export class ValidationError extends Error {}

/** Returns the user's campaign, creating an empty one on first use. */
export async function getUserCampaign(userId: number): Promise<CampaignRow> {
  const select = () => pool.query<CampaignRow>("SELECT * FROM campaigns WHERE user_id = $1", [userId]);

  const existing = await select();
  if (existing.rows[0]) return existing.rows[0];

  // New user: fresh campaign with no accounts/templates/contacts and an empty schedule.
  // The SELECT FROM users guards against tokens for deleted users.
  await pool.query(
    `INSERT INTO campaigns (key, label, user_id)
     SELECT 'user-' || id, '', id FROM users WHERE id = $1
     ON CONFLICT DO NOTHING`,
    [userId]
  );
  const created = await select();
  if (!created.rows[0]) throw new UnauthorizedError();
  return created.rows[0];
}

const campaignIdCache = new Map<number, number>();

/** Just the campaign id of the signed-in user (cached: a user's campaign never changes). */
export async function currentCampaignId(): Promise<number> {
  const userId = await currentUserId();
  const cached = campaignIdCache.get(userId);
  if (cached !== undefined) return cached;
  const id = (await getUserCampaign(userId)).id;
  campaignIdCache.set(userId, id);
  return id;
}

/** The signed-in user's campaign. Throws UnauthorizedError if there is no valid session. */
export async function currentCampaign(): Promise<CampaignRow> {
  return getUserCampaign(await currentUserId());
}

/** Standard JSON error for API routes. */
export function apiError(e: unknown) {
  if (e instanceof UnauthorizedError) {
    return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  }
  if (e instanceof ValidationError) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
  console.error(e);
  const msg = e instanceof Error ? e.message : String(e);
  return NextResponse.json({ ok: false, error: msg }, { status: 500 });
}
