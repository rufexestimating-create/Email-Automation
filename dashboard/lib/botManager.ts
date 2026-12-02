import { ChildProcess, spawn } from "child_process";
import path from "path";
import { pool } from "./db";
import type { CampaignRow } from "./campaign";
import { clockIn } from "./timezone";

export interface LogEntry {
  time: string;
  msg: string;
}

interface BotState {
  process: ChildProcess | null;
  logs: LogEntry[];
  running: boolean;
  /** Timezone used for the time shown on each log line. */
  tz?: string | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __bots: Map<number, BotState> | undefined;
  // eslint-disable-next-line no-var
  var __botState: BotState | undefined; // old single-bot state (before per-user bots)
}

// The old version ran one shared bot for the test campaign. Stop it so it can't keep sending.
if (global.__botState?.process) {
  global.__botState.process.kill();
  global.__botState = undefined;
}

// One bot per campaign (= per user), keyed by campaign id. Survives Next.js hot reloads.
const bots: Map<number, BotState> = global.__bots ?? (global.__bots = new Map());

export function getBot(campaignId: number): BotState {
  let bot = bots.get(campaignId);
  if (!bot) {
    bot = { process: null, logs: [], running: false };
    bots.set(campaignId, bot);
  }
  return bot;
}

const SCRIPT = path.join(process.cwd(), "..", "bot_runner.py");
const CWD = path.join(process.cwd(), "..");

function log(bot: BotState, msg: string) {
  bot.logs.push({ time: clockIn(bot.tz), msg });
  if (bot.logs.length > 1000) bot.logs = bot.logs.slice(-1000);
}

async function markOpenRunsStopped(campaignId: number) {
  await pool.query(
    "UPDATE runs SET ended_at = now(), status = 'stopped' WHERE ended_at IS NULL AND campaign_id = $1",
    [campaignId]
  );
}

export function startBot(campaign: CampaignRow): { ok: boolean; msg?: string } {
  const bot = getBot(campaign.id);
  if (bot.running) return { ok: false, msg: "Bot is already running" };

  bot.logs = [];
  bot.running = true;
  bot.tz = campaign.timezone;

  const proc = spawn("python", ["-u", SCRIPT, campaign.key], { cwd: CWD });
  bot.process = proc;

  proc.stdout.on("data", (chunk: Buffer) => {
    chunk.toString().split(/\r?\n/).filter((l) => l.trim()).forEach((line) => log(bot, line.trim()));
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    chunk.toString().split(/\r?\n/).filter((l) => l.trim()).forEach((line) => log(bot, "[ERROR] " + line.trim()));
  });

  proc.on("error", (err) => {
    log(bot, `[ERROR] Could not start Python: ${err.message}`);
    bot.running = false;
    bot.process = null;
  });

  proc.on("close", (code) => {
    if (bot.process !== proc) return;
    log(bot, `--- Bot exited (code ${code}) ---`);
    bot.running = false;
    bot.process = null;
    markOpenRunsStopped(campaign.id).catch(() => {});
  });

  return { ok: true };
}

export function stopBot(campaign: CampaignRow): void {
  const bot = getBot(campaign.id);
  const proc = bot.process;
  bot.running = false;
  bot.process = null;
  if (proc) {
    proc.kill();
    log(bot, "--- Bot stopped by user ---");
  }
  markOpenRunsStopped(campaign.id).catch(() => {});
}
