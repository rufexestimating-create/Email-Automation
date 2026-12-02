export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import { stopBot } from "@/lib/botManager";

export async function POST() {
  try {
    stopBot(await currentCampaign());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
