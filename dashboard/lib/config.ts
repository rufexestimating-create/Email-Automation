import { pool } from "./db";
import { CampaignRow, ValidationError } from "./campaign";
import { trackingEnv } from "./tracking";
import { validTimezone } from "./timezone";

export interface Account {
  id: string;
  name: string;
  email: string;
  password: string;
}

export interface Template {
  id: string;
  subject: string;
  body: string;
}

export interface Campaign {
  name: string;
  signature_title: string;
  phone: string;
}

export interface Config {
  campaign: Campaign;
  accounts: Account[];
  templates: Template[];
  schedule: string[];
  emails_per_account: number;
  delay_seconds: number;
  track_opens: boolean;
  track_clicks: boolean;
  /** IANA name the schedule times are written in (e.g. Asia/Karachi). null = not set yet (UTC). */
  timezone: string | null;
  /** Read-only: from the TRACKING_BASE_URL server setting. */
  tracking_url?: { url: string | null; local: boolean };
}

// Only guards against typos (e.g. an extra zero); real use is never limited by these.
export const LIMITS = {
  emailsPerAccount: { min: 1, max: 1_000_000 },
  delaySeconds: { min: 0, max: 86_400 }, // up to 24 hours
};

export async function readConfig(campaign: CampaignRow): Promise<Config> {
  const [{ rows: accounts }, { rows: templates }] = await Promise.all([
    pool.query(
      "SELECT id, name, email, app_password FROM accounts WHERE campaign_id = $1 ORDER BY sort_order, id",
      [campaign.id]
    ),
    pool.query(
      "SELECT id, subject, body FROM templates WHERE campaign_id = $1 ORDER BY sort_order, id",
      [campaign.id]
    ),
  ]);

  return {
    campaign: {
      name: campaign.label ?? "",
      signature_title: campaign.signature_title ?? "",
      phone: campaign.phone ?? "",
    },
    accounts: accounts.map((a) => ({
      id: String(a.id),
      name: a.name,
      email: a.email,
      password: a.app_password,
    })),
    templates: templates.map((t) => ({
      id: String(t.id),
      subject: t.subject,
      body: t.body,
    })),
    schedule: campaign.schedule ?? [],
    emails_per_account: campaign.emails_per_account,
    delay_seconds: campaign.delay_seconds,
    track_opens: campaign.track_opens,
    track_clicks: campaign.track_clicks,
    timezone: campaign.timezone ?? null,
    tracking_url: { url: trackingEnv().baseUrl, local: trackingEnv().isLocal },
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function intInRange(v: unknown, label: string, { min, max }: { min: number; max: number }): number {
  // only real numbers or plain digit strings; never "" / true / null (which Number() turns into 0 or 1)
  const n = typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v.trim())) ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${label} must be a whole number (${min} or more${max < 1e7 ? `, up to ${max.toLocaleString("en-US")}` : ""})`);
  return n;
}

function cleanAccounts(list: unknown): { name: string; email: string; password: string }[] {
  if (!Array.isArray(list)) throw new ValidationError("Accounts must be a list");
  const seen = new Set<string>();
  return list.map((a, i) => {
    const name = str(a?.name, 200);
    const email = str(a?.email, 320).toLowerCase();
    const password = str(a?.password, 200);
    if (!name || !email || !password) throw new ValidationError(`Account #${i + 1}: name, Gmail and app password are required`);
    if (!EMAIL.test(email)) throw new ValidationError(`Account #${i + 1}: "${email}" is not a valid email address`);
    if (seen.has(email)) throw new ValidationError(`${email} is already added`);
    seen.add(email);
    return { name, email, password };
  });
}

function cleanTemplates(list: unknown): { subject: string; body: string }[] {
  if (!Array.isArray(list)) throw new ValidationError("Templates must be a list");
  return list.map((t, i) => {
    const subject = str(t?.subject, 500);
    const body = typeof t?.body === "string" ? t.body.trim().slice(0, 20000) : "";
    if (!subject || !body) throw new ValidationError(`Template #${i + 1}: subject and body are required`);
    return { subject, body };
  });
}

/** Applies only the fields present in `patch` to this campaign. */
export async function writeConfig(campaign: CampaignRow, patch: Partial<Config>): Promise<void> {
  let schedule = campaign.schedule ?? [];
  if (patch.schedule !== undefined) {
    if (!Array.isArray(patch.schedule) || !patch.schedule.every((s) => typeof s === "string" && HHMM.test(s))) {
      throw new ValidationError("Schedule must be a list of HH:MM times");
    }
    schedule = Array.from(new Set(patch.schedule)).sort();
  }

  const emailsPerAccount = patch.emails_per_account !== undefined
    ? intInRange(patch.emails_per_account, "Emails per account", LIMITS.emailsPerAccount)
    : campaign.emails_per_account;
  const delaySeconds = patch.delay_seconds !== undefined
    ? intInRange(patch.delay_seconds, "Delay", LIMITS.delaySeconds)
    : campaign.delay_seconds;

  const flag = (v: unknown, current: boolean) => (typeof v === "boolean" ? v : current);
  const trackOpens = flag(patch.track_opens, campaign.track_opens);
  const trackClicks = flag(patch.track_clicks, campaign.track_clicks);

  let timezone = campaign.timezone ?? null;
  if (patch.timezone !== undefined) {
    const tz = validTimezone(patch.timezone);
    if (!tz) throw new ValidationError("Unknown timezone. Pick one from the list (for example Asia/Karachi).");
    timezone = tz;
  }

  const info = patch.campaign;
  const accounts = patch.accounts !== undefined ? cleanAccounts(patch.accounts) : null;
  const templates = patch.templates !== undefined ? cleanTemplates(patch.templates) : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(
      `UPDATE campaigns SET
         label = $1, signature_title = $2, phone = $3,
         schedule = $4, emails_per_account = $5, delay_seconds = $6,
         track_opens = $7, track_clicks = $8, timezone = $9,
         updated_at = now()
       WHERE id = $10`,
      [
        info ? str(info.name, 200) : campaign.label,
        info ? str(info.signature_title, 200) : campaign.signature_title,
        info ? str(info.phone, 100) : campaign.phone,
        JSON.stringify(schedule),
        emailsPerAccount,
        delaySeconds,
        trackOpens,
        trackClicks,
        timezone,
        campaign.id,
      ]
    );

    if (accounts) {
      await client.query("DELETE FROM accounts WHERE campaign_id = $1", [campaign.id]);
      for (let i = 0; i < accounts.length; i++) {
        const a = accounts[i];
        await client.query(
          "INSERT INTO accounts (campaign_id, name, email, app_password, sort_order) VALUES ($1,$2,$3,$4,$5)",
          [campaign.id, a.name, a.email, a.password, i]
        );
      }
    }

    if (templates) {
      await client.query("DELETE FROM templates WHERE campaign_id = $1", [campaign.id]);
      for (let i = 0; i < templates.length; i++) {
        const t = templates[i];
        await client.query(
          "INSERT INTO templates (campaign_id, subject, body, sort_order) VALUES ($1,$2,$3,$4)",
          [campaign.id, t.subject, t.body, i]
        );
      }
    }

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function getCampaignTotals(campaign: CampaignRow): Promise<{ total: number; sent: number; schedule: string[] }> {
  const { rows } = await pool.query(
    `SELECT
       count(*)::int AS total,
       count(*) FILTER (WHERE status = 'sent')::int AS sent
     FROM contacts WHERE campaign_id = $1`,
    [campaign.id]
  );
  return { total: rows[0].total, sent: rows[0].sent, schedule: campaign.schedule ?? [] };
}
