"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface Status { running: boolean; sent: number; total: number; percent: number; next_batch: string; timezone?: string; now?: string; timezone_set?: boolean; }
interface LogEntry { time: string; msg: string; }

function logColor(msg: string) {
  if (msg.includes("[SUCCESS]")) return "#4ade80";
  if (msg.includes("[ERROR]") || msg.includes("[LOGIN ERROR]")) return "#f87171";
  if (msg.includes("[WARNING]") || msg.includes("[SKIPPED]") || msg.includes("[RECONNECTING]")) return "#fbbf24";
  if (msg.startsWith("---") || msg.includes("Connected") || msg.includes("Loaded") || msg.includes("Scheduler")) return "#60a5fa";
  return "var(--muted)";
}

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (value === 0) { setDisplay(0); return; }
    const steps = 30, step = value / steps;
    let cur = 0, i = 0;
    const t = setInterval(() => {
      i++; cur += step;
      setDisplay(i >= steps ? value : Math.floor(cur));
      if (i >= steps) clearInterval(t);
    }, 20);
    return () => clearInterval(t);
  }, [value]);
  return <>{display.toLocaleString()}</>;
}

const STATS = [
  { key: "sent" as const,         label: "Emails Sent",       sub: "this campaign",        icon: "✉",  grad: "linear-gradient(135deg,#5b5ef4,#818cf8)" },
  { key: "total" as const,        label: "Total Contacts",    sub: "in CSV file",          icon: "👥", grad: "linear-gradient(135deg,#8b5cf6,#a78bfa)" },
  { key: "remaining" as const,    label: "Remaining",         sub: "to be processed",      icon: "⏳", grad: "linear-gradient(135deg,#f59e0b,#fbbf24)" },
  { key: "percent" as const,      label: "Progress",          sub: "campaign completion",  icon: "📊", grad: "linear-gradient(135deg,#22c55e,#4ade80)" },
];

