export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import {
  getContactsList,
  getContactsStats,
  getBatches,
  addBulkContacts,
  deleteContact,
  deleteBatch,
  renameBatch,
  resetSentToPending,
  resetContact,
  clearContactsByStatus,
} from "@/lib/contacts";

const STATUSES = ["all", "pending", "sent", "failed", "skipped"];

function intParam(v: string | null, def: number, min: number, max: number) {
  const n = parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

/** Positive whole number or null (= no batch selected). */
function idOrNull(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 && n < 2_147_483_647 ? n : null;
}

export async function GET(req: NextRequest) {
  try {
    const { id } = await currentCampaign();
    const q = req.nextUrl.searchParams;
    const page = intParam(q.get("page"), 1, 1, 1_000_000);
    const limit = intParam(q.get("limit"), 50, 1, 500);
    const status = STATUSES.includes(q.get("status") ?? "") ? q.get("status")! : "all";
    const search = (q.get("search") || "").slice(0, 200);
    const batch = idOrNull(q.get("batch"));

    const [listData, stats, viewStats, batches] = await Promise.all([
      getContactsList(id, page, limit, status, search, batch),
      getContactsStats(id),
      getContactsStats(id, batch),
      getBatches(id),
    ]);

    return NextResponse.json({ ...listData, stats, viewStats, batches });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { id } = await currentCampaign();
    const body = await req.json();

    if (body.action === "reset") {
      const count = await resetSentToPending(id, idOrNull(body.batch));
      return NextResponse.json({ ok: true, reset: count });
    }

    if (body.action === "reset_contact") {
      const contactId = idOrNull(body.id);
      if (!contactId) return NextResponse.json({ ok: false, error: "Contact id required" }, { status: 400 });
      const changed = await resetContact(id, contactId);
      return NextResponse.json({ ok: true, reset: changed ? 1 : 0 });
    }

    if (body.action === "rename_batch") {
      const batchId = idOrNull(body.id);
      if (!batchId) return NextResponse.json({ ok: false, error: "Batch id required" }, { status: 400 });
      const name = await renameBatch(id, batchId, body.name);
      return NextResponse.json({ ok: true, name });
    }

    if (Array.isArray(body.emails)) {
      const emails = body.emails.filter((e: unknown): e is string => typeof e === "string");
      const result = await addBulkContacts(id, emails, { name: body.batchName, source: body.source });
      return NextResponse.json({ ok: true, ...result });
    }

    if (typeof body.email === "string" && body.email.trim()) {
      const result = await addBulkContacts(id, [body.email.trim()], { name: body.batchName, source: body.source });
      return NextResponse.json({ ok: true, ...result });
    }

    return NextResponse.json({ ok: false, error: "Invalid request payload" }, { status: 400 });
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id: campaignId } = await currentCampaign();
    const body = await req.json().catch(() => ({}));
    const id = body.id || req.nextUrl.searchParams.get("id");
    const action = body.action || req.nextUrl.searchParams.get("action");
    const status = body.status || req.nextUrl.searchParams.get("status");

    if (action === "clear") {
      const count = await clearContactsByStatus(campaignId, STATUSES.includes(status) ? status : "all");
      return NextResponse.json({ ok: true, cleared: count });
    }

    if (action === "delete_batch") {
      const batchId = idOrNull(id);
      if (!batchId) return NextResponse.json({ ok: false, error: "Batch id required" }, { status: 400 });
      const count = await deleteBatch(campaignId, batchId);
      return NextResponse.json({ ok: true, deleted: count });
    }

    const contactId = idOrNull(id);
    if (contactId) {
      await deleteContact(campaignId, contactId);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "id or action required" }, { status: 400 });
  } catch (e) {
    return apiError(e);
  }
}
