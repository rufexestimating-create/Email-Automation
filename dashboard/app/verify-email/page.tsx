import Link from "next/link";
import { redirect } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";

const MESSAGES: Record<string, { title: string; body: string }> = {
  invalid: { title: "Link no longer works", body: "This confirmation link is invalid, already used, or older than 24 hours. Request a new one from the login page." },
  error: { title: "Something went wrong", body: "We could not confirm your email just now. Please try the link again in a few minutes." },
};

export default function VerifyEmailPage({
  searchParams,
}: {
  searchParams: { token?: string; status?: string };
}) {
  // Confirmation links sent before the path was corrected point here instead of at the API route,
  // which is what actually spends the token. Redirecting on the server keeps them working.
  if (searchParams.token) redirect(`/api/auth/verify-email?token=${encodeURIComponent(searchParams.token)}`);

  const m = MESSAGES[searchParams.status ?? ""] ?? MESSAGES.invalid;

  return (
    <AuthShell>
      <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fg)" }}>{m.title}</h1>
      <p className="text-sm mt-2 mb-5" style={{ color: "var(--muted)" }}>{m.body}</p>
      <Link href="/login" className="auth-btn block text-center">Go to login</Link>
    </AuthShell>
  );
}
