"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import AuthShell from "@/components/auth/AuthShell";

export default function CheckEmailPage() {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setEmail(new URLSearchParams(window.location.search).get("email") || "");
  }, []);

  async function resend() {
    if (!email) return;
    setSending(true);
    setNote("");
    try {
      const r = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const d = await r.json().catch(() => ({}));
      setNote(r.ok && d.ok ? "Sent. Check your inbox again." : d.error || "Could not resend right now.");
    } catch {
      setNote("Network error. Please try again.");
    }
    setSending(false);
  }

  return (
    <AuthShell>
      <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fg)" }}>Check your email</h1>
      <p className="text-sm mt-2" style={{ color: "var(--muted)" }}>
        We sent a confirmation link{email ? " to " : ""}
        {email && <strong style={{ color: "var(--fg)" }}>{email}</strong>}. Open it to activate your account, then log in.
      </p>
      <p className="text-sm mt-3" style={{ color: "var(--muted)" }}>
        The link is valid for 24 hours. If it is not in your inbox, look in spam.
      </p>

      {note && <div className="auth-error mt-4" role="status">{note}</div>}

      <button type="button" className="auth-btn mt-5" onClick={resend} disabled={sending || !email}>
        {sending ? "Sending…" : "Resend confirmation email"}
      </button>

      <p className="mt-5 pt-4 text-center text-xs" style={{ borderTop: "1px solid var(--auth-field-border)", color: "var(--muted)" }}>
        Already confirmed? <Link href="/login" className="auth-link">Log in</Link>
      </p>
    </AuthShell>
  );
}
