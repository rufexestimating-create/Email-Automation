"use client";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import AuthShell from "@/components/auth/AuthShell";
import PasswordField from "@/components/auth/PasswordField";
import { validateEmail } from "@/lib/validation";

function nextPath(): string {
  const n = new URLSearchParams(window.location.search).get("next") || "/";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setConfirmed(new URLSearchParams(window.location.search).get("verified") === "1");
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setUnverified(false);
    const bad = validateEmail(email) ?? (password ? null : "Enter your password");
    if (bad) { setError(bad); return; }

    setLoading(true);
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        setError(d.error || "Login failed");
        setUnverified(Boolean(d.unverified));
        setLoading(false);
        return;
      }
      window.location.href = nextPath();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fg)" }}>Welcome back</h1>
      <p className="text-sm mt-1 mb-5" style={{ color: "var(--muted)" }}>Log in to manage your email campaigns.</p>

      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {confirmed && !error && (
          <div className="auth-note" role="status">Email confirmed. Log in to continue.</div>
        )}

        {error && (
          <div className="auth-error" role="alert">
            {error}
            {unverified && (
              <>
                {" "}
                <Link href={`/check-email?email=${encodeURIComponent(email)}`} className="auth-link">Resend the link</Link>
              </>
            )}
          </div>
        )}

        <div>
          <label htmlFor="email" className="auth-label">Email</label>
          <input id="email" name="email" type="email" className="auth-input" autoComplete="email" autoFocus
            placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>

        <PasswordField id="password" label="Password" value={password} onChange={setPassword}
          autoComplete="current-password" placeholder="Your password"
          labelAction={<Link href="/forgot-password" className="auth-link text-xs">Forgot password?</Link>} />

        <button type="submit" className="auth-btn" disabled={loading}>{loading ? "Logging in…" : "Log in"}</button>
      </form>

      <p className="mt-5 pt-4 text-center text-xs" style={{ borderTop: "1px solid var(--auth-field-border)", color: "var(--muted)" }}>
        New here? <Link href="/signup" className="auth-link">Create an account</Link>
      </p>
    </AuthShell>
  );
}
