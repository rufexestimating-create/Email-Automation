import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

// Tables live in this schema. "public" = local Postgres (default),
// "power_automation" = shared Supabase project (keeps your other data untouched).
const SCHEMA = (process.env.DB_SCHEMA || "public").replace(/[^a-zA-Z0-9_]/g, "");

function makePool(): Pool {
  const url = process.env.DATABASE_URL || "";
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  const pool = new Pool({
    connectionString: url,
    ssl: isLocal ? undefined : { rejectUnauthorized: false }, // Supabase needs SSL
    // Small and short-lived: a hosted pooler only allows a handful of connections in total,
    // and every browser tab polls the API every few seconds.
    max: process.env.VERCEL ? 1 : 3,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 15000,
    // Set at connection start-up, so every query on every connection uses the right schema.
    options: `-c search_path=${SCHEMA},public`,
  });
  // A dropped idle connection must not crash the whole server.
  pool.on("error", (err) => console.error("pg pool error:", err.message));
  return pool;
}

export const pool = global.__pgPool ?? (global.__pgPool = makePool());
