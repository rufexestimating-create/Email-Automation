import { pool } from "./db";
import type { CampaignRow } from "./campaign";

/** Bytes of a transparent 1x1 GIF. */
export const PIXEL_GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[?::1\]?|0\.0\.0\.0)$|\.local$|^192\.168\.|^10\./i;

export interface TrackingEnv {
  /** Normalised TRACKING_BASE_URL, or null when unset/invalid. */
  baseUrl: string | null;
  /** True when baseUrl points at this PC / a private network (recipients cannot reach it). */
  isLocal: boolean;
}

export function trackingEnv(): TrackingEnv {
  const raw = (process.env.TRACKING_BASE_URL || "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return { baseUrl: null, isLocal: false };
    return { baseUrl: raw, isLocal: LOCAL_HOST.test(u.hostname) };
  } catch {
    return { baseUrl: null, isLocal: false };
  }
}

/** User agents of link scanners / mail security gateways; their hits are not a person. */
const SCANNER_UA = /(bot|crawler|spider|scanner|preview|proofpoint|mimecast|barracuda|symantec|forcepoint|trend micro|mailscanner|urlscan|safelinks|python-requests|curl\/|wget|go-http-client)/i;

/**
 * Records an open/click for the email with this token.
 * Returns false when the token is unknown (nothing is written).
 * Hits within 10 seconds of sending are marked automated: real people don't open that fast,
 * security gateways do.
 */
export async function recordEvent(token: string, kind: "open" | "click", linkIndex: number | null, userAgent: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return false;
  const ua = userAgent.slice(0, 300);
  const { rowCount } = await pool.query(
    `INSERT INTO email_events (send_log_id, kind, link_index, user_agent, automated)
     SELECT s.id, $2, $3, $4, ($5 OR now() - s.created_at < interval '10 seconds')
     FROM send_logs s
     WHERE s.token = $1
       AND (SELECT count(*) FROM email_events e WHERE e.send_log_id = s.id) < 300`,
    [token, kind, linkIndex, ua, SCANNER_UA.test(ua)]
  );
  return (rowCount ?? 0) > 0;
}

/** Looks up the original URL for link number `index` of this email (only http/https, from our own DB). */
export async function getLinkTarget(token: string, index: number): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token) || !Number.isInteger(index) || index < 0) return null;
  const { rows } = await pool.query("SELECT links ->> $2::int AS url FROM send_logs WHERE token = $1", [token, index]);
  const url: string | null = rows[0]?.url ?? null;
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export type TrackFilter = "all" | "opened" | "unopened" | "clicked" | "failed";
export const TRACK_FILTERS: TrackFilter[] = ["all", "opened", "unopened", "clicked", "failed"];

export interface TrackRow {
  id: number;
  recipient: string;
  sender: string | null;
  subject: string | null;
  status: "success" | "error";
  message: string | null;
  sent_at: string;
  tracked: boolean;
  opens: number;
  clicks: number;
  automated: number;
  first_open: string | null;
  last_open: string | null;
}

export interface Breakdown {
  name: string;
  sent: number;
  opened: number;
  clicked: number;
}

export interface TrackingOverview {
  tracking: { baseUrl: string | null; isLocal: boolean; opens: boolean; clicks: boolean; working: boolean };
  summary: { sent: number; failed: number; tracked: number; opened: number; clicked: number; openRate: number | null; clickRate: number | null };
  byTemplate: Breakdown[];
  bySender: Breakdown[];
  rows: TrackRow[];
  total: number;
  page: number;
  totalPages: number;
}

