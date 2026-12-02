"use client";
import { useEffect, useState } from "react";

interface Template { id: string; subject: string; body: string; }

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const showToast = (t: string) => { setToast(t); setTimeout(() => setToast(""), 3000); };
  const load = async () => { const r = await fetch("/api/config"); setTemplates((await r.json()).templates); };
  useEffect(() => { load(); }, []);

  const persist = async (updated: Template[]) => {
    setSaving(true);
    try {
      const r = await fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templates: updated }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setTemplates(d.config.templates);
      showToast(editing ? "Template updated!" : "Saved!");
    } catch (e) {
      showToast("Save failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!subject.trim() || !body.trim()) return;
    const list = editing
      ? templates.map(t => t.id === editing ? { id: editing, subject, body } : t)
      : [...templates, { id: Date.now().toString(), subject, body }];
    persist(list);
    setSubject(""); setBody(""); setEditing(null);
  };

  const startEdit = (t: Template) => {
    setEditing(t.id); setSubject(t.subject); setBody(t.body); setExpanded(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = (id: string) => {
    if (!confirm("Delete this template?")) return;
    persist(templates.filter(t => t.id !== id));
  };

  const cancel = () => { setEditing(null); setSubject(""); setBody(""); };

  const COLORS = ["#5b5ef4","#8b5cf6","#3b82f6","#06b6d4","#10b981","#f59e0b"];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-7">

      {/* Toast */}
      {toast && (
        <div className="fixed top-20 right-5 z-50 animate-fadeIn px-5 py-3 rounded-xl text-sm font-semibold text-white shadow-xl"
          style={{ background: "linear-gradient(135deg,#22c55e,#16a34a)" }}>
          ✓ {toast}
        </div>
      )}

      {/* Header */}
      <div className="animate-fadeUp">
        <h1 className="text-3xl font-black tracking-tight" style={{ color: "var(--fg)" }}>Email Templates</h1>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
          Templates rotate automatically — each contact receives a unique email
        </p>
      </div>

      {/* Form Card */}
      <div className="card p-7 animate-fadeUp delay-100" style={{ background: "var(--surface)", border: "1.5px solid var(--border)" }}>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-sm"
            style={{ background: editing ? "linear-gradient(135deg,#8b5cf6,#5b5ef4)" : "linear-gradient(135deg,#f97316,#ef4444)" }}>
            {editing ? "✎" : "+"}
          </div>
          <h2 className="font-bold text-base" style={{ color: "var(--fg)" }}>
            {editing ? "Edit Template" : "Add New Template"}
          </h2>
        </div>

        {/* Subject */}
        <div className="mb-4">
          <label className="lbl">Subject Line</label>
          <input
            className="field"
            placeholder="e.g. Bid & Estimating Support"
            value={subject}
            onChange={e => setSubject(e.target.value)}
          />
        </div>

        {/* Body */}
        <div className="mb-5">
          <div className="flex justify-between items-center mb-2">
            <label className="lbl mb-0">Email Body</label>
            <span className="text-xs" style={{ color: "var(--muted)" }}>{body.length} chars</span>
          </div>
          <textarea
            className="field resize-none leading-relaxed"
            rows={6}
            placeholder="Write your outreach message here. Keep it concise and professional."
            value={body}
            onChange={e => setBody(e.target.value)}
          />
          <p className="text-xs mt-2" style={{ color: "var(--muted)" }}>
            💡 Signature (Name · Title · Company · Phone) will be added automatically at the end.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button onClick={submit} disabled={!subject.trim() || !body.trim() || saving} className="btn-primary">
            {saving ? "Saving…" : editing ? "Update Template" : "Add Template"}
          </button>
          {editing && (
            <button onClick={cancel} className="btn-ghost">Cancel</button>
          )}
        </div>
      </div>

      {/* Template List */}
      <div className="animate-fadeUp delay-200">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold" style={{ color: "var(--fg)" }}>All Templates</h2>
          <span className="text-xs font-bold px-3 py-1.5 rounded-full" style={{ background: "var(--surface2)", color: "var(--muted)", border: "1px solid var(--border)" }}>
            {templates.length} templates
          </span>
        </div>

        {templates.length === 0 ? (
          <div className="card p-12 text-center" style={{ border: "1.5px dashed var(--border)" }}>
            <div className="text-3xl mb-3">✉️</div>
            <p className="font-semibold" style={{ color: "var(--fg)" }}>No templates yet</p>
            <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>Add your first template above to get started</p>
          </div>
        ) : (
          <div className="space-y-3">
            {templates.map((t, i) => (
              <div key={t.id} className="card overflow-hidden" style={{ border: "1.5px solid var(--border)" }}>
                {/* Row */}
                <div
                  className="flex items-center gap-4 px-5 py-4 cursor-pointer select-none"
                  onClick={() => setExpanded(expanded === t.id ? null : t.id)}
                  style={{ transition: "background .15s" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "var(--surface2)")}
                  onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>

                  {/* Badge */}
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0"
                    style={{ background: `linear-gradient(135deg, ${COLORS[i % COLORS.length]}, ${COLORS[(i + 1) % COLORS.length]})` }}>
                    T{i + 1}
                  </div>

                  {/* Text */}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold truncate text-sm" style={{ color: "var(--fg)" }}>{t.subject}</p>
                    <p className="text-xs truncate mt-0.5" style={{ color: "var(--muted)" }}>{t.body.slice(0, 90)}…</p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-4 shrink-0">
                    <button onClick={e => { e.stopPropagation(); startEdit(t); }}
                      className="text-xs font-bold transition-opacity hover:opacity-60"
                      style={{ color: "#818cf8" }}>Edit</button>
                    <button onClick={e => { e.stopPropagation(); remove(t.id); }}
                      className="text-xs font-bold transition-opacity hover:opacity-60"
                      style={{ color: "#f87171" }}>Delete</button>
                    <svg className={`w-4 h-4 transition-transform duration-200 ${expanded === t.id ? "rotate-180" : ""}`}
                      fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"
                      style={{ color: "var(--muted)" }}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/>
                    </svg>
                  </div>
                </div>

                {/* Expanded body */}
                {expanded === t.id && (
                  <div className="px-6 pb-5" style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="mt-4 p-4 rounded-xl text-sm leading-relaxed whitespace-pre-wrap"
                      style={{ background: "var(--surface2)", color: "var(--fg)", border: "1px solid var(--border)" }}>
                      {t.body}
                    </div>
                    <p className="text-xs mt-2 italic" style={{ color: "var(--muted)" }}>
                      + [Name] · [Title] · [Company] | [Phone]
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
