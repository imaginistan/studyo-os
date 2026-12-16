"use client";

/**
 * "Hayal Gücünü Zorla (3 Mutasyon)": düğme + karşılaştırmalı mutasyon kartları.
 * Sohbette ve Eserler'de ortak kullanılır.
 */
import { useTranslations } from "next-intl";
import { useState } from "react";
import Markdown from "./Markdown";
import type { Message, MutationKey, MutationOption } from "@/components/studio/types";

const TONE: Record<MutationKey, { mark: string; hint: string; color: string }> = {
  minimal: { mark: "—", hint: "", color: "#8fa3a3" },
  surreal: { mark: "◐", hint: "", color: "#c08a2e" },
  ciplak: { mark: "■", hint: "", color: "#a8432c" },
};

async function post<T>(url: string, payload: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "İşlem yapılamadı.");
  return j as T;
}

/** Düğme: mesajı ya da eseri 3 mutasyona kırar. Sonuç kartı sohbete düşer; onDone ile döner. */
export function MutateButton({ messageId, taskId, onDone, compact = false }: { messageId?: string; taskId?: string; onDone?: (m: Message) => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const tr = useTranslations("mutations");
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const j = await post<{ message: Message }>("/api/mutasyon", { messageId, taskId });
      onDone?.(j.message);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        onClick={run}
        disabled={busy}
        title={tr("hint")}
        className={`group inline-flex items-center gap-1.5 rounded-md border border-dashed border-ochre/60 text-ink/90 hover:border-ochre hover:bg-ochre/10 disabled:opacity-60 ${compact ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs"}`}
      >
        <span aria-hidden className="font-hand text-[15px] leading-none text-ochre">✶</span>
        {busy ? tr("busy") : tr("button")}
      </button>
      {err && <span className="text-xs text-danger">{err}</span>}
    </span>
  );
}

/** Üç mutasyonu yan yana gösterir; seçileni ana taslak yapar. */
export function MutationCards({
  messageId,
  title,
  options,
  chosen,
  onChosen,
  wide = false,
}: {
  wide?: boolean;
  messageId: string;
  title?: string;
  options: MutationOption[];
  chosen?: MutationKey | null;
  onChosen?: (key: MutationKey) => void;
}) {
  const [open, setOpen] = useState<MutationKey | null>(null);
  const [busy, setBusy] = useState<MutationKey | null>(null);
  const [picked, setPicked] = useState<MutationKey | null>(chosen ?? null);
  const [err, setErr] = useState<string | null>(null);
  const done = picked ?? chosen ?? null;
  const tr = useTranslations("mutations");

  const choose = async (key: MutationKey) => {
    setBusy(key);
    setErr(null);
    try {
      await post("/api/mutasyon/sec", { messageId, key });
      setPicked(key);
      onChosen?.(key);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <p>
        <span className="block font-hand text-[20px] leading-none text-ochre">{tr("title")}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-muted">{title ? `“${title}” · ` : ""}{tr("three")}</span>
      </p>
      <div className={`grid gap-2 ${wide ? "md:grid-cols-3" : ""}`}>
        {options.map((o) => {
          const t = TONE[o.key];
          const isChosen = done === o.key;
          const dim = done && !isChosen;
          return (
            <article
              key={o.key}
              className={`flex flex-col rounded-md border bg-panel/70 p-2.5 transition-opacity ${isChosen ? "border-ochre shadow-[0_0_0_1px_var(--ui-ochre,#c08a2e)]" : "border-line"} ${dim ? "opacity-50" : ""}`}
              style={{ borderTop: `3px solid ${t.color}` }}
            >
              <header className="mb-1">
                <p className="font-serif text-[15px] leading-tight text-ink">
                  <span aria-hidden className="mr-1" style={{ color: t.color }}>
                    {t.mark}
                  </span>
                  {o.label}
                </p>
                <p className="text-[10.5px] uppercase tracking-wider text-ink-muted">{tr(`tone.${o.key}`)}</p>
              </header>
              <p className="text-[13px] leading-snug text-ink/90">{o.summary}</p>
              {open === o.key && (
                <div className="mt-2 max-h-80 overflow-y-auto border-t border-line pt-2 text-[13.5px] leading-relaxed">
                  <Markdown text={o.content} />
                </div>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                <button onClick={() => setOpen((x) => (x === o.key ? null : o.key))} className="text-xs text-ink-muted underline-offset-2 hover:text-ink hover:underline">
                  {open === o.key ? tr("close") : tr("readAll")}
                </button>
                {isChosen ? (
                  <span className="ml-auto text-xs text-ochre">✓ {tr("mainDraft")}</span>
                ) : !done ? (
                  <button
                    onClick={() => choose(o.key)}
                    disabled={!!busy}
                    className="ml-auto rounded-md bg-accent px-2.5 py-1 text-xs text-accent-ink hover:brightness-110 disabled:opacity-50"
                  >
                    {busy === o.key ? tr("choosing") : tr("choose")}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {done ? (
        <p className="text-[11px] text-ink-muted">{tr("chosenNote")}</p>
      ) : (
        <p className="text-[11px] text-ink-muted">{tr("chooseNote")}</p>
      )}
      {err && <p className="text-xs text-danger">{err}</p>}
    </div>
  );
}
