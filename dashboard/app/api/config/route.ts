export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { apiError, currentCampaign, getUserCampaign } from "@/lib/campaign";
import { readConfig, writeConfig } from "@/lib/config";

export async function GET() {
  try {
    return NextResponse.json(await readConfig(await currentCampaign()));
  } catch (e) {
    return apiError(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const campaign = await currentCampaign();
    const body = await req.json();
    await writeConfig(campaign, body);
    const fresh = await getUserCampaign(campaign.user_id);
    return NextResponse.json({ ok: true, config: await readConfig(fresh) });
  } catch (e) {
    return apiError(e);
  }
}
