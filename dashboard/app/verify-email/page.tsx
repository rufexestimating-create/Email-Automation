"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import AuthShell from "@/components/auth/AuthShell";

const MESSAGES: Record<string, { title: string; body: string }> = {
  ok: { title: "Email confirmed", body: "Your account is active. Log in to start sending campaigns." },
  invalid: { title: "Link no longer works", body: "This confirmation link is invalid, already used, or older than 24 hours. Request a new one from the login page." },
  error: { title: "Something went wrong", body: "We could not confirm your email just now. Please try the link again in a few minutes." },
};

export default function VerifyEmailPage() {
  const [status, setStatus] = useState("");

  useEffect(() => {
    setStatus(new URLSearchParams(window.location.search).get("status") || "invalid");
  }, []);

  if (!status) return <AuthShell><p className="text-sm" style={{ color: "var(--muted)" }}>Checking…</p></AuthShell>;

  const m = MESSAGES[status] ?? MESSAGES.invalid;

  return (
    <AuthShell>
      <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fg)" }}>{m.title}</h1>
      <p className="text-sm mt-2 mb-5" style={{ color: "var(--muted)" }}>{m.body}</p>
      <Link href="/login" className="auth-btn block text-center">Go to login</Link>
    </AuthShell>
  );
}
