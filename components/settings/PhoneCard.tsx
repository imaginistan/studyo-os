"use client";

/** Telefon ve ortak yazar: ağ erişimini açar, eşleştirme kodu verir, cihazları siler. */
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { api } from "@/components/studio/types";

interface State {
  acik: boolean;
  kod: string | null;
  cihazlar: { id: string; ad: string; eklendi: string }[];
  urls: string[];
}

export function PhoneCard() {
  const t = useTranslations("pairing");
  const locale = useLocale();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Kod beklerken telefon bağlanınca liste kendiliğinden yenilensin
  const waiting = !!s?.kod;
  useEffect(() => {
    const load = () => api<State>("/api/telefon").then(setS).catch((e) => setError((e as Error).message));
    void load();
    if (!waiting) return;
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [waiting]);

  const act = async (b: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      setS(await api<State>("/api/telefon", { method: "POST", body: JSON.stringify(b) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2.5 rounded-lg border border-line bg-panel-raised/30 px-3.5 py-3">
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1.5" checked={s?.acik ?? false} disabled={!s || busy} onChange={(e) => act({ action: "open", open: e.target.checked })} />
        <span>
          <span className="block font-serif text-base leading-tight">{t("title")}</span>
          <span className="block text-xs leading-relaxed text-ink-muted">{t("sub")}</span>
        </span>
      </label>
      {s?.acik && (
        <>
          {s.urls.length ? (
            s.urls.map((u) => <code key={u} className="block select-all rounded bg-bg px-2 py-1 text-xs">{u}</code>)
          ) : (
            <p className="text-xs italic text-ink-muted">{t("noLan")}</p>
          )}
          {s.kod ? (
            <p className="text-xs text-ink-muted" aria-live="polite">
              {t("code")}
              <strong className="mt-1 block select-all font-mono text-2xl tracking-[0.2em] text-ink">{`${s.kod.slice(0, 4)}-${s.kod.slice(4)}`}</strong>
              {t("codeHint")}
            </p>
          ) : (
            <button onClick={() => act({ action: "code" })} disabled={busy} className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-40">
              {t("newCode")}
            </button>
          )}
          <p className="text-[11px] leading-relaxed text-ink-muted">{t("trust")}</p>
        </>
      )}
      {!!s?.cihazlar.length && (
        <ul className="space-y-1 border-t border-line pt-2 text-xs">
          {s.cihazlar.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2">
              <span>
                {d.ad} <span className="text-ink-muted">· {new Date(d.eklendi).toLocaleDateString(locale)}</span>
              </span>
              <button onClick={() => act({ action: "remove", id: d.id })} disabled={busy} className="text-danger hover:underline">
                {t("remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </section>
  );
}
