"use client";
import { useEffect, useState } from "react";

interface Campaign { name: string; signature_title: string; phone: string; }
interface Config {
  campaign: Campaign; schedule: string[]; emails_per_account: number; delay_seconds: number; accounts: unknown[];
  track_opens: boolean; track_clicks: boolean; timezone: string | null; tracking_url?: { url: string | null; local: boolean };
}

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="glass p-6">
      <div className="mb-5">
        <h2 className="font-bold text-base" style={{ color: "var(--fg)" }}>{title}</h2>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>{desc}</p>
      </div>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const [config, setConfig] = useState<Config | null>(null);
  const [newTime, setNewTime] = useState("");
  const [msg, setMsg] = useState({ text: "", ok: true });
  // Typed values stay as text so the user can clear/retype freely; they are checked when saved.
  const [perText, setPerText] = useState("");
  const [delayText, setDelayText] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 15000); return () => clearInterval(t); }, []);
  const browserTz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  const showNotif = (text: string, ok = true) => { setMsg({ text, ok }); setTimeout(() => setMsg({ text: "", ok: true }), 3000); };
  const load = async () => { const r = await fetch("/api/config"); setConfig(await r.json()); };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!config) return;
    setPerText(String(config.emails_per_account));
    setDelayText(String(config.delay_seconds));
  }, [config?.emails_per_account, config?.delay_seconds]); // eslint-disable-line react-hooks/exhaustive-deps

  const savePartial = async (data: Partial<Config>) => {
    try {
      const r = await fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setConfig(d.config);
      showNotif("Settings saved!");
    } catch (e) {
      showNotif("Save failed: " + (e instanceof Error ? e.message : String(e)), false);
    }
  };

  if (!config) return (
    <div className="max-w-3xl mx-auto px-4 py-8 flex items-center justify-center h-64">
      <div className="text-sm animate-pulse" style={{ color: "var(--muted)" }}>Loading settings…</div>
    </div>
  );

  const setCampaign = (f: keyof Campaign, v: string) => setConfig({ ...config, campaign: { ...config.campaign, [f]: v } });

  const addTime = async () => {
    if (!newTime) return showNotif("Pick a time first", false);
    if (config.schedule.includes(newTime)) return showNotif(`${newTime} is already scheduled`, false);
    await savePartial({ schedule: [...config.schedule, newTime].sort() });
    setNewTime("");
  };
  const activeTz = config.timezone ?? browserTz;
  // Plain computation (not a hook): this runs after the early return above, where hooks are not allowed.
  const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  const zones = Array.from(new Set([...supported, "UTC", activeTz])).sort();
  const nowThere = (() => {
    void tick;
    try { return new Intl.DateTimeFormat("en-GB", { timeZone: activeTz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()); }
    catch { return "--:--"; }
  })();

  const saveSend = () => {
    const per = perText.trim(), delay = delayText.trim();
    if (!/^\d+$/.test(per) || Number(per) < 1) return showNotif("Emails per account must be a whole number, 1 or more", false);
    if (!/^\d+$/.test(delay)) return showNotif("Delay must be a whole number of seconds (0 or more)", false);
    savePartial({ emails_per_account: Number(per), delay_seconds: Number(delay) });
  };
  const perNum = /^\d+$/.test(perText.trim()) && Number(perText) >= 1 ? Number(perText) : config.emails_per_account;
  const delayNum = /^\d+$/.test(delayText.trim()) ? Number(delayText) : config.delay_seconds;
  const removeTime = (t: string) => savePartial({ schedule: config.schedule.filter((s) => s !== t) });

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-extrabold" style={{ color: "var(--fg)" }}>Settings</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>Configure your campaign and automation settings</p>
        </div>
        {msg.text && (
          <span className="fixed bottom-6 right-6 z-50 text-sm font-semibold px-4 py-2 rounded-xl shadow-lg" style={{ background: `color-mix(in srgb, ${msg.ok ? "#22c55e" : "#ef4444"} 14%, var(--surface))`, color: msg.ok ? "#16a34a" : "#dc2626", border: `1px solid ${msg.ok ? "rgba(34,197,94,.25)" : "rgba(239,68,68,.25)"}` }}>
            {msg.text}
          </span>
        )}
      </div>

      {/* Campaign */}
      <Section title="Campaign Info" desc="Company details used in email signatures">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="label">Company Name</label>
            <input className="input" placeholder="Your company" value={config.campaign.name} onChange={(e) => setCampaign("name", e.target.value)} />
          </div>
          <div>
            <label className="label">Sender Title</label>
            <input className="input" placeholder="e.g. Sales Manager" value={config.campaign.signature_title} onChange={(e) => setCampaign("signature_title", e.target.value)} />
          </div>
          <div>
            <label className="label">Phone Number</label>
            <input className="input" placeholder="+1 555 123 4567" value={config.campaign.phone} onChange={(e) => setCampaign("phone", e.target.value)} />
          </div>
        </div>
        <button onClick={() => savePartial({ campaign: config.campaign })} className="btn-primary mt-5">Save Campaign Info</button>
      </Section>

      {/* Schedule */}
      <Section title="Send Schedule" desc="Bot will automatically send a batch at each time below">
        <div className="flex flex-wrap items-end gap-4 mb-5 p-4 rounded-xl" style={{ background: "var(--surface2)", border: "1px solid var(--border)" }}>
          <div className="flex-1 min-w-[220px]">
            <label className="label">Your timezone</label>
            <select className="input" value={activeTz} onChange={(e) => savePartial({ timezone: e.target.value })}>
              {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div>
            <p className="label">Time there now</p>
            <p className="text-2xl font-black tabular-nums leading-[42px]" style={{ color: "var(--fg)" }}>{nowThere}</p>
          </div>
          {config.timezone !== browserTz && (
            <button onClick={() => savePartial({ timezone: browserTz })} className="btn-ghost text-xs px-3 py-2">Use this device ({browserTz.replace(/_/g, " ")})</button>
          )}
          <p className="basis-full text-xs" style={{ color: "var(--muted)" }}>
            The times below are in this timezone. The bot runs on a server in another country, so it needs to know yours.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 mb-4">
          {config.schedule.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>No schedule times set.</p>}
          {config.schedule.map((t) => (
            <span key={t} className="flex items-center gap-2 text-sm font-mono font-semibold px-3.5 py-2 rounded-xl" style={{ background: "var(--surface2)", border: "1px solid var(--border)", color: "var(--fg)" }}>
              🕐 {t}
              <button onClick={() => removeTime(t)} className="ml-1 text-xs font-bold transition-opacity hover:opacity-50" style={{ color: "var(--muted)" }}>✕</button>
            </span>
          ))}
        </div>
        <div className="flex gap-3">
          <input type="time" className="input w-36" value={newTime} onChange={(e) => setNewTime(e.target.value)}
                 onKeyDown={(e) => { if (e.key === "Enter") addTime(); }} />
          <button onClick={addTime} className="btn-primary">Add &amp; Save Time</button>
        </div>
        <p className="text-xs mt-3" style={{ color: "var(--muted)" }}>
          Times are saved instantly. Bot must be started from the Dashboard; while running it picks up schedule changes automatically.
        </p>
      </Section>

      {/* Send settings */}
      <Section title="Send Settings" desc="Control how the bot sends emails">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Emails Per Account</label>
            <input type="number" inputMode="numeric" min={1} step={1} className="input" value={perText} placeholder="15"
                   onChange={(e) => setPerText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") saveSend(); }} />
            <p className="text-xs mt-1.5" style={{ color: "var(--muted)" }}>How many emails each account sends per batch. Any number, 1 or more.</p>
          </div>
          <div>
            <label className="label">Delay Between Sends</label>
            <div className="relative">
              <input type="number" inputMode="numeric" min={0} step={1} className="input" value={delayText} placeholder="15" style={{ paddingRight: 44 }}
                     onChange={(e) => setDelayText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") saveSend(); }} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: "var(--muted)" }}>sec</span>
            </div>
            <p className="text-xs mt-1.5" style={{ color: "var(--muted)" }}>Wait between each email. Any number of seconds, 0 or more.</p>
          </div>
        </div>
        <button onClick={saveSend} className="btn-primary mt-5">
          Save Send Settings
        </button>
      </Section>

      {/* Tracking */}
      <Section title="Email Tracking" desc="Find out which emails were opened and which links were clicked">
        {[
          { key: "track_opens" as const, title: "Track opens", text: "Adds an invisible 1-pixel image. When the reader's email app loads it, the email counts as opened." },
          { key: "track_clicks" as const, title: "Track link clicks", text: "Links in your template are routed through your dashboard so clicks can be counted. The reader still lands on the real page." },
        ].map((o) => (
          <label key={o.key} className="flex items-start gap-3 py-3 cursor-pointer select-none" style={{ borderTop: o.key === "track_opens" ? "none" : "1px solid var(--border)" }}>
            <input type="checkbox" className="mt-1 w-4 h-4 accent-orange-500" checked={config[o.key]}
                   onChange={(e) => savePartial({ [o.key]: e.target.checked })} />
            <span>
              <span className="block text-sm font-bold" style={{ color: "var(--fg)" }}>{o.title}</span>
              <span className="block text-xs mt-0.5" style={{ color: "var(--muted)" }}>{o.text}</span>
            </span>
          </label>
        ))}
        <p className="text-xs mt-3 leading-relaxed" style={{ color: !config.tracking_url?.url || config.tracking_url.local ? "#f59e0b" : "var(--muted)" }}>
          {!config.tracking_url?.url
            ? "Tracking address (TRACKING_BASE_URL) is not set yet, so emails are sent as plain text for now."
            : config.tracking_url.local
              ? `Tracking address ${config.tracking_url.url} is only reachable from this computer, so emails are sent as plain text for now.`
              : `Tracking address: ${config.tracking_url.url}`}
          {" "}See the <a href="/tracking" className="auth-link">Tracking page</a> for setup and results.
        </p>
      </Section>

      {/* Info box */}
      <div className="rounded-xl p-4 text-sm" style={{ background: "rgba(99,102,241,.08)", border: "1px solid rgba(99,102,241,.2)", color: "var(--fg)" }}>
        <p className="font-semibold mb-1" style={{ color: "#818cf8" }}>💡 How the bot works</p>
        <ul className="space-y-1 text-xs" style={{ color: "var(--muted)" }}>
          <li>• Bot reads all accounts and templates from this config</li>
          <li>• At each scheduled time, each account sends up to <strong style={{color:"var(--fg)"}}>{perNum.toLocaleString()}</strong> emails</li>
          <li>• Total per batch: <strong style={{color:"var(--fg)"}}>{config.accounts.length} accounts × {perNum.toLocaleString()} = {(config.accounts.length * perNum).toLocaleString()} emails</strong></li>
          <li>• Templates rotate automatically — each contact gets a different subject</li>
          <li>• <strong style={{color:"var(--fg)"}}>{delayNum}s</strong> delay between each email to avoid spam detection</li>
        </ul>
      </div>
    </div>
  );
}