// One row per send, with its real (non-automated) open/click counts.
const BASE_CTE = `
  base AS (
    SELECT s.id, s.recipient, s.sender, s.subject, s.status, s.message, s.created_at AS sent_at,
           (s.token IS NOT NULL) AS tracked,
           count(e.id) FILTER (WHERE e.kind = 'open'  AND NOT e.automated)::int AS opens,
           count(e.id) FILTER (WHERE e.kind = 'click' AND NOT e.automated)::int AS clicks,
           count(e.id) FILTER (WHERE e.automated)::int AS automated,
           min(e.created_at) FILTER (WHERE e.kind = 'open' AND NOT e.automated) AS first_open,
           max(e.created_at) FILTER (WHERE e.kind = 'open' AND NOT e.automated) AS last_open
    FROM send_logs s
    LEFT JOIN email_events e ON e.send_log_id = s.id
    WHERE s.campaign_id = $1 AND s.recipient IS NOT NULL
    GROUP BY s.id
  )`;

const FILTER_SQL: Record<TrackFilter, string> = {
  all: "TRUE",
  opened: "status = 'success' AND opens > 0",
  unopened: "status = 'success' AND tracked AND opens = 0",
  clicked: "status = 'success' AND clicks > 0",
  failed: "status = 'error'",
};

export async function getTrackingOverview(
  campaign: CampaignRow,
  opts: { page: number; limit: number; filter: TrackFilter; search: string }
): Promise<TrackingOverview> {
  const env = trackingEnv();
  const where = [FILTER_SQL[opts.filter]];
  const params: (string | number)[] = [campaign.id];
  if (opts.search.trim()) {
    params.push(`%${opts.search.trim().toLowerCase()}%`);
    where.push(`lower(recipient) LIKE $${params.length}`);
  }
  const whereSql = where.join(" AND ");

  const [summary, byTemplate, bySender, rows, count] = await Promise.all([
    pool.query(
      `WITH ${BASE_CTE}
       SELECT count(*) FILTER (WHERE status = 'success')::int AS sent,
              count(*) FILTER (WHERE status = 'error')::int AS failed,
              count(*) FILTER (WHERE status = 'success' AND tracked)::int AS tracked,
              count(*) FILTER (WHERE status = 'success' AND opens > 0)::int AS opened,
              count(*) FILTER (WHERE status = 'success' AND clicks > 0)::int AS clicked
       FROM base`,
      [campaign.id]
    ),
    pool.query(
      `WITH ${BASE_CTE}
       SELECT coalesce(subject, '(no subject)') AS name, count(*)::int AS sent,
              count(*) FILTER (WHERE opens > 0)::int AS opened, count(*) FILTER (WHERE clicks > 0)::int AS clicked
       FROM base WHERE status = 'success' AND tracked GROUP BY 1 ORDER BY sent DESC, name LIMIT 20`,
      [campaign.id]
    ),
    pool.query(
      `WITH ${BASE_CTE}
       SELECT coalesce(sender, '(unknown)') AS name, count(*)::int AS sent,
              count(*) FILTER (WHERE opens > 0)::int AS opened, count(*) FILTER (WHERE clicks > 0)::int AS clicked
       FROM base WHERE status = 'success' AND tracked GROUP BY 1 ORDER BY sent DESC, name LIMIT 50`,
      [campaign.id]
    ),
    pool.query(
      `WITH ${BASE_CTE}
       SELECT * FROM base WHERE ${whereSql}
       ORDER BY sent_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, opts.limit, (opts.page - 1) * opts.limit]
    ),
    pool.query(`WITH ${BASE_CTE} SELECT count(*)::int AS n FROM base WHERE ${whereSql}`, params),
  ]);

  const s = summary.rows[0];
  const total: number = count.rows[0].n;
  const working = !!env.baseUrl && !env.isLocal && (campaign.track_opens || campaign.track_clicks);
  return {
    tracking: { baseUrl: env.baseUrl, isLocal: env.isLocal, opens: campaign.track_opens, clicks: campaign.track_clicks, working },
    summary: {
      ...s,
      openRate: s.tracked ? +((s.opened / s.tracked) * 100).toFixed(1) : null,
      clickRate: s.tracked ? +((s.clicked / s.tracked) * 100).toFixed(1) : null,
    },
    byTemplate: byTemplate.rows,
    bySender: bySender.rows,
    rows: rows.rows,
    total,
    page: opts.page,
    totalPages: Math.max(1, Math.ceil(total / opts.limit)),
  };
}
