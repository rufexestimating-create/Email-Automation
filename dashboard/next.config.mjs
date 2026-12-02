import fs from "fs";
import path from "path";

// Values in .env.local must win over variables inherited from the terminal.
// (A terminal opened before .env.local changed can still carry an old DATABASE_URL,
// and Next.js would otherwise prefer that stale value.) The bot inherits these too.
const envFile = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {};

export default nextConfig;
