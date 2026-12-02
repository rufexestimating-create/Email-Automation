import { pool } from "./db";
import { ValidationError } from "./campaign";

export interface ContactRow {
  id: number;
  email: string;
  status: "pending" | "sent" | "failed" | "skipped";
  sent_at: string | null;
  created_at: string;
  batch_id: number | null;
  batch_name: string | null;
}

export interface ContactsStats {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  skipped: number;
}

/** One import (pasted list or CSV file). */
export interface BatchRow {
  id: number;
  name: string;
  source: string;
  created_at: string;
  total: number;
  sent: number;
  pending: number;
  failed: number;
}

export const BATCH_NAME_MAX = 80;

const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, BATCH_NAME_MAX) : "");

export async function getContactsStats(campaignId: number, batchId: number | null = null): Promise<ContactsStats> {
  const { rows } = await pool.query(
    `SELECT
       count(*)::int AS total,
       count(*) FILTER (WHERE status = 'pending')::int AS pending,
       count(*) FILTER (WHERE status = 'sent')::int AS sent,
       count(*) FILTER (WHERE status = 'failed')::int AS failed,
       count(*) FILTER (WHERE status = 'skipped')::int AS skipped
     FROM contacts WHERE campaign_id = $1 AND ($2::int IS NULL OR batch_id = $2)`,
    [campaignId, batchId]
  );
  return rows[0];
}

export async function getBatches(campaignId: number): Promise<BatchRow[]> {
  // Inner join: a batch whose contacts were all deleted simply disappears from the list.
  const { rows } = await pool.query(
    `SELECT b.id, b.name, b.source, b.created_at,
            count(c.id)::int AS total,
            count(*) FILTER (WHERE c.status = 'sent')::int AS sent,
            count(*) FILTER (WHERE c.status = 'pending')::int AS pending,
            count(*) FILTER (WHERE c.status IN ('failed', 'skipped'))::int AS failed
     FROM contact_batches b
     JOIN contacts c ON c.batch_id = b.id
     WHERE b.campaign_id = $1
     GROUP BY b.id
     ORDER BY b.created_at DESC, b.id DESC
     LIMIT 300`,
    [campaignId]
  );
  return rows;
}

