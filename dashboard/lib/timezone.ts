/** Returns a clean IANA timezone name (e.g. "Asia/Karachi") or null if it is not valid. */
export function validTimezone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.trim();
  // IANA names only (Python's zoneinfo in the bot must understand it too): no offsets like "+05:00".
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(name)) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return null;
  }
}

/** "HH:MM" (24h, zero padded) on the clock of the given timezone; UTC when unset. */
export function hhmmIn(tz: string | null | undefined, date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz || "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

/** "HH:MM:SS" on the clock of the given timezone (used for log lines). */
export function clockIn(tz: string | null | undefined, date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz || "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).format(date);
}
