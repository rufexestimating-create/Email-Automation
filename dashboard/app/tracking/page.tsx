"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Filter = "all" | "opened" | "unopened" | "clicked" | "failed";

interface Row {
  id: number; recipient: string; sender: string | null; subject: string | null;
  status: "success" | "error"; message: string | null; sent_at: string; tracked: boolean;
  opens: number; clicks: number; automated: number; first_open: string | null; last_open: string | null;
}
interface Breakdown { name: string; sent: number; opened: number; clicked: number }
interface Overview {
  tracking: { baseUrl: string | null; isLocal: boolean; opens: boolean; clicks: boolean; working: boolean };
  summary: { sent: number; failed: number; tracked: number; opened: number; clicked: number; openRate: number | null; clickRate: number | null };
  byTemplate: Breakdown[]; bySender: Breakdown[];
  rows: Row[]; total: number; page: number; totalPages: number;
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" }, { key: "opened", label: "Opened" }, { key: "unopened", label: "Not opened" },
  { key: "clicked", label: "Clicked" }, { key: "failed", label: "Failed" },
];

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(0)}%` : "—");

function Badge({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap"
      style={{ color, background: `color-mix(in srgb, ${color} 13%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 28%, transparent)` }}>
      {children}
    </span>
  );
}

function rowBadge(r: Row) {
  if (r.status === "error") return <Badge color="#ef4444">Failed</Badge>;
  if (!r.tracked) return <Badge color="#94a3b8">Not tracked</Badge>;
  if (r.clicks > 0) return <Badge color="#8b5cf6">Clicked</Badge>;
  if (r.opens > 0) return <Badge color="#22c55e">Opened</Badge>;
  return <Badge color="#f59e0b">Not opened yet</Badge>;
}

function Banner({ t }: { t: Overview["tracking"] }) {
  let color = "#22c55e", title = "Tracking is working", text = `Opens and clicks are recorded through ${t.baseUrl}.`;
  if (!t.opens && !t.clicks) {
    color = "#94a3b8"; title = "Tracking is switched off"; text = "Turn it on in Settings to start recording opens and clicks. Emails currently go out as plain text.";
  } else if (!t.baseUrl) {
    color = "#f59e0b"; title = "Tracking address not set";
    text = "Emails are going out as plain text and nothing is recorded. Set TRACKING_BASE_URL to the public address of this dashboard (steps below).";
  } else if (t.isLocal) {
    color = "#f59e0b"; title = "Tracking address is not public";
    text = `${t.baseUrl} only works on this computer. Email readers cannot reach it, so the bot sends plain emails. Use a public https address (steps below).`;
  }
  return (
    <div className="rounded-2xl px-5 py-4 flex gap-3 items-start" style={{ background: `color-mix(in srgb, ${color} 10%, var(--surface))`, border: `1px solid color-mix(in srgb, ${color} 30%, transparent)` }}>
      <span className="mt-1 w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
      <div className="text-sm">
        <p className="font-bold" style={{ color: "var(--fg)" }}>{title}</p>
        <p className="mt-0.5" style={{ color: "var(--muted)" }}>{text}</p>
      </div>
    </div>
  );
}

function Breakdowns({ title, items }: { title: string; items: Breakdown[] }) {
  return (
    <div className="card p-5">
      <h2 className="font-bold text-sm mb-3" style={{ color: "var(--fg)" }}>{title}</h2>
      {items.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--muted)" }}>No tracked emails yet.</p>
      ) : (
        <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
          {items.map((b) => (
            <div key={b.name}>
              <div className="flex justify-between gap-3 text-xs">
                <span className="truncate font-semibold" style={{ color: "var(--fg)" }} title={b.name}>{b.name}</span>
                <span className="shrink-0 tabular-nums" style={{ color: "var(--muted)" }}>{b.opened}/{b.sent} opened · {pct(b.opened, b.sent)}</span>
              </div>
              <div className="h-1.5 rounded-full mt-1.5 overflow-hidden" style={{ background: "var(--surface2)" }}>
                <div className="h-full rounded-full" style={{ width: `${b.sent ? (b.opened / b.sent) * 100 : 0}%`, background: "linear-gradient(90deg,#f97316,#22c55e)" }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TrackingPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ page: String(page), filter, search: query });
      const r = await fetch(`/api/tracking?${q}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setData(d); setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [page, filter, query]);

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);

  const s = data?.summary;
  const cards = [
    { label: "Emails Sent", value: s ? s.sent.toLocaleString() : "—", sub: s?.failed ? `${s.failed} failed` : "delivered to Gmail", color: "var(--fg)" },
    { label: "Opened", value: s ? s.opened.toLocaleString() : "—", sub: s?.openRate != null ? `${s.openRate}% open rate` : "no tracked emails yet", color: "#22c55e" },
    { label: "Clicked", value: s ? s.clicked.toLocaleString() : "—", sub: s?.clickRate != null ? `${s.clickRate}% click rate` : "no tracked emails yet", color: "#8b5cf6" },
    { label: "Not opened yet", value: s ? Math.max(0, s.tracked - s.opened).toLocaleString() : "—", sub: "of tracked emails", color: "#f59e0b" },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-black tracking-tight" style={{ color: "var(--fg)" }}>Email Tracking</h1>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>See which emails were delivered, opened and clicked. Updates every 15 seconds.</p>
      </div>

      {error && <div className="auth-error" role="alert">Could not load tracking data: {error}</div>}
      {data && <Banner t={data.tracking} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="card p-5">
            <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--muted)" }}>{c.label}</p>
            <p className="text-3xl font-black tabular-nums mt-2" style={{ color: c.color }}>{c.value}</p>
            <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>{c.sub}</p>
          </div>
        ))}
      </div>

      {data && (
        <div className="grid md:grid-cols-2 gap-4">
          <Breakdowns title="Open rate by template (subject)" items={data.byTemplate} />
          <Breakdowns title="Open rate by sender account" items={data.bySender} />
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between px-5 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button key={f.key} onClick={() => { setFilter(f.key); setPage(1); }}
                className="text-xs font-bold px-3.5 py-2 rounded-full transition-colors"
                style={{
                  background: filter === f.key ? "linear-gradient(135deg,#f97316,#ea580c)" : "var(--surface2)",
                  color: filter === f.key ? "#fff" : "var(--muted)", border: "1px solid var(--border)",
                }}>
                {f.label}
              </button>
            ))}
          </div>
          <input className="input md:max-w-[260px]" placeholder="Search recipient…" autoComplete="off" name="tracking-search"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)" }}>
                {["Recipient", "Sent by", "Template", "Sent", "Status", "Opens", "Clicks", "Last opened"].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap" style={{ color: "var(--muted)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((r) => (
                <tr key={r.id} style={{ borderBottom: "1px solid var(--border)" }}>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: "var(--fg)" }}>{r.recipient}</td>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: "var(--muted)" }}>{r.sender ?? "—"}</td>
                  <td className="px-4 py-3 text-xs max-w-[220px] truncate" style={{ color: "var(--muted)" }} title={r.subject ?? ""}>{r.subject ?? "—"}</td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap" style={{ color: "var(--muted)" }}>{fmt(r.sent_at)}</td>
                  <td className="px-4 py-3" title={r.status === "error" ? r.message ?? "" : undefined}>{rowBadge(r)}</td>
                  <td className="px-4 py-3 tabular-nums font-semibold" style={{ color: "var(--fg)" }}>{r.tracked ? r.opens : "—"}</td>
                  <td className="px-4 py-3 tabular-nums font-semibold" style={{ color: "var(--fg)" }}>{r.tracked ? r.clicks : "—"}</td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap" style={{ color: "var(--muted)" }}>{fmt(r.last_open)}</td>
                </tr>
              ))}
              {data && data.rows.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-14 text-center text-sm" style={{ color: "var(--muted)" }}>
                  {data.summary.sent + data.summary.failed === 0
                    ? "Nothing sent yet. Emails will appear here as the bot sends them."
                    : "No emails match this filter."}
                </td></tr>
              )}
              {!data && !error && (
                <tr><td colSpan={8} className="px-4 py-14 text-center text-sm animate-pulse" style={{ color: "var(--muted)" }}>Loading…</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3" style={{ borderTop: "1px solid var(--border)" }}>
            <span className="text-xs" style={{ color: "var(--muted)" }}>Page {data.page} of {data.totalPages} · {data.total} emails</span>
            <div className="flex gap-2">
              <button className="btn-ghost text-xs px-3 py-1.5 disabled:opacity-30" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Prev</button>
              <button className="btn-ghost text-xs px-3 py-1.5 disabled:opacity-30" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Next →</button>
            </div>
          </div>
        )}
      </div>

      <div className="card p-6 space-y-4">
        <h2 className="font-bold" style={{ color: "var(--fg)" }}>How to make tracking work for real recipients</h2>
        <ol className="list-decimal pl-5 space-y-2 text-sm" style={{ color: "var(--muted)" }}>
          <li>This dashboard must be reachable from the internet (for example deployed on Vercel), because the tracking pixel is loaded from it when someone opens your email.</li>
          <li>Put its public address in <code className="font-mono text-xs">dashboard/.env.local</code> as <code className="font-mono text-xs">TRACKING_BASE_URL=https://your-dashboard.vercel.app</code> and restart.</li>
          <li>Keep that address the same forever. It is written into every email you send, so changing it later breaks tracking for the emails already sent.</li>
          <li>Tracking switches for this account are in <Link href="/settings" className="auth-link">Settings</Link>.</li>
        </ol>
        <div className="rounded-xl p-4 text-xs leading-relaxed" style={{ background: "var(--surface2)", color: "var(--muted)", border: "1px solid var(--border)" }}>
          <p className="font-bold mb-1" style={{ color: "var(--fg)" }}>Good to know: opens are estimates</p>
          <ul className="space-y-1 list-disc pl-4">
            <li>Many people block images, so some real opens are never counted.</li>
            <li>Apple Mail can load images automatically, so some opens are counted when nobody read the email.</li>
            <li>Hits in the first 10 seconds after sending, and known security scanners, are ignored automatically.</li>
            <li>Opening the email from your own Sent folder can count as an open.</li>
            <li>Tracked emails (images and rewritten links) can land in spam more often than plain text. If replies drop, switch tracking off in Settings.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
