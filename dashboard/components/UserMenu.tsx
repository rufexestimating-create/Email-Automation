"use client";
import { useEffect, useRef, useState } from "react";

export interface MenuUser {
  name: string;
  email: string;
}

export const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";

function Avatar({ name, size }: { name: string; size: number }) {
  return (
    <span
      className="rounded-full flex items-center justify-center font-extrabold text-white shrink-0 select-none"
      style={{ width: size, height: size, fontSize: size * 0.34, background: "linear-gradient(135deg,#f97316,#ea580c)" }}>
      {initialsOf(name)}
    </span>
  );
}

/** Avatar button that opens a small profile card with a Log out action. */
export default function UserMenu({ user, onLogout }: { user: MenuUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="rounded-full transition-all duration-150 hover:brightness-110"
        style={{ boxShadow: open ? "0 0 0 3px color-mix(in srgb, #f97316 35%, transparent)" : "none" }}>
        <Avatar name={user.name} size={38} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+10px)] w-[min(300px,calc(100vw-24px))] rounded-2xl overflow-hidden animate-fadeIn"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 18px 50px rgba(0,0,0,.28)" }}>
          <div className="flex items-center gap-3 px-4 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
            <Avatar name={user.name} size={44} />
            <div className="min-w-0">
              <p className="text-sm font-extrabold truncate" style={{ color: "var(--fg)" }}>{user.name}</p>
              <p className="text-xs truncate" style={{ color: "var(--muted)" }}>{user.email}</p>
            </div>
          </div>
          <div className="p-2">
            <button
              role="menuitem"
              onClick={() => { setOpen(false); onLogout(); }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors"
              style={{ color: "var(--red)" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "color-mix(in srgb, var(--red) 10%, transparent)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Are you sure?" dialog shown before logging out. */
export function LogoutConfirm({
  open, busy, onCancel, onConfirm,
}: { open: boolean; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center px-4 animate-fadeIn"
      style={{ background: "rgba(8,10,20,.55)", backdropFilter: "blur(3px)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="logout-title"
        className="w-full max-w-[380px] rounded-2xl p-6 text-center"
        style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 24px 70px rgba(0,0,0,.4)" }}>
        <div className="mx-auto mb-4 w-12 h-12 rounded-full flex items-center justify-center"
          style={{ background: "color-mix(in srgb, var(--red) 12%, transparent)", color: "var(--red)" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </div>
        <h2 id="logout-title" className="text-lg font-extrabold" style={{ color: "var(--fg)" }}>Log out?</h2>
        <p className="text-sm mt-1.5" style={{ color: "var(--muted)" }}>
          You will need to sign in again to use your dashboard.
        </p>
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button onClick={onCancel} disabled={busy} autoFocus className="btn-ghost justify-center">Cancel</button>
          <button onClick={onConfirm} disabled={busy} className="btn-danger justify-center">
            {busy ? "Logging out…" : "Yes, log out"}
          </button>
        </div>
      </div>
    </div>
  );
}
