"use client";
import "./globals.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import UserMenu, { LogoutConfirm } from "@/components/UserMenu";

const NAV = [
  { href: "/",          label: "Dashboard"  },
  { href: "/accounts",  label: "Accounts"   },
  { href: "/contacts",  label: "Contacts"   },
  { href: "/templates", label: "Templates"  },
  { href: "/tracking",  label: "Tracking"   },
  { href: "/settings",  label: "Settings"   },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [accounts, setAccounts] = useState<number | null>(null);
  const [totalContacts, setTotalContacts] = useState<number | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const isAuthPage = path === "/login" || path === "/signup";

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem("theme");
    const sys = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = saved === "dark" || (!saved && sys);
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  useEffect(() => {
    if (isAuthPage) return;
    // Session expired or revoked: send the user to login and stop the calling code from running on an error body.
    const origFetch = window.fetch;
    window.fetch = async (...args) => {
      const r = await origFetch(...args);
      if (r.status === 401) {
        window.location.href = "/login?next=" + encodeURIComponent(window.location.pathname);
        return new Promise<Response>(() => {});
      }
      return r;
    };
    fetch("/api/auth/me").then(r => r.json()).then(d => setUser(d.user ?? null)).catch(() => {});
    const poll = () => fetch("/api/bot/status").then(r => r.json()).then(d => { setRunning(d.running); setTotalContacts(d.total ?? null); }).catch(() => {});
    poll();
    const t = setInterval(poll, 5000);
    fetch("/api/config").then(r => r.json()).then(d => {
      setAccounts(d.accounts?.length ?? 0);
      // Schedule times are read in the user's own timezone. First visit: take it from this browser.
      if (d && d.timezone === null) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz) fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timezone: tz }) }).catch(() => {});
      }
    }).catch(() => {});
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.fetch = origFetch; clearInterval(t); window.removeEventListener("scroll", onScroll); };
  }, [isAuthPage]);

  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  };

  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };

  // pill palette — follows dashboard theme
  const pillBg   = "var(--surface)";
  const pillBrd  = "var(--border)";
  const txtOn    = "var(--fg)";
  const txtOff   = "var(--muted)";
  const badgeBg  = "var(--surface2)";

  const head = (
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,300;0,14..32,400;0,14..32,500;0,14..32,600;0,14..32,700;0,14..32,800;0,14..32,900&display=swap" />
      <script dangerouslySetInnerHTML={{ __html: `(function(){var t=localStorage.getItem('theme'),d=window.matchMedia('(prefers-color-scheme:dark)').matches;if(t==='dark'||(t==null&&d))document.documentElement.classList.add('dark')})();` }} />
    </head>
  );

  if (isAuthPage) {
    return (
      <html lang="en" suppressHydrationWarning>
        {head}
        <body>{children}</body>
      </html>
    );
  }

  return (
    <html lang="en" suppressHydrationWarning>
      {head}
      <body>
        {/* ── NAVBAR: flat full-width at top → floating pill on scroll ── */}
        <div className="sticky top-0 z-50 w-full" style={{ background: "var(--bg)", padding: scrolled ? "14px 16px 8px" : "0", transition: "padding .3s ease" }}>
          <header
            className="flex items-center gap-4 h-[62px]"
            style={{
              maxWidth: scrolled ? "72rem" : "100%",
              margin: "0 auto",
              paddingLeft: scrolled ? "14px" : "max(24px, calc((100% - 72rem) / 2))",
              paddingRight: scrolled ? "14px" : "max(24px, calc((100% - 72rem) / 2))",
              background: pillBg,
              borderRadius: scrolled ? "999px" : "0px",
              border: scrolled ? `1px solid ${pillBrd}` : "none",
              borderBottom: `1px solid ${pillBrd}`,
              boxShadow: scrolled ? (dark ? "0 10px 34px rgba(0,0,0,0.45)" : "0 10px 34px rgba(20,20,20,0.1)") : "none",
              transition: "all .3s ease"
            }}>

            {/* Logo + brand */}
            <Link href="/" className="shrink-0 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: "linear-gradient(135deg,#f97316,#ea580c)", boxShadow: "0 4px 12px rgba(249,115,22,.4)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 2 11 13" />
                  <path d="M22 2 15 22l-4-9-9-4 20-7Z" />
                </svg>
              </div>
              {!scrolled && (
                <div className="hidden sm:block leading-tight">
                  <div className="font-extrabold text-[15px]" style={{ color: txtOn }}>Power Automation</div>
                  <div className="text-[11px] font-semibold" style={{ color: txtOff }}>Email Outreach</div>
                </div>
              )}
            </Link>

            {/* Desktop nav */}
            <nav className="hidden md:flex items-center gap-1 flex-1 justify-center">
              {NAV.map((item) => {
                const active = path === item.href;
                const showAccountBadge = item.href === "/accounts" && accounts != null;
                const showContactBadge = item.href === "/contacts" && totalContacts != null;
                return (
                  <Link key={item.href} href={item.href}
                    className="relative flex items-center gap-2 px-4 py-2 text-[13px] font-bold uppercase transition-all duration-150"
                    style={{ color: active ? txtOn : txtOff, letterSpacing: "0.08em" }}>
                    {item.label}
                    {showAccountBadge && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md leading-none"
                        style={{ background: badgeBg, color: active ? txtOn : txtOff }}>
                        {accounts}
                      </span>
                    )}
                    {showContactBadge && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md leading-none"
                        style={{ background: badgeBg, color: active ? txtOn : txtOff }}>
                        {totalContacts}
                      </span>
                    )}
                    {active && (
                      <span className="absolute -bottom-0.5 left-4 right-4 h-[2.5px] rounded-full"
                        style={{ background: "linear-gradient(90deg,#f97316,#ea580c)" }} />
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* Right actions */}
            <div className="ml-auto flex items-center gap-2">
              {/* Theme toggle */}
              {mounted && (
                <button onClick={toggle}
                  className="w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 shrink-0 hover:opacity-70"
                  style={{ color: dark ? "#fbbf24" : "#44423d" }}
                  title={dark ? "Light mode" : "Dark mode"}>
                  {dark ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="5"/>
                      <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
                      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                      <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
                      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                    </svg>
                  )}
                </button>
              )}

              {/* Profile menu (log out lives inside, with a confirmation) */}
              {user && <UserMenu user={user} onLogout={() => setConfirmLogout(true)} />}

              {/* New Run CTA */}
              <Link href="/" className="hidden sm:inline-flex items-center gap-2 font-bold text-[13px] uppercase px-6 py-3 rounded-full transition-all duration-200 shrink-0 hover:brightness-105"
                style={{
                  background: running ? "linear-gradient(135deg,#22c55e,#16a34a)" : "linear-gradient(135deg,#f97316,#ea580c)",
                  color: "#fff",
                  boxShadow: running ? "0 4px 14px rgba(34,197,94,.4)" : "0 4px 14px rgba(249,115,22,.4)",
                  letterSpacing: "0.07em"
                }}>
                {running ? (
                  <><span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> Running</>
                ) : (
                  <><span className="text-base leading-none">+</span> New Run</>
                )}
              </Link>

              {/* Mobile hamburger */}
              <button onClick={() => setOpen(!open)} className="md:hidden w-10 h-10 flex items-center justify-center rounded-full" style={{ color: txtOn }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  {open ? <><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></> : <><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>}
                </svg>
              </button>
            </div>
          </header>

          {/* Mobile dropdown */}
          {open && (
            <div className="md:hidden max-w-6xl mx-auto mt-2 rounded-2xl p-2 space-y-0.5"
              style={{ background: pillBg, border: `1px solid ${pillBrd}`, boxShadow: dark ? "0 8px 30px rgba(0,0,0,0.4)" : "0 8px 30px rgba(20,20,20,0.08)" }}>
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
                  className="flex items-center justify-between px-4 py-3 rounded-xl text-[13px] font-bold uppercase"
                  style={{ color: path === item.href ? "#f97316" : txtOff, background: path === item.href ? "rgba(249,115,22,0.09)" : "transparent", letterSpacing: "0.08em" }}>
                  <span>{item.label}</span>
                  {item.href === "/accounts" && accounts != null && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md leading-none"
                      style={{ background: badgeBg, color: path === item.href ? "#f97316" : txtOff }}>
                      {accounts}
                    </span>
                  )}
                  {item.href === "/contacts" && totalContacts != null && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md leading-none"
                      style={{ background: badgeBg, color: path === item.href ? "#f97316" : txtOff }}>
                      {totalContacts}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        <main style={{ background: "var(--bg)", minHeight: "calc(100vh - 76px)" }}>
          {children}
        </main>

        <LogoutConfirm
          open={confirmLogout}
          busy={loggingOut}
          onCancel={() => setConfirmLogout(false)}
          onConfirm={logout}
        />
      </body>
    </html>
  );
}
