export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { apiError, currentCampaign } from "@/lib/campaign";
import { getBot } from "@/lib/botManager";
import { getCampaignTotals } from "@/lib/config";

export async function GET() {
  try {
    const campaign = await currentCampaign();
    const bot = getBot(campaign.id);
    const { total, sent, schedule } = await getCampaignTotals(campaign);

    const now = new Date();
    const hm: [number, number] = [now.getHours(), now.getMinutes()];
    const next =
      schedule.find((s) => {
        const [h, m] = s.split(":").map(Number);
        return hm[0] < h || (hm[0] === h && hm[1] < m);
      }) ?? (schedule.length > 0 ? schedule[0] + " (tomorrow)" : "No schedule set");

    return NextResponse.json({
      running: bot.running,
      sent,
      total,
      percent: total ? +((sent / total) * 100).toFixed(1) : 0,
      next_batch: next,
      log_count: bot.logs.length,
    });
  } catch (e) {
    return apiError(e);
  }
}
