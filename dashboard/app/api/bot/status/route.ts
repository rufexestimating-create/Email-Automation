export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import { getBot } from "@/lib/botManager";
import { getCampaignTotals } from "@/lib/config";
import { hhmmIn } from "@/lib/timezone";

export async function GET() {
  try {
    const campaign = await currentCampaign();
    const bot = getBot(campaign.id);
    const { total, sent, schedule } = await getCampaignTotals(campaign);

    // "Now" is read on the USER's clock (their timezone), never the server's.
    const now = hhmmIn(campaign.timezone);
    const upcoming = [...schedule].sort().find((s) => s > now);
    const next = upcoming ?? (schedule.length > 0 ? [...schedule].sort()[0] + " (tomorrow)" : "No schedule set");

    return NextResponse.json({
      running: bot.running,
      sent,
      total,
      percent: total ? +((sent / total) * 100).toFixed(1) : 0,
      next_batch: next,
      timezone: campaign.timezone ?? "UTC",
      timezone_set: !!campaign.timezone,
      now,
      log_count: bot.logs.length,
    });
  } catch (e) {
    return apiError(e);
  }
}