export async function getContactsList(
  campaignId: number,
  page = 1,
  limit = 50,
  statusFilter?: string,
  search?: string,
  batchId: number | null = null
): Promise<{ contacts: ContactRow[]; total: number; page: number; totalPages: number }> {
  const offset = (page - 1) * limit;

  const conditions: string[] = ["c.campaign_id = $1"];
  const params: (string | number)[] = [campaignId];

  if (batchId !== null) {
    params.push(batchId);
    conditions.push(`c.batch_id = $${params.length}`);
  }

  if (statusFilter && statusFilter !== "all") {
    params.push(statusFilter);
    conditions.push(`c.status = $${params.length}`);
  }

  if (search && search.trim()) {
    params.push(`%${search.trim().toLowerCase()}%`);
    conditions.push(`LOWER(c.email) LIKE $${params.length}`);
  }

  const whereClause = conditions.join(" AND ");

  const countQuery = `SELECT count(*)::int AS count FROM contacts c WHERE ${whereClause}`;
  const dataQuery = `
    SELECT c.id, c.email, c.status, c.sent_at, c.created_at, c.batch_id, b.name AS batch_name
    FROM contacts c
    LEFT JOIN contact_batches b ON b.id = c.batch_id
    WHERE ${whereClause}
    ORDER BY c.sort_order ASC, c.id ASC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;

  const [{ rows: countRows }, { rows: contactRows }] = await Promise.all([
    pool.query(countQuery, params),
    pool.query(dataQuery, [...params, limit, offset]),
  ]);

  const total = countRows[0]?.count ?? 0;
  return {
    contacts: contactRows,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/**
 * Adds a list of emails as one new batch. Duplicates (already in this campaign) are skipped.
 * If nothing new was added, no batch is created.
 */
export async function addBulkContacts(
  campaignId: number,
  rawEmails: string[],
  opts: { name?: unknown; source?: unknown } = {}
): Promise<{ added: number; skipped: number; total: number; batch: { id: number; name: string } | null }> {
  // Clean, validate and deduplicate email list
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const validEmails = Array.from(
    new Set(
      rawEmails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length <= 320 && emailRegex.test(e))
    )
  );

  if (validEmails.length === 0) {
    return { added: 0, skipped: 0, total: 0, batch: null };
  }

  const source = opts.source === "csv" ? "csv" : "paste";
  const name =
    cleanName(opts.name) ||
    `Import ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: maxRows } = await client.query(
      "SELECT coalesce(max(sort_order), 0)::int AS max_sort FROM contacts WHERE campaign_id = $1",
      [campaignId]
    );
    const { rows: batchRows } = await client.query(
      "INSERT INTO contact_batches (campaign_id, name, source) VALUES ($1, $2, $3) RETURNING id",
      [campaignId, name, source]
    );
    const batchId: number = batchRows[0].id;

    // One statement for the whole list (keeps the pasted order).
    const res = await client.query(
      `INSERT INTO contacts (campaign_id, email, status, sort_order, batch_id)
       SELECT $1, t.e, 'pending', $2::int + t.ord, $3
       FROM unnest($4::text[]) WITH ORDINALITY AS t(e, ord)
       ON CONFLICT (campaign_id, email) DO NOTHING`,
      [campaignId, maxRows[0].max_sort, batchId, validEmails]
    );
    const added = res.rowCount ?? 0;

    if (added === 0) await client.query("DELETE FROM contact_batches WHERE id = $1", [batchId]);
    await client.query("COMMIT");

    return {
      added,
      skipped: validEmails.length - added,
      total: validEmails.length,
      batch: added > 0 ? { id: batchId, name } : null,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Removes batches that no longer have any contacts. */
async function removeEmptyBatches(campaignId: number): Promise<void> {
  await pool.query(
    `DELETE FROM contact_batches b
     WHERE b.campaign_id = $1 AND NOT EXISTS (SELECT 1 FROM contacts c WHERE c.batch_id = b.id)`,
    [campaignId]
  );
}

export async function deleteContact(campaignId: number, id: number): Promise<void> {
  await pool.query("DELETE FROM contacts WHERE id = $1 AND campaign_id = $2", [id, campaignId]);
  await removeEmptyBatches(campaignId);
}

/** Deletes a whole batch together with its contacts. Returns how many contacts were removed. */
export async function deleteBatch(campaignId: number, batchId: number): Promise<number> {
  const res = await pool.query("DELETE FROM contacts WHERE campaign_id = $1 AND batch_id = $2", [campaignId, batchId]);
  await pool.query("DELETE FROM contact_batches WHERE id = $1 AND campaign_id = $2", [batchId, campaignId]);
  return res.rowCount ?? 0;
}

export async function renameBatch(campaignId: number, batchId: number, name: unknown): Promise<string> {
  const clean = cleanName(name);
  if (!clean) throw new ValidationError("Batch name cannot be empty");
  const res = await pool.query("UPDATE contact_batches SET name = $1 WHERE id = $2 AND campaign_id = $3", [clean, batchId, campaignId]);
  if (!res.rowCount) throw new ValidationError("Batch not found");
  return clean;
}

/** Puts ONE contact back to "pending" so the bot sends to it again. Returns false if it was not found / already pending. */
export async function resetContact(campaignId: number, contactId: number): Promise<boolean> {
  const res = await pool.query(
    "UPDATE contacts SET status = 'pending', sent_at = NULL WHERE id = $1 AND campaign_id = $2 AND status != 'pending'",
    [contactId, campaignId]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function resetSentToPending(campaignId: number, batchId: number | null = null): Promise<number> {
  const res = await pool.query(
    `UPDATE contacts SET status = 'pending', sent_at = NULL
     WHERE campaign_id = $1 AND status != 'pending' AND ($2::int IS NULL OR batch_id = $2)`,
    [campaignId, batchId]
  );
  return res.rowCount ?? 0;
}

export async function clearContactsByStatus(campaignId: number, status?: string): Promise<number> {
  let query = "DELETE FROM contacts WHERE campaign_id = $1";
  const params: (string | number)[] = [campaignId];
  if (status && status !== "all") {
    query += " AND status = $2";
    params.push(status);
  }
  const res = await pool.query(query, params);
  await removeEmptyBatches(campaignId);
  return res.rowCount ?? 0;
}
