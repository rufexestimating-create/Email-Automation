export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import { getTrackingOverview, TRACK_FILTERS, TrackFilter } from "@/lib/tracking";

export async function GET(req: NextRequest) {
  try {
    const campaign = await currentCampaign();
    const q = req.nextUrl.searchParams;
    const page = Math.max(1, parseInt(q.get("page") ?? "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(q.get("limit") ?? "25", 10) || 25));
    const f = q.get("filter") ?? "all";
    const filter: TrackFilter = (TRACK_FILTERS as string[]).includes(f) ? (f as TrackFilter) : "all";
    const search = (q.get("search") ?? "").slice(0, 200);
    return NextResponse.json(await getTrackingOverview(campaign, { page, limit, filter, search }));
  } catch (e) {
    return apiError(e);
  }
}
