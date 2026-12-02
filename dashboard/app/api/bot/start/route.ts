export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import { startBot } from "@/lib/botManager";

export async function POST() {
  try {
    return NextResponse.json(startBot(await currentCampaign()));
  } catch (e) {
    return apiError(e);
  }
}
