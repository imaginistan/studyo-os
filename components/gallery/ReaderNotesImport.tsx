"use client";

/**
 * "Okuyucu Notu Yükle (.json)": Okuma Odası'ndan dönen notları eserin altına danışman notu olarak ekler;
 * istenirse ajanların Evrim Hafızası'na da aktarır.
 */
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

interface Result {
  project: string;
  reader: string | null;
  added: number;
  duplicate: number;
  works: string[];
  learned: { agentId: string; principle: string }[];
}

export default function ReaderNotesImport({ projectId, tone = "dark", onDone }: { projectId?: string | null; tone?: "dark" | "paper"; onDone?: () => void }) {
  const t = useTranslations("readerNotes");
  const input = useRef<HTMLInputElement>(null);
  const [learn, setLearn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error(t("badJson"));
      }
      const r = await fetch("/api/okuyucu-notlari", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data, projectId: projectId ?? null, learn }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? t("failed"));
      const res = j as Result;
      const parts = [
        res.added ? (res.reader ? t("addedBy", { reader: res.reader, n: res.added, works: res.works.length }) : t("added", { n: res.added, works: res.works.length })) : t("none"),
        res.duplicate ? t("duplicate", { n: res.duplicate }) : "",
        res.learned.length ? t("learned", { n: res.learned.length }) : "",
      ].filter(Boolean);
      setMsg({ ok: true, text: `${parts.join(" · ")}.` });
      onDone?.();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const paper = tone === "paper";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <button
        onClick={() => input.current?.click()}
        disabled={busy}
        title={t("hint")}
        className={`rounded-md border px-2.5 py-1 disabled:opacity-50 ${paper ? "border-black/20 hover:bg-black/5" : "border-line text-ink hover:bg-panel-raised"}`}
      >
        {busy ? t("loading") : t("button")}
      </button>
      <label className={`flex cursor-pointer items-center gap-1.5 ${paper ? "opacity-75" : "text-ink-muted"}`} title={t("learnHint")}>
        <input type="checkbox" checked={learn} onChange={(e) => setLearn(e.target.checked)} className="accent-[var(--ui-accent)]" />
        {t("learn")}
      </label>
      {msg && <span className={msg.ok ? (paper ? "text-[#5f6b48]" : "text-sage") : "text-danger"}>{msg.text}</span>}
    </div>
  );
}