export default function Dashboard() {
  const [status, setStatus] = useState<Status>({ running: false, sent: 0, total: 0, percent: 0, next_batch: "—" });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [msg, setMsg] = useState({ text: "", ok: true });
  const [autoScroll, setAutoScroll] = useState(true);
  const [logPage, setLogPage] = useState(1);
  const logRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const LOGS_PER_PAGE = 100;

  const notify = (text: string, ok = true) => { setMsg({ text, ok }); setTimeout(() => setMsg({ text: "", ok: true }), 4000); };

  async function startBot() {
    const r = await fetch("/api/bot/start", { method: "POST" });
    const d = await r.json();
    notify(d.ok ? "Bot started successfully!" : d.msg, d.ok);
  }
  async function stopBot() {
    await fetch("/api/bot/stop", { method: "POST" });
    notify("Bot has been stopped.", false);
  }

  useEffect(() => {
    const poll = async () => {
      try { const r = await fetch("/api/bot/status"); setStatus(await r.json()); } catch {}
    };
    const pollLogs = async () => {
      try {
        const r = await fetch(`/api/bot/logs?offset=${offsetRef.current}`);
        const entries: LogEntry[] = await r.json();
        if (!entries.length) return;
        setLogs((p) => [...p, ...entries]);
        offsetRef.current += entries.length;
      } catch {}
    };
    poll(); pollLogs();
    const s1 = setInterval(poll, 3000);
    const s2 = setInterval(pollLogs, 2000);
    return () => { clearInterval(s1); clearInterval(s2); };
  }, []);

  useEffect(() => {
    if (autoScroll && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs, autoScroll]);

  const pct = status.total ? Math.min(100, (status.sent / status.total) * 100) : 0;
  const remaining = status.total - status.sent;

  const statValues: Record<string, number | string> = {
    sent: status.sent,
    total: status.total,
    remaining,
    percent: status.percent,
  };

  // Log pagination
  const totalPages = Math.max(1, Math.ceil(logs.length / LOGS_PER_PAGE));
  const pagedLogs = logs.slice((logPage - 1) * LOGS_PER_PAGE, logPage * LOGS_PER_PAGE);
  useEffect(() => { setLogPage(totalPages); }, [logs.length, totalPages]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-7">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fadeUp">
        <div>
          <h1 className="text-3xl font-black tracking-tight" style={{ color: "var(--fg)" }}>Campaign Dashboard</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>Real-time monitoring for your email outreach</p>
        </div>
        <div className={status.running ? "pill-running" : "pill-idle"}>
          <span className={`w-2.5 h-2.5 rounded-full ${status.running ? "animate-pulse" : ""}`}
                style={{ background: status.running ? "var(--green)" : "var(--muted)" }} />
          {status.running ? "Bot Running" : "Idle — Waiting"}
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {STATS.map((s, i) => (
          <div key={s.key} className={`card p-5 relative overflow-hidden animate-fadeUp delay-${i + 1}00`}>
            {/* Gradient glow bg */}
            <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full opacity-15 blur-xl"
                 style={{ background: s.grad }} />
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--muted)" }}>{s.label}</span>
                <span className="text-lg">{s.icon}</span>
              </div>
              <div className="text-3xl font-black tabular-nums" style={{ color: "var(--fg)" }}>
                {s.key === "percent"
                  ? `${status.percent}%`
                  : <AnimatedNumber value={statValues[s.key] as number} />}
              </div>
              <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>{s.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Progress */}
      <div className="card p-6 animate-fadeUp delay-200">
        <div className="flex justify-between items-center mb-4">
          <span className="font-bold text-base" style={{ color: "var(--fg)" }}>Campaign Progress</span>
          <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--muted)" }}>
            {status.sent.toLocaleString()} / {status.total.toLocaleString()}
          </span>
        </div>
        <div className="relative h-4 rounded-full overflow-hidden" style={{ background: "var(--surface2)", border: "1px solid var(--border)" }}>
          <div className="absolute inset-y-0 left-0 rounded-full transition-all duration-1000"
               style={{ width: `${pct}%`, background: "linear-gradient(90deg,#5b5ef4,#3b82f6,#22c55e)",
                        boxShadow: pct > 0 ? "0 0 20px rgba(91,94,244,.5)" : "none" }} />
          {/* Shimmer */}
          {status.running && pct > 0 && (
            <div className="absolute inset-y-0 rounded-full opacity-40" style={{
              width: `${pct}%`, background: "linear-gradient(90deg,transparent,rgba(255,255,255,.4),transparent)",
              backgroundSize: "200% 100%", animation: "shimmer 1.5s infinite"
            }} />
          )}
        </div>
        <div className="flex justify-between mt-2 text-xs font-medium" style={{ color: "var(--muted)" }}>
          <span>0</span>
          {pct > 0 && (
            <span className="font-bold" style={{ color: "var(--accent)" }}>{pct.toFixed(1)}% complete</span>
          )}
          <span>{status.total.toLocaleString()}</span>
        </div>
      </div>

      {/* Control panel */}
      <div className="card p-6 animate-fadeUp delay-300">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: "var(--muted)" }}>Next Scheduled Batch</p>
            <p className="text-4xl font-black tabular-nums" style={{ color: "var(--fg)" }}>{status.next_batch}</p>
            {status.now && (
              <p className="text-xs mt-1.5" style={{ color: "var(--muted)" }}>
                Time now: <b style={{ color: "var(--fg)" }}>{status.now}</b>
                {status.running && <> · stops automatically after all scheduled times</>}
              </p>
            )}
          </div>
          <div className="sm:ml-auto flex flex-wrap items-center gap-3">
            {/* Straight to the paste box on the Contacts page. Stands out when there are no emails yet. */}
            <Link href="/contacts#import" className={`${status.total === 0 ? "btn-primary" : "btn-ghost"} text-sm`}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
              Add Emails
            </Link>
            {!status.running ? (
              <button onClick={startBot} className="btn-primary text-sm">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                Start Bot
              </button>
            ) : (
              <button onClick={stopBot} className="btn-danger text-sm">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>
                Stop Bot
              </button>
            )}
            {msg.text && (
              <span className="text-sm font-semibold px-4 py-2 rounded-xl" style={{
                background: msg.ok ? "color-mix(in srgb, var(--green) 12%, transparent)" : "color-mix(in srgb, var(--red) 12%, transparent)",
                color: msg.ok ? "var(--green)" : "var(--red)",
                border: `1px solid color-mix(in srgb, ${msg.ok ? "var(--green)" : "var(--red)"} 25%, transparent)`
              }}>{msg.text}</span>
            )}
          </div>
        </div>
      </div>

      {/* Live Logs */}
      <div className="card overflow-hidden animate-fadeUp delay-400">
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex items-center gap-3">
            <span className="font-bold" style={{ color: "var(--fg)" }}>Live Logs</span>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ background: "var(--surface2)", color: "var(--muted)", border: "1px solid var(--border)" }}>
              {logs.length} entries
            </span>
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none" style={{ color: "var(--muted)" }}>
              <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} className="accent-indigo-500" />
              Auto-scroll
            </label>
            <button onClick={() => { setLogs([]); offsetRef.current = 0; setLogPage(1); }}
                    className="text-xs font-semibold transition-opacity hover:opacity-60" style={{ color: "var(--muted)" }}>Clear</button>
          </div>
        </div>

        {/* Log content */}
        <div ref={logRef} className="font-mono text-xs h-72 overflow-y-auto px-6 py-4 space-y-1"
             style={{ background: "color-mix(in srgb, var(--bg) 60%, var(--surface))" }}>
          {logs.length === 0
            ? <span style={{ color: "var(--muted)" }}>Waiting for bot to start…</span>
            : pagedLogs.map((l, i) => (
              <div key={i} className="flex gap-4 leading-5">
                <span className="shrink-0 w-16 tabular-nums" style={{ color: "var(--muted)", opacity: .5 }}>{l.time}</span>
                <span style={{ color: logColor(l.msg) }}>{l.msg}</span>
              </div>
            ))
          }
        </div>

        {/* Log Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-3" style={{ borderTop: "1px solid var(--border)" }}>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Page {logPage} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button onClick={() => setLogPage((p) => Math.max(1, p - 1))} disabled={logPage === 1}
                      className="btn-ghost text-xs px-3 py-1.5 disabled:opacity-30">← Prev</button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const p = Math.max(1, Math.min(totalPages - 4, logPage - 2)) + i;
                return (
                  <button key={p} onClick={() => setLogPage(p)}
                    className="w-8 h-8 rounded-lg text-xs font-bold transition-all"
                    style={{ background: logPage === p ? "var(--accent)" : "var(--surface2)", color: logPage === p ? "#fff" : "var(--muted)", border: "1px solid var(--border)" }}>
                    {p}
                  </button>
                );
              })}
              <button onClick={() => setLogPage((p) => Math.min(totalPages, p + 1))} disabled={logPage === totalPages}
                      className="btn-ghost text-xs px-3 py-1.5 disabled:opacity-30">Next →</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
