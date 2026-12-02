"use client";
import { ReactNode, useEffect } from "react";

export interface ConfirmRequest {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** Red button + warning icon. Use for anything that deletes data. */
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

/** Modal "Are you sure?" used instead of the browser's plain confirm(). */
export default function ConfirmDialog({ request, busy = false, onClose }: { request: ConfirmRequest | null; busy?: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [request, busy, onClose]);

  if (!request) return null;
  const danger = request.danger !== false;
  const color = danger ? "var(--red)" : "var(--accent)";
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center px-4 animate-fadeIn"
      style={{ background: "rgba(8,10,20,.55)", backdropFilter: "blur(3px)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-[400px] rounded-2xl p-6 text-center"
        style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 24px 70px rgba(0,0,0,.4)" }}>
        <div className="mx-auto mb-4 w-12 h-12 rounded-full flex items-center justify-center"
          style={{ background: `color-mix(in srgb, ${color} 12%, transparent)`, color }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            {danger ? (
              <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></>
            ) : (
              <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></>
            )}
          </svg>
        </div>
        <h2 id="confirm-title" className="text-lg font-extrabold" style={{ color: "var(--fg)" }}>{request.title}</h2>
        <div className="text-sm mt-1.5 leading-relaxed" style={{ color: "var(--muted)" }}>{request.message}</div>
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button onClick={onClose} disabled={busy} autoFocus className="btn-ghost justify-center">Cancel</button>
          <button onClick={() => request.onConfirm()} disabled={busy} className={`${danger ? "btn-danger" : "btn-primary"} justify-center`}>
            {busy ? "Please wait…" : request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
