"use client";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import ConfirmDialog, { ConfirmRequest } from "@/components/ConfirmDialog";

interface Contact {
  id: number;
  email: string;
  status: "pending" | "sent" | "failed" | "skipped";
  sent_at: string | null;
  created_at: string;
  batch_id: number | null;
  batch_name: string | null;
}

interface Stats {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  skipped: number;
}

interface Batch {
  id: number;
  name: string;
  source: string;
  created_at: string;
  total: number;
  sent: number;
  pending: number;
  failed: number;
}

const EMPTY_STATS: Stats = { total: 0, pending: 0, sent: 0, failed: 0, skipped: 0 };

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtShort = (iso: string) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** Default name for a new batch, in the user's own time zone. */
const stamp = () => new Date().toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const SOURCE_ICON: Record<string, string> = { paste: "📋", csv: "📁", earlier: "🕘" };

function BatchCard({
  batch, selected, onSelect, onRename, onDelete,
}: {
  batch: Batch; selected: boolean; onSelect: () => void; onRename: (name: string) => Promise<boolean>; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(batch.name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const commit = async () => {
    const next = name.trim();
    if (!next || next === batch.name) { setName(batch.name); setEditing(false); return; }
    if (await onRename(next)) setEditing(false);
  };
  const pct = batch.total ? (batch.sent / batch.total) * 100 : 0;

  return (
    <div
      onClick={() => { if (!editing) onSelect(); }}
      className="rounded-2xl p-4 cursor-pointer transition-all"
      style={{
        background: selected ? "color-mix(in srgb, #f97316 8%, var(--surface))" : "var(--surface)",
        border: `1.5px solid ${selected ? "#f97316" : "var(--border)"}`,
        boxShadow: selected ? "0 6px 20px rgba(249,115,22,.15)" : "none",
      }}>
      <div className="flex items-start gap-2">
        <span className="text-base leading-6" title={batch.source}>{SOURCE_ICON[batch.source] ?? "📋"}</span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              ref={inputRef} value={name} maxLength={80} autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setName(batch.name); setEditing(false); } }}
              onBlur={commit}
              className="input text-sm py-1 px-2 w-full" />
          ) : (
            <p className="font-bold text-sm truncate" style={{ color: "var(--fg)" }} title={batch.name}>{batch.name}</p>
          )}
          <p className="text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>Added {fmtDate(batch.created_at)}</p>
        </div>
        {!editing && (
          <div className="flex gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setEditing(true)} title="Rename batch" aria-label="Rename batch"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-opacity hover:opacity-60" style={{ color: "var(--muted)" }}>✎</button>
            <button onClick={onDelete} title="Delete batch" aria-label="Delete batch"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-opacity hover:opacity-60" style={{ color: "var(--red)" }}>✕</button>
          </div>
        )}
      </div>

      <div className="h-1.5 rounded-full mt-3 overflow-hidden" style={{ background: "var(--surface2)" }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "linear-gradient(90deg,#f97316,#22c55e)" }} />
      </div>
      <p className="text-[11px] mt-2 tabular-nums" style={{ color: "var(--muted)" }}>
        <b style={{ color: "var(--fg)" }}>{batch.total.toLocaleString()}</b> emails ·{" "}
        <span style={{ color: "#22c55e" }}>{batch.sent.toLocaleString()} sent</span> ·{" "}
        <span style={{ color: "#f59e0b" }}>{batch.pending.toLocaleString()} pending</span>
        {batch.failed > 0 && <> · <span style={{ color: "#ef4444" }}>{batch.failed} failed</span></>}
      </p>
    </div>
  );
}

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);          // whole campaign
  const [viewStats, setViewStats] = useState<Stats>(EMPTY_STATS);  // current batch selection
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchFilter, setBatchFilter] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [importMode, setImportMode] = useState<"paste" | "csv">("paste");
  const [pasteText, setPasteText] = useState("");
  const [batchName, setBatchName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: true });
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const importRef = useRef<HTMLDivElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);

  // Coming from the dashboard's "Add Emails" button (/contacts#import): jump to the paste box and put the cursor in it.
  useEffect(() => {
    if (window.location.hash !== "#import") return;
    const t = setTimeout(() => {
      importRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      pasteRef.current?.focus({ preventScroll: true });
    }, 250);
    return () => clearTimeout(t);
  }, []);

  const notify = (text: string, ok = true) => {
    setMsg({ text, ok });
    setTimeout(() => setMsg({ text: "", ok: true }), 4000);
  };

  // Extract valid emails from any freeform pasted text
  const detectedEmails = useMemo(() => {
    if (!pasteText.trim()) return [];
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const matches = pasteText.match(emailRegex) || [];
    return Array.from(new Set(matches.map((e) => e.toLowerCase())));
  }, [pasteText]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(page),
        limit: "50",
        status: statusFilter,
        search,
      });
      if (batchFilter !== null) q.set("batch", String(batchFilter));
      const r = await fetch(`/api/contacts?${q.toString()}`);
      const d = await r.json();
      if (d.contacts) {
        setContacts(d.contacts);
        setTotalPages(d.totalPages || 1);
        if (d.stats) setStats(d.stats);
        if (d.viewStats) setViewStats(d.viewStats);
        if (d.batches) {
          setBatches(d.batches);
          // the selected batch was deleted/emptied: go back to all contacts
          if (batchFilter !== null && !d.batches.some((b: Batch) => b.id === batchFilter)) { setBatchFilter(null); setPage(1); }
        }
      }
    } catch {}
    setLoading(false);
  }, [page, statusFilter, search, batchFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedBatch = batches.find((b) => b.id === batchFilter) ?? null;
  const pickBatch = (id: number | null) => { setBatchFilter(id); setStatusFilter("all"); setPage(1); };

  /** Sends emails to the server as one new batch and jumps to it. */
  const importEmails = async (emails: string[], source: "paste" | "csv", name: string): Promise<boolean> => {
    const r = await fetch("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emails, source, batchName: name }),
    });
    const d = await r.json();
    if (!d.ok) { notify(d.error || "Failed to add emails", false); return false; }
    if (d.added === 0) {
      notify(`No new emails: all ${d.total} were already in your list`, false);
    } else {
      notify(`Added ${d.added.toLocaleString()} new emails to “${d.batch?.name}”${d.skipped ? ` (${d.skipped} already existed, skipped)` : ""}`);
      if (d.batch) { setBatchFilter(d.batch.id); setStatusFilter("all"); setSearch(""); }
    }
    setPage(1);
    await loadData();
    return true;
  };

  // Bulk add pasted emails
  const handleBulkAdd = async () => {
    if (detectedEmails.length === 0) return;
    setSubmitting(true);
    try {
      const ok = await importEmails(detectedEmails, "paste", batchName.trim() || `Import · ${stamp()}`);
      if (ok) { setPasteText(""); setBatchName(""); }
    } catch {
      notify("Network error while adding emails", false);
    }
    setSubmitting(false);
  };

  // CSV File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const content = evt.target?.result as string;
      if (!content) return;

      const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      const matches = content.match(emailRegex) || [];
      const unique = Array.from(new Set(matches.map((m) => m.toLowerCase())));

      if (unique.length === 0) {
        notify("No valid emails found in this CSV file", false);
        input.value = "";
        return;
      }

      setSubmitting(true);
      try {
        const fileLabel = file.name.replace(/\.[^.]+$/, "");
        const ok = await importEmails(unique, "csv", batchName.trim() || `${fileLabel} · ${stamp()}`);
        if (ok) setBatchName("");
      } catch {
        notify("CSV import error", false);
      }
      setSubmitting(false);
      input.value = "";
    };
    reader.readAsText(file);
  };

  const mutate = async (run: () => Promise<void>) => {
    setConfirmBusy(true);
    try { await run(); } catch { notify("Something went wrong. Please try again.", false); }
    setConfirmBusy(false);
    setConfirm(null);
  };

  // Put ONE sent/failed email back to pending (no confirmation needed: nothing is lost)
  const handleResetOne = async (c: Contact) => {
    try {
      const r = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_contact", id: c.id }),
      });
      const d = await r.json();
      notify(d.ok ? `${c.email} is pending again and will be sent in the next batch` : d.error || "Reset failed", !!d.ok);
      await loadData();
    } catch {
      notify("Network error. Please try again.", false);
    }
  };

  // Delete single contact
  const handleDelete = (c: Contact) =>
    setConfirm({
      title: "Remove this email?",
      message: <><b style={{ color: "var(--fg)" }}>{c.email}</b> will be removed from your recipient list.</>,
      confirmLabel: "Remove",
      onConfirm: () => mutate(async () => {
        await fetch(`/api/contacts?id=${c.id}`, { method: "DELETE" });
        notify("Email removed");
        await loadData();
      }),
    });

  // Reset sent leads to pending (only inside the selected batch, if one is selected)
  const handleResetSent = () =>
    setConfirm({
      title: "Reset sent emails?",
      message: selectedBatch
        ? <>All sent and failed emails in <b style={{ color: "var(--fg)" }}>{selectedBatch.name}</b> go back to “Pending”, so the bot can send to them again.</>
        : <>All sent and failed emails go back to “Pending”, so the bot can send to them again.</>,
      confirmLabel: "Yes, reset",
      danger: false,
      onConfirm: () => mutate(async () => {
        const r = await fetch("/api/contacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset", batch: batchFilter }),
        });
        const d = await r.json();
        notify(d.ok ? `Reset ${d.reset} emails back to pending!` : d.error || "Reset failed", !!d.ok);
        await loadData();
      }),
    });

  // Clear all
  const handleClearAll = () =>
    setConfirm({
      title: "Delete ALL leads?",
      message: <>All <b style={{ color: "var(--fg)" }}>{stats.total.toLocaleString()}</b> emails and all batches will be deleted from your database. This cannot be undone.</>,
      confirmLabel: "Delete everything",
      onConfirm: () => mutate(async () => {
        await fetch("/api/contacts", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "clear", status: "all" }),
        });
        notify("All leads cleared");
        setBatchFilter(null); setPage(1);
        await loadData();
      }),
    });

  const handleDeleteBatch = (b: Batch) =>
    setConfirm({
      title: "Delete this batch?",
      message: (
        <>
          <b style={{ color: "var(--fg)" }}>{b.name}</b> and its <b style={{ color: "var(--fg)" }}>{b.total.toLocaleString()}</b> emails will be deleted
          {b.sent > 0 && <> (including {b.sent.toLocaleString()} already sent; your sending history is kept)</>}. This cannot be undone.
        </>
      ),
      confirmLabel: "Delete batch",
      onConfirm: () => mutate(async () => {
        const r = await fetch("/api/contacts", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_batch", id: b.id }),
        });
        const d = await r.json();
        notify(d.ok ? `Deleted “${b.name}” (${d.deleted} emails)` : d.error || "Delete failed", !!d.ok);
        if (batchFilter === b.id) setBatchFilter(null);
        setPage(1);
        await loadData();
      }),
    });

  const handleRename = async (b: Batch, name: string): Promise<boolean> => {
    try {
      const r = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rename_batch", id: b.id, name }),
      });
      const d = await r.json();
      if (!d.ok) { notify(d.error || "Rename failed", false); return false; }
      notify("Batch renamed");
      await loadData();
      return true;
    } catch {
      notify("Network error while renaming", false);
      return false;
    }
  };

  const STAT_CARDS = [
    { label: "Total Leads", value: stats.total, icon: "👥", sub: "in database", color: "var(--fg)" },
    { label: "Pending", value: stats.pending, icon: "⏳", sub: "ready to be sent", color: "#f59e0b" },
    { label: "Sent", value: stats.sent, icon: "✅", sub: "successfully delivered", color: "#22c55e" },
    { label: "Failed / Skipped", value: stats.failed + stats.skipped, icon: "⚠️", sub: "delivery issues", color: "#ef4444" },
  ];

  const COLS = ["#", "Recipient Email", "Batch", "Added", "Status", "Sent Date / Time", "Action"];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-7">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fadeUp">
        <div>
          <h1 className="text-3xl font-black tracking-tight" style={{ color: "var(--fg)" }}>Leads & Contacts</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
            Import bulk email lists and manage contacts for your outreach campaigns
          </p>
        </div>
        {msg.text && (
          <span className="fixed top-24 right-5 z-50 max-w-[min(420px,calc(100vw-40px))] text-sm font-semibold px-4 py-3 rounded-xl shadow-xl" style={{
            background: `color-mix(in srgb, ${msg.ok ? "#22c55e" : "#ef4444"} 14%, var(--surface))`,
            color: msg.ok ? "#16a34a" : "#dc2626",
            border: `1px solid ${msg.ok ? "rgba(34,197,94,.3)" : "rgba(239,68,68,.3)"}`,
          }}>
            {msg.text}
          </span>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-fadeUp delay-100">
        {STAT_CARDS.map((s, i) => (
          <div key={i} className="card p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--muted)" }}>{s.label}</span>
              <span className="text-lg">{s.icon}</span>
            </div>
            <div className="text-3xl font-black tabular-nums" style={{ color: s.color }}>
              {s.value.toLocaleString()}
            </div>
            <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Bulk Add / Import Section */}
      <div id="import" ref={importRef} className="card p-6 animate-fadeUp delay-200" style={{ scrollMarginTop: 110 }}>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5 border-b pb-4" style={{ borderColor: "var(--border)" }}>
          <div>
            <h2 className="font-bold text-lg" style={{ color: "var(--fg)" }}>➕ Add / Import Leads</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>Every import is saved as its own batch, so you can see which list arrived when</p>
          </div>
          {/* Mode Switcher Tabs */}
          <div className="flex gap-1.5 p-1 rounded-xl" style={{ background: "var(--surface2)", border: "1px solid var(--border)" }}>
            <button
              onClick={() => setImportMode("paste")}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                importMode === "paste" ? "bg-white dark:bg-slate-800 shadow-sm" : ""
              }`}
              style={{ color: importMode === "paste" ? "var(--fg)" : "var(--muted)" }}>
              📋 Paste Bulk Emails
            </button>
            <button
              onClick={() => setImportMode("csv")}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                importMode === "csv" ? "bg-white dark:bg-slate-800 shadow-sm" : ""
              }`}
              style={{ color: importMode === "csv" ? "var(--fg)" : "var(--muted)" }}>
              📁 Upload CSV
            </button>
          </div>
        </div>

        {/* Batch name (optional, shared by both import modes) */}
        <div className="mb-4">
          <label className="text-xs font-bold uppercase tracking-wider block mb-2" style={{ color: "var(--muted)" }}>
            Batch name <span className="normal-case font-medium tracking-normal">(optional, defaults to today’s date and time)</span>
          </label>
          <input
            type="text" name="batch-label" autoComplete="off" maxLength={80}
            value={batchName} onChange={(e) => setBatchName(e.target.value)}
            placeholder="e.g. Texas builders, Dec list 2"
            className="input text-sm" />
        </div>

        {/* Tab 1: Paste Bulk */}
        {importMode === "paste" && (
          <div className="space-y-4">
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Paste Emails (one per line, comma-separated, or copied from Excel / CSV)
                </label>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-md" style={{
                  background: detectedEmails.length > 0 ? "rgba(91,94,244,.15)" : "var(--surface2)",
                  color: detectedEmails.length > 0 ? "var(--accent)" : "var(--muted)",
                }}>
                  {detectedEmails.length} valid {detectedEmails.length === 1 ? "email" : "emails"} detected
                </span>
              </div>
              <textarea
                ref={pasteRef}
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={`example1@company.com\nexample2@domain.com, example3@biz.org\n...`}
                className="input font-mono text-xs leading-relaxed"
                style={{ resize: "vertical" }}
              />
            </div>
            <div className="flex justify-end">
              <button
                onClick={handleBulkAdd}
                disabled={detectedEmails.length === 0 || submitting}
                className="btn-primary text-sm">
                {submitting ? "Importing..." : `Import ${detectedEmails.length > 0 ? detectedEmails.length.toLocaleString() : ""} Leads`}
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Upload CSV */}
        {importMode === "csv" && (
          <div className="py-6 border-2 border-dashed rounded-2xl text-center space-y-3" style={{ borderColor: "var(--border)", background: "var(--surface2)" }}>
            <div className="text-4xl">📄</div>
            <div>
              <p className="font-bold text-sm" style={{ color: "var(--fg)" }}>Upload your contacts CSV file</p>
              <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                Any CSV containing email addresses will be automatically parsed and deduplicated. If you leave the batch name empty, the file name is used.
              </p>
            </div>
            <div className="pt-2">
              <label className="btn-primary text-xs cursor-pointer">
                <span>Select CSV File</span>
                <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" disabled={submitting} />
              </label>
            </div>
            {submitting && <p className="text-xs font-semibold animate-pulse text-indigo-500">Processing CSV...</p>}
          </div>
        )}
      </div>

      {/* Batches */}
      {batches.length > 0 && (
        <div className="animate-fadeUp delay-300">
          <div className="flex items-center justify-between mb-3 gap-3">
            <div>
              <h2 className="font-bold text-lg" style={{ color: "var(--fg)" }}>Batches</h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                {batches.length} {batches.length === 1 ? "import" : "imports"}, newest first. Click one to see only its emails.
              </p>
            </div>
            {batchFilter !== null && (
              <button onClick={() => pickBatch(null)} className="btn-ghost text-xs px-3 py-2 whitespace-nowrap">Show all contacts</button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[360px] overflow-y-auto p-1 -m-1">
            {batches.map((b) => (
              <BatchCard
                key={b.id}
                batch={b}
                selected={batchFilter === b.id}
                onSelect={() => pickBatch(batchFilter === b.id ? null : b.id)}
                onRename={(name) => handleRename(b, name)}
                onDelete={() => handleDeleteBatch(b)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Table Section */}
      <div className="card overflow-hidden animate-fadeUp delay-300">
        {selectedBatch && (
          <div className="px-5 py-3 flex flex-wrap items-center gap-3 text-xs" style={{ background: "color-mix(in srgb, #f97316 8%, var(--surface))", borderBottom: "1px solid var(--border)" }}>
            <span style={{ color: "var(--muted)" }}>Showing batch</span>
            <b style={{ color: "var(--fg)" }}>{selectedBatch.name}</b>
            <span style={{ color: "var(--muted)" }}>· added {fmtDate(selectedBatch.created_at)}</span>
            <button onClick={() => pickBatch(null)} className="ml-auto font-bold" style={{ color: "#ea580c" }}>✕ Show all</button>
          </div>
        )}

        {/* Table Toolbar */}
        <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4" style={{ borderBottom: "1px solid var(--border)" }}>
          {/* Status Filter Tabs */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: "All", count: viewStats.total },
              { id: "pending", label: "Pending", count: viewStats.pending },
              { id: "sent", label: "Sent", count: viewStats.sent },
              { id: "failed", label: "Failed", count: viewStats.failed + viewStats.skipped },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => { setStatusFilter(t.id); setPage(1); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all"
                style={{
                  background: statusFilter === t.id ? "var(--surface2)" : "transparent",
                  color: statusFilter === t.id ? "var(--fg)" : "var(--muted)",
                  border: statusFilter === t.id ? "1.5px solid var(--accent)" : "1.5px solid transparent",
                }}>
                <span>{t.label}</span>
                <span className="px-1.5 py-0.2 rounded-md text-[10px]" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
                  {t.count.toLocaleString()}
                </span>
              </button>
            ))}
          </div>

          {/* Search + Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              placeholder="Search email..."
              name="contacts-search"
              autoComplete="off"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="input text-xs py-2 px-3 w-full sm:w-48"
            />
            {viewStats.sent + viewStats.failed + viewStats.skipped > 0 && (
              <button
                onClick={handleResetSent}
                title={selectedBatch ? "Reset this batch's Sent emails to Pending" : "Reset all Sent to Pending so bot can send again"}
                className="btn-ghost text-xs px-3 py-2 whitespace-nowrap">
                🔄 Reset Sent
              </button>
            )}
            {selectedBatch ? (
              <button
                onClick={() => handleDeleteBatch(selectedBatch)}
                className="text-xs font-bold text-red-500 hover:text-red-700 px-2 py-1 transition-opacity whitespace-nowrap">
                Delete batch
              </button>
            ) : (
              stats.total > 0 && (
                <button
                  onClick={handleClearAll}
                  className="text-xs font-bold text-red-500 hover:text-red-700 px-2 py-1 transition-opacity">
                  Clear All
                </button>
              )
            )}
          </div>
        </div>

        {/* Contacts Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)", background: "var(--surface2)" }}>
                {COLS.map((h) => (
                  <th key={h} className="text-left px-5 py-3.5 text-xs font-bold uppercase tracking-wider whitespace-nowrap" style={{ color: "var(--muted)" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
              {loading && contacts.length === 0 ? (
                <tr>
                  <td colSpan={COLS.length} className="px-6 py-12 text-center text-sm" style={{ color: "var(--muted)" }}>
                    <div className="animate-pulse">Loading leads...</div>
                  </td>
                </tr>
              ) : contacts.length === 0 ? (
                <tr>
                  <td colSpan={COLS.length} className="px-6 py-16 text-center">
                    <div className="text-3xl mb-3">👥</div>
                    <p className="font-bold text-base" style={{ color: "var(--fg)" }}>No leads found</p>
                    <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                      {search ? "No matching contacts found for your search" : "Import or paste your email list above to get started"}
                    </p>
                  </td>
                </tr>
              ) : (
                contacts.map((c, i) => (
                  <tr
                    key={c.id}
                    className="transition-colors"
                    style={{ opacity: loading ? 0.6 : 1 }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface2)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                    <td className="px-5 py-3.5 font-mono text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                      {(page - 1) * 50 + i + 1}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-sm font-semibold" style={{ color: "var(--fg)" }}>
                      {c.email}
                    </td>
                    <td className="px-5 py-3.5 max-w-[200px]">
                      {c.batch_name ? (
                        <button
                          onClick={() => pickBatch(c.batch_id)}
                          title={`Show only “${c.batch_name}”`}
                          className="max-w-full truncate text-[11px] font-bold px-2.5 py-1 rounded-full transition-opacity hover:opacity-70"
                          style={{ background: "var(--surface2)", color: "var(--muted)", border: "1px solid var(--border)" }}>
                          {c.batch_name}
                        </button>
                      ) : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-xs whitespace-nowrap" style={{ color: "var(--muted)" }}>
                      {fmtShort(c.created_at)}
                    </td>
                    <td className="px-5 py-3.5">
                      {c.status === "sent" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold text-green-500 bg-green-500/10 border border-green-500/20">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-500" /> Sent
                        </span>
                      )}
                      {c.status === "pending" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold text-amber-500 bg-amber-500/10 border border-amber-500/20">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Pending
                        </span>
                      )}
                      {c.status === "failed" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold text-red-500 bg-red-500/10 border border-red-500/20">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> Failed
                        </span>
                      )}
                      {c.status === "skipped" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold text-gray-400 bg-gray-500/10 border border-gray-500/20">
                          Skipped
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--muted)" }}>
                      {c.sent_at ? fmtShort(c.sent_at) : "—"}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-4">
                        {c.status !== "pending" && (
                          <button
                            onClick={() => handleResetOne(c)}
                            title="Mark this email as pending again so the bot sends it once more"
                            className="text-xs font-bold hover:opacity-70 transition-opacity whitespace-nowrap"
                            style={{ color: "#3b82f6" }}>
                            ↻ Reset
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(c)}
                          className="text-xs font-bold text-red-500 hover:text-red-700 transition-opacity">
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4" style={{ borderTop: "1px solid var(--border)" }}>
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Page {page} of {totalPages} ({viewStats.total.toLocaleString()} {selectedBatch ? "in this batch" : "total leads"})
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="btn-ghost text-xs px-3 py-1.5 disabled:opacity-30">
                &larr; Prev
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="btn-ghost text-xs px-3 py-1.5 disabled:opacity-30">
                Next &rarr;
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog request={confirm} busy={confirmBusy} onClose={() => { if (!confirmBusy) setConfirm(null); }} />
    </div>
  );
}
