import Link from "next/link";

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Link href="/login" className="inline-flex items-center gap-2.5">
      <span
        className="flex items-center justify-center rounded-xl shrink-0"
        style={{ width: size, height: size, background: "linear-gradient(135deg,#f97316,#ea580c)", boxShadow: "0 4px 12px rgba(249,115,22,.4)" }}>
        <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 2 11 13" />
          <path d="M22 2 15 22l-4-9-9-4 20-7Z" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className="block font-extrabold text-[15px]" style={{ color: "var(--fg)" }}>Power Automation</span>
        <span className="block text-[11px] font-semibold" style={{ color: "var(--muted)" }}>Email Outreach</span>
      </span>
    </Link>
  );
}

const STEPS = [
  { n: "01", title: "Import", text: "Paste a list of emails or upload a CSV file." },
  { n: "02", title: "Rotate", text: "Templates and sender accounts rotate automatically." },
  { n: "03", title: "Schedule", text: "Pick the send times, start the bot and watch live logs." },
];

function Buildings() {
  const grid = (x: number, y: number, cols: number, rows: number) =>
    Array.from({ length: cols * rows }, (_, i) => (
      <rect key={`${x}-${y}-${i}`} x={x + (i % cols) * 22} y={y + Math.floor(i / cols) * 24} width="12" height="14" rx="1.5" />
    ));
  return (
    <svg className="absolute right-0 bottom-0 pointer-events-none" width="300" height="230" viewBox="0 0 300 230" fill="none"
      stroke="var(--brand)" strokeWidth="1.2" style={{ opacity: 0.28 }} aria-hidden="true">
      <rect x="40" y="20" width="110" height="210" />
      {grid(54, 40, 4, 7)}
      <rect x="150" y="90" width="90" height="140" />
      {grid(162, 106, 3, 4)}
      <path d="M0 229.5H300" />
    </svg>
  );
}

export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-2" style={{ background: "var(--auth-right)" }}>
      {/* Left: brand panel */}
      <aside className="hidden lg:flex relative flex-col overflow-hidden px-14 lg:sticky lg:top-0 lg:h-[100dvh]" style={{ paddingTop: "clamp(20px, 5vh, 40px)", paddingBottom: "clamp(20px, 5vh, 40px)", background: "var(--auth-left)", borderRight: "1px solid var(--auth-line)" }}>
        <BrandMark />

        <div className="max-w-md auth-hero flex-1 flex flex-col justify-center">
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase mb-5" style={{ color: "var(--brand)" }}>
            — Email outreach
          </p>
          <h2 className="text-[clamp(30px,5.4vh,44px)] leading-[1.05] font-black tracking-tight" style={{ color: "var(--fg)" }}>
            Email outreach, on <span style={{ color: "var(--brand)" }}>autopilot.</span>
          </h2>
          <p className="auth-hero-text text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            Add your contacts, set your templates and let every batch go out at the scheduled time.
          </p>

          <ol className="auth-steps">
            {STEPS.map((s) => (
              <li key={s.n} className="auth-step flex gap-4" style={{ borderTop: "1px solid var(--auth-line)" }}>
                <span className="text-[11px] font-bold font-mono pt-0.5" style={{ color: "var(--brand)" }}>{s.n}</span>
                <span>
                  <span className="block text-sm font-bold" style={{ color: "var(--fg)" }}>{s.title}</span>
                  <span className="auth-step-desc block text-xs mt-0.5" style={{ color: "var(--muted)" }}>{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="auth-sample relative z-10 max-w-xs rounded-lg" style={{ background: "var(--surface)", border: "1px solid var(--auth-line)" }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold" style={{ color: "var(--fg)" }}>Sample batch</span>
            <span className="text-[10px] font-bold tracking-wider px-2 py-0.5 rounded"
              style={{ color: "var(--brand)", background: "color-mix(in srgb, var(--brand) 14%, transparent)" }}>SCHEDULED</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[["5", "Accounts"], ["75", "Per batch"], ["17:00", "Next run"]].map(([v, l]) => (
              <div key={l}>
                <div className="text-lg font-black tabular-nums" style={{ color: "var(--fg)" }}>{v}</div>
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>{l}</div>
              </div>
            ))}
          </div>
        </div>
        <Buildings />
      </aside>

      {/* Right: form */}
      <main className="flex items-center justify-center px-6" style={{ paddingTop: "clamp(16px, 4vh, 48px)", paddingBottom: "clamp(16px, 4vh, 48px)" }}>
        <div className="w-full max-w-[380px]">
          <div className="lg:hidden mb-6"><BrandMark /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
