"use client";
import { useEffect, useState } from "react";

interface Account { id: string; name: string; email: string; password: string; }
const empty = { name: "", email: "", password: "" };

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  ) : (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [showPwd, setShowPwd] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState({ text: "", ok: true });
  const [loading, setLoading] = useState(false);

  const showNotif = (text: string, ok = true) => { setMsg({ text, ok }); setTimeout(() => setMsg({ text: "", ok: true }), 3000); };

  const [perAccount, setPerAccount] = useState(0);
  const [batchesPerDay, setBatchesPerDay] = useState(0);

  const load = async () => {
    const d = await (await fetch("/api/config")).json();
    setAccounts(d.accounts ?? []);
    setPerAccount(d.emails_per_account ?? 0);
    setBatchesPerDay(d.schedule?.length ?? 0);
  };
  useEffect(() => { load(); }, []);

  const save = async (updated: Account[]) => {
    setLoading(true);
    try {
      const r = await fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accounts: updated }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setAccounts(d.config.accounts);
      showNotif(editing ? "Account updated!" : "Saved!");
    } catch (e) {
      showNotif("Save failed: " + (e instanceof Error ? e.message : String(e)), false);
    } finally {
      setLoading(false);
    }
  };

  const addOrUpdate = () => {
    if (!form.name || !form.email || !form.password) return;
    const updated: Account[] = editing
      ? accounts.map((a) => a.id === editing ? { ...form, id: editing } : a)
      : [...accounts, { ...form, id: Date.now().toString() }];
    save(updated);
    setForm(empty); setEditing(null);
  };

  const startEdit = (acc: Account) => { setEditing(acc.id); setForm({ name: acc.name, email: acc.email, password: acc.password }); };
  const remove = (id: string) => { if (confirm("Delete this account?")) save(accounts.filter((a) => a.id !== id)); };
  const cancel = () => { setEditing(null); setForm(empty); };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold" style={{ color: "var(--fg)" }}>Sender Accounts</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>Manage Gmail accounts used for sending emails</p>
        </div>
        {msg.text && (
          <span className="text-sm font-semibold px-4 py-2 rounded-xl" style={{ background: msg.ok ? "rgba(34,197,94,.12)" : "rgba(239,68,68,.12)", color: msg.ok ? "#22c55e" : "#f87171", border: `1px solid ${msg.ok ? "rgba(34,197,94,.25)" : "rgba(239,68,68,.25)"}` }}>
            {msg.text}
          </span>
        )}
      </div>

      {/* Stats bar */}
      <div className="glass p-4 flex flex-wrap gap-6">
        <div>
          <span className="text-2xl font-extrabold" style={{ color: "var(--fg)" }}>{accounts.length}</span>
          <span className="text-sm ml-2" style={{ color: "var(--muted)" }}>accounts</span>
        </div>
        <div>
          <span className="text-2xl font-extrabold" style={{ color: "var(--fg)" }}>{accounts.length * perAccount}</span>
          <span className="text-sm ml-2" style={{ color: "var(--muted)" }}>emails per batch</span>
        </div>
        <div>
          <span className="text-2xl font-extrabold" style={{ color: "var(--fg)" }}>{accounts.length * perAccount * batchesPerDay}</span>
          <span className="text-sm ml-2" style={{ color: "var(--muted)" }}>max daily ({batchesPerDay} {batchesPerDay === 1 ? "batch" : "batches"})</span>
        </div>
      </div>

      {/* Add/Edit Form */}
      <div className="glass p-6">
        <h2 className="font-bold mb-5" style={{ color: "var(--fg)" }}>
          {editing ? "✏️ Edit Account" : "➕ Add New Account"}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="label">Full Name</label>
            <input className="input" name="sender-full-name" autoComplete="off" placeholder="e.g. John Smith" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label">Gmail Address</label>
            <input className="input" name="sender-gmail-address" type="text" inputMode="email" autoComplete="off" placeholder="name@gmail.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="label">App Password</label>
            <input className="input" name="sender-app-password" type="password" autoComplete="new-password" placeholder="xxxx xxxx xxxx xxxx" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>Generate at myaccount.google.com → Security → App Passwords</p>
          </div>
        </div>
        <div className="flex gap-3 mt-5">
          <button onClick={addOrUpdate} disabled={!form.name || !form.email || !form.password || loading} className="btn-primary">
            {loading ? "Saving…" : editing ? "Update Account" : "Add Account"}
          </button>
          {editing && <button onClick={cancel} className="btn-ghost">Cancel</button>}
        </div>
      </div>

      {/* Table */}
      <div className="glass overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
          <span className="font-semibold" style={{ color: "var(--fg)" }}>All Accounts</span>
          <span className="text-xs px-2 py-1 rounded-lg" style={{ background: "var(--surface2)", color: "var(--muted)", border: "1px solid var(--border)" }}>
            {accounts.length} total
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)" }}>
                {["#", "Name", "Gmail Address", "App Password", "Actions"].map((h) => (
                  <th key={h} className="text-left px-6 py-3 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc, i) => (
                <tr key={acc.id} className="transition-colors" style={{ borderBottom: "1px solid var(--border)" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface2)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                  <td className="px-6 py-4 font-mono text-xs" style={{ color: "var(--muted)" }}>{i + 1}</td>
                  <td className="px-6 py-4 font-semibold" style={{ color: "var(--fg)" }}>{acc.name}</td>
                  <td className="px-6 py-4 font-mono text-xs" style={{ color: "var(--muted)" }}>{acc.email}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                        {showPwd[acc.id] ? acc.password : "••••••••••••"}
                      </span>
                      <button onClick={() => setShowPwd((p) => ({ ...p, [acc.id]: !p[acc.id] }))}
                              className="transition-opacity hover:opacity-70" style={{ color: "var(--muted)" }}>
                        <EyeIcon open={!!showPwd[acc.id]} />
                      </button>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex gap-3">
                      <button onClick={() => startEdit(acc)} className="text-xs font-semibold transition-opacity hover:opacity-70" style={{ color: "#818cf8" }}>Edit</button>
                      <button onClick={() => remove(acc.id)} className="text-xs font-semibold transition-opacity hover:opacity-70" style={{ color: "#f87171" }}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {accounts.length === 0 && (
                <tr><td colSpan={5} className="px-6 py-12 text-center text-sm" style={{ color: "var(--muted)" }}>
                  No accounts yet. Add your first account above.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
