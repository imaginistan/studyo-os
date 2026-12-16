"use client";

/**
 * Atölye Kiti (.studyo): kadroyu, skill'leri, manifestoyu ve temayı tek dosyada dışa aktar / yükle.
 * Yüklemeden önce ne değişeceği gösterilir; onaylayınca kurulur (önce otomatik yedek alınır).
 */
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

interface KitPlan {
  ad: string;
  olusturuldu?: string;
  newAgents: string[];
  updatedAgents: string[];
  skippedAgents: { id: string; reason: string }[];
  newSkills: string[];
  updatedSkills: string[];
  manifesto: "yok" | "aynı" | "değişecek";
  theme: { id: string; known: boolean; changes: boolean } | null;
  warnings: string[];
  backup?: string;
}

async function send(file: File, preview: boolean): Promise<KitPlan> {
  const res = await fetch(`/api/kit${preview ? "?onizle=1" : ""}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `İstek başarısız (${res.status})`);
  return (data.plan ?? data.result) as KitPlan;
}

const List = ({ label, items, tone = "", at = false }: { label: string; items: string[]; tone?: string; at?: boolean }) =>
  items.length ? (
    <div>
      <p className={`text-xs font-semibold ${tone}`}>
        {label} · {items.length}
      </p>
      <p className="text-xs leading-relaxed text-ink-muted">{items.map((x) => (at ? `@${x}` : x)).join(", ")}</p>
    </div>
  ) : null;

export default function KitButtons() {
  const t = useTranslations("kit");
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<KitPlan | null>(null);
  const [done, setDone] = useState<KitPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      setPlan(await send(f, true));
      setFile(f);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const install = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      setDone(await send(file, false));
      setPlan(null);
      setFile(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const nothing =
    plan &&
    !plan.newAgents.length &&
    !plan.updatedAgents.length &&
    !plan.newSkills.length &&
    !plan.updatedSkills.length &&
    plan.manifesto !== "değişecek" &&
    !plan.theme?.changes;

  return (
    <>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <a
          href="/api/kit"
          download
          title={t("exportHint")}
          className="rounded-md border border-line px-2 py-1.5 text-center text-[12.5px] leading-tight text-ink/85 hover:border-ochre hover:bg-panel-raised"
        >
          {t("exportA")}
          <br />
          {t("exportB")} <span className="text-ink-muted">.studyo</span>
        </a>
        <button
          onClick={() => input.current?.click()}
          disabled={busy}
          title={t("importHint")}
          className="rounded-md border border-line px-2 py-1.5 text-[12.5px] leading-tight text-ink/85 hover:border-ochre hover:bg-panel-raised disabled:opacity-50"
        >
          {busy && !plan ? t("reading") : (
            <>
              {t("importA")}
              <br />
              {t("importB")} <span className="text-ink-muted">.studyo</span>
            </>
          )}
        </button>
        <input ref={input} type="file" accept=".studyo,.zip" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {error && !plan && <p className="mt-1.5 rounded bg-danger/15 px-2 py-1 text-xs text-danger">{error}</p>}
      {done && (
        <p className="mt-1.5 rounded bg-sage/15 px-2 py-1.5 text-xs leading-snug">
          {t("installed", { added: done.newAgents.length, updated: done.updatedAgents.length, skills: done.newSkills.length + done.updatedSkills.length })}
          {done.manifesto === "değişecek" ? t("plusManifesto") : ""}.{done.theme?.changes ? ` ${t("themeNext")}` : ""} {t("backup")}{" "}
          <code className="break-all">{done.backup}</code>
        </p>
      )}

      {plan && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onMouseDown={() => !busy && setPlan(null)}>
          <div
            role="dialog"
            aria-label={t("dialog")}
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-line bg-panel p-5 shadow-2xl shadow-black/60"
          >
            <p className="text-[11px] uppercase tracking-[0.18em] text-ochre">{t("dialog")}</p>
            <h3 className="font-serif text-2xl leading-tight">{plan.ad}</h3>
            {plan.olusturuldu && (
              <p className="text-xs text-ink-muted">{t("dated", { date: new Date(plan.olusturuldu).toLocaleString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) })}</p>
            )}
            <div className="mt-4 space-y-2.5 rounded-lg border border-line bg-panel-raised/40 p-3">
              {nothing ? (
                <p className="text-sm text-ink-muted">{t("same")}</p>
              ) : (
                <>
                  <List label={t("addAgents")} items={plan.newAgents} tone="text-sage" at />
                  <List label={t("updateAgents")} items={plan.updatedAgents} tone="text-ochre" at />
                  <List label={t("newSkills")} items={plan.newSkills.map((s) => `${s}.md`)} tone="text-sage" />
                  <List label={t("updateSkills")} items={plan.updatedSkills.map((s) => `${s}.md`)} tone="text-ochre" />
                  {plan.manifesto === "değişecek" && <p className="text-xs font-semibold text-ochre">{t("manifestoChange")}</p>}
                  {plan.theme?.changes && <p className="text-xs font-semibold text-ochre">{t("theme", { id: plan.theme.id })}</p>}
                </>
              )}
              <List label={t("skipAgents")} items={plan.skippedAgents.map((s) => `@${s.id} (${s.reason})`)} tone="text-danger" />
              {plan.warnings.map((w) => (
                <p key={w} className="text-xs text-ink-muted">
                  ⚠ {w}
                </p>
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              {t.rich("safety", { code: (c) => <code>{c}</code> })}
            </p>
            {error && <p className="mt-2 rounded bg-danger/15 px-2 py-1 text-xs text-danger">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setPlan(null)} disabled={busy} className="rounded-md px-3 py-1.5 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
                {t("cancel")}
              </button>
              <button onClick={install} disabled={busy || !!nothing} className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110 disabled:opacity-40">
                {busy ? t("installing") : t("install")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
