"use client";
import Link from "next/link";
import { FormEvent, useState } from "react";
import AuthShell from "@/components/auth/AuthShell";
import PasswordField from "@/components/auth/PasswordField";
import { validateEmail, validateName, validatePassword } from "@/lib/validation";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const bad = validateName(name) ?? validateEmail(email) ?? validatePassword(password) ?? (confirm !== password ? "Passwords do not match" : null);
    if (bad) { setError(bad); return; }

    setLoading(true);
    try {
      const r = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, confirm }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) { setError(d.error || "Could not create account"); setLoading(false); return; }
      window.location.href = `/check-email?email=${encodeURIComponent(email)}`;
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fg)" }}>Create your account</h1>
      <p className="text-sm mt-1 mb-5" style={{ color: "var(--muted)" }}>Start sending email campaigns in a few minutes.</p>

      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {error && <div className="auth-error" role="alert">{error}</div>}

        <div>
          <label htmlFor="name" className="auth-label">Full name</label>
          <input id="name" name="name" type="text" className="auth-input" autoComplete="name" autoFocus
            placeholder="Jane Doe" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div>
          <label htmlFor="email" className="auth-label">Work email</label>
          <input id="email" name="email" type="email" className="auth-input" autoComplete="email"
            placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>

        <PasswordField id="password" label="Password" value={password} onChange={setPassword}
          autoComplete="new-password" placeholder="8+ characters, a letter and a number" />

        <PasswordField id="confirm" label="Confirm password" value={confirm} onChange={setConfirm}
          autoComplete="new-password" placeholder="Type it again" invalid={mismatch}
          hint={mismatch ? "Passwords do not match." : undefined} />

        <button type="submit" className="auth-btn" disabled={loading}>{loading ? "Creating account…" : "Create account"}</button>
      </form>

      <p className="mt-5 pt-4 text-center text-xs" style={{ borderTop: "1px solid var(--auth-field-border)", color: "var(--muted)" }}>
        Already have an account? <Link href="/login" className="auth-link">Log in</Link>
      </p>
    </AuthShell>
  );
}
