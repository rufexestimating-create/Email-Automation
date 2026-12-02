export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import { getBot } from "@/lib/botManager";

export async function GET(req: NextRequest) {
  try {
    const { id } = await currentCampaign();
    const offset = Math.max(0, parseInt(req.nextUrl.searchParams.get("offset") ?? "0", 10) || 0);
    return NextResponse.json(getBot(id).logs.slice(offset));
  } catch (e) {
    return apiError(e);
  }
}
