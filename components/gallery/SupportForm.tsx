"use client";

/**
 * Okuma Odası dayanışma bloğu formu (%0 komisyon): sanatçının kendi destek bağlantıları,
 * somut üretim hedefi ve isteğe bağlı IBAN. Ayarlar proje başına data/destek.json'a yazılır.
 */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { api } from "@/components/studio/types";

const PLATFORMS = ["opencollective", "steady", "kofi", "stripe", "liberapay", "patreon", "paypal", "web"] as const;
const LABEL: Record<(typeof PLATFORMS)[number], string> = {
  opencollective: "Open Collective",
  steady: "Steady",
  kofi: "Ko-fi",
  stripe: "Stripe",
  liberapay: "Liberapay",
  patreon: "Patreon",
  paypal: "PayPal",
  web: "Web",
};

interface Cfg {
  enabled: boolean;
  heading: string;
  goal: string;
  raised?: number;
  target?: number;
  currency: string;
  links: { platform: (typeof PLATFORMS)[number]; url: string; label?: string }[];
  iban: string;
  holder: string;
  note: string;
}

const input = "mt-1 w-full rounded-md border border-line bg-bg px-2 py-1.5 text-[13px] text-ink outline-none focus:border-ochre";

export default function SupportForm({ projectId }: { projectId: string }) {
  const t = useTranslations("proExport.support");
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [asDefault, setAsDefault] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Cfg>(`/api/destek?projectId=${projectId}`).then(setCfg).catch(() => {});
  }, [projectId]);
  if (!cfg) return null;
  const set = (patch: Partial<Cfg>) => setCfg((c) => (c ? { ...c, ...patch } : c));
  const num = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v.replace(",", ".")) || 0));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const config = { ...cfg, links: cfg.links.filter((l) => l.url.trim()) };
      const d = await api<Cfg>("/api/destek", { method: "PUT", body: JSON.stringify({ projectId, config, asDefault }) });
      setCfg(d);
      setMsg({ ok: true, text: t("saved") });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="mx-3 mb-3 rounded-md border border-line bg-panel px-3 py-2" open={cfg.enabled}>
      <summary className="cursor-pointer font-serif text-[15px]">{t("title")}</summary>
      <p className="mt-1 text-xs leading-snug text-ink-muted">{t("hint")}</p>
      <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="accent-[var(--ui-accent)]" />
        {t("enabled")}
      </label>
      {cfg.enabled && (
        <div className="mt-2 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs text-ink-muted">
              {t("heading")}
              <input value={cfg.heading} onChange={(e) => set({ heading: e.target.value })} placeholder={t("headingPh")} className={input} />
            </label>
            <label className="block text-xs text-ink-muted">
              {t("goal")}
              <input value={cfg.goal} onChange={(e) => set({ goal: e.target.value })} placeholder={t("goalPh")} className={input} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-xs text-ink-muted">
              {t("raised")}
              <input inputMode="decimal" value={cfg.raised ?? ""} onChange={(e) => set({ raised: num(e.target.value) })} className={input} />
            </label>
            <label className="block text-xs text-ink-muted">
              {t("target")}
              <input inputMode="decimal" value={cfg.target ?? ""} onChange={(e) => set({ target: num(e.target.value) })} className={input} />
            </label>
            <label className="block text-xs text-ink-muted">
              {t("currency")}
              <input value={cfg.currency} onChange={(e) => set({ currency: e.target.value })} className={input} />
            </label>
          </div>
          <div>
            <p className="text-xs text-ink-muted">{t("links")}</p>
            {cfg.links.map((l, i) => (
              <div key={i} className="mt-1 flex gap-1.5">
                <select
                  value={l.platform}
                  onChange={(e) => set({ links: cfg.links.map((x, j) => (j === i ? { ...x, platform: e.target.value as Cfg["links"][number]["platform"] } : x)) })}
                  className="rounded-md border border-line bg-bg px-1.5 text-[13px] text-ink"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {LABEL[p]}
                    </option>
                  ))}
                </select>
                <input
                  value={l.url}
                  onChange={(e) => set({ links: cfg.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
                  placeholder="https://"
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1 font-mono text-[12.5px] text-ink outline-none focus:border-ochre"
                />
                <button onClick={() => set({ links: cfg.links.filter((_, j) => j !== i) })} className="px-1 text-xs text-danger" title={t("remove")}>
                  ×
                </button>
              </div>
            ))}
            {cfg.links.length < 6 && (
              <button onClick={() => set({ links: [...cfg.links, { platform: "opencollective", url: "" }] })} className="mt-1 text-xs text-ochre hover:underline">
                {t("addLink")}
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs text-ink-muted">
              {t("iban")}
              <input value={cfg.iban} onChange={(e) => set({ iban: e.target.value })} spellCheck={false} className={`${input} font-mono`} />
            </label>
            <label className="block text-xs text-ink-muted">
              {t("holder")}
              <input value={cfg.holder} onChange={(e) => set({ holder: e.target.value })} className={input} />
            </label>
          </div>
          <label className="block text-xs text-ink-muted">
            {t("note")}
            <input value={cfg.note} onChange={(e) => set({ note: e.target.value })} className={input} />
          </label>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
          <input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} className="accent-[var(--ui-accent)]" />
          {t("asDefault")}
        </label>
        <button onClick={save} disabled={busy} className="ml-auto rounded-md border border-ochre/60 px-3 py-1 text-sm hover:bg-ochre/15 disabled:opacity-40">
          {busy ? "…" : t("save")}
        </button>
      </div>
      {msg && <p className={`mt-1 text-xs ${msg.ok ? "text-sage" : "text-danger"}`}>{msg.text}</p>}
    </details>
  );
}
