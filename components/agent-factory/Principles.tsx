"use client";

/**
 * Ajan Stüdyosu → "Öğrenilen İlkeler (Evrim Hafızası)":
 * ajanın kurucudan öğrendiği tek cümlelik ilkeler. Gör, düzenle, kapat/aç, sil, elle ekle, sıfırla.
 */
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { api, type AgentPrinciple } from "@/components/studio/types";

const SOURCE: Record<AgentPrinciple["source"], { label: string; cls: string }> = {
  approved: { label: "onay", cls: "border-sage/60 text-sage" },
  edited: { label: "düzeltme", cls: "border-ochre/70 text-ochre" },
  revision: { label: "revize", cls: "border-line text-ink-muted" },
  rejected: { label: "red", cls: "border-danger/60 text-danger" },
  mutation: { label: "mutasyon seçimi", cls: "border-ochre/70 text-ochre" },
  reader: { label: "okuyucu notu", cls: "border-sage/60 text-sage" },
  manual: { label: "elle", cls: "border-line text-ink-muted" },
};

const whenIn = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short", year: "numeric" });

export default function Principles({ agentId, agentName }: { agentId: string; agentName: string }) {
  const t = useTranslations("principles");
  const locale = useLocale();
  const when = (iso: string) => whenIn(iso, locale);
  const [rows, setRows] = useState<AgentPrinciple[] | null>(null);
  const [file, setFile] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(() => {
    api<{ principles: AgentPrinciple[]; file: string }>(`/api/ilkeler?agentId=${encodeURIComponent(agentId)}`)
      .then((j) => {
        setRows(j.principles);
        setFile(j.file);
      })
      .catch((e) => setError((e as Error).message));
  }, [agentId]);

  useEffect(() => {
    setRows(null);
    setConfirmReset(false);
    setEdit(null);
    load();
  }, [load]);

  useEffect(() => {
    const on = (ev: Event) => {
      const e = (ev as CustomEvent).detail;
      if (e?.type === "principles_changed" && e.agentId === agentId) load();
    };
    window.addEventListener("studyo:event", on);
    return () => window.removeEventListener("studyo:event", on);
  }, [agentId, load]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const patch = (id: string, body: Record<string, unknown>) => run(() => api(`/api/ilkeler/${id}`, { method: "PATCH", body: JSON.stringify(body) }));
  const active = rows?.filter((r) => r.isActive).length ?? 0;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-panel-raised/40 p-4">
        <p className="font-hand text-[20px] leading-none text-ochre">{t("title")}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink/90">
          {t("intro", { name: agentName })}
        </p>
        <p className="mt-1.5 text-xs text-ink-muted">
          {rows ? t("counts", { active, off: rows.length - active }) : t("loading")}
          {file && (
            <>
              {" "}
              · {t("file")} <code className="text-[11px]">{file}</code>
            </>
          )}
        </p>
      </div>

      {rows && rows.length === 0 && (
        <p className="rounded-md border border-dashed border-line p-4 text-sm italic text-ink-muted">
          {t("empty")}
        </p>
      )}

      <ul className="space-y-2">
        {rows?.map((r) => {
          const s = SOURCE[r.source];
          const editing = edit?.id === r.id;
          return (
            <li key={r.id} className={`rounded-md border border-line bg-panel/60 px-3 py-2.5 ${r.isActive ? "" : "opacity-55"}`}>
              {editing ? (
                <textarea
                  value={edit.text}
                  onChange={(e) => setEdit({ id: r.id, text: e.target.value })}
                  rows={2}
                  autoFocus
                  aria-label={t("editAria")}
                  className="w-full resize-y rounded-md border border-line bg-bg px-2.5 py-1.5 font-serif text-[15px] leading-snug outline-none focus:border-ochre"
                />
              ) : (
                <p className={`font-serif text-[15px] leading-snug ${r.isActive ? "text-ink" : "text-ink-muted line-through"}`}>{r.principle}</p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-ink-muted">
                <span className={`rounded-sm border px-1.5 uppercase tracking-wider ${s.cls}`}>{t(`source.${r.source}`)}</span>
                <span>{when(r.createdAt)}</span>
                {r.taskTitle && <span className="max-w-[16rem] truncate">· {r.taskTitle}</span>}
                {r.evidence && (
                  <span className="max-w-[22rem] truncate italic" title={r.evidence}>
                    · “{r.evidence}”
                  </span>
                )}
                <span className="ml-auto flex gap-2">
                  {editing ? (
                    <>
                      <button onClick={() => edit && patch(r.id, { principle: edit.text }).then(() => setEdit(null))} className="text-ochre hover:underline">
                        {t("save")}
                      </button>
                      <button onClick={() => setEdit(null)} className="hover:text-ink">
                        {t("cancel")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEdit({ id: r.id, text: r.principle })} className="hover:text-ink">
                        {t("edit")}
                      </button>
                      <button onClick={() => patch(r.id, { isActive: !r.isActive })} className="hover:text-ink">
                        {r.isActive ? t("turnOff") : t("turnOn")}
                      </button>
                      <button onClick={() => run(() => api(`/api/ilkeler/${r.id}`, { method: "DELETE" }))} className="hover:text-danger">
                        {t("delete")}
                      </button>
                    </>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="rounded-md border border-line p-3">
        <label className="block text-xs text-ink-muted">
          {t("addManual")}
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            placeholder={t("addPh")}
            className="mt-1 w-full resize-y rounded-md border border-line bg-bg px-2.5 py-1.5 font-serif text-[15px] text-ink outline-none focus:border-ochre"
          />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              run(async () => {
                await api("/api/ilkeler", { method: "POST", body: JSON.stringify({ agentId, principle: draft }) });
                setDraft("");
              })
            }
            disabled={draft.trim().length < 8}
            className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-40"
          >
            {t("add")}
          </button>
          {rows && rows.length > 0 &&
            (confirmReset ? (
              <span className="ml-auto flex items-center gap-2 text-xs">
                <span className="text-danger">{t("resetWarn", { n: rows.length })}</span>
                <button
                  onClick={() => run(() => api(`/api/ilkeler?agentId=${encodeURIComponent(agentId)}`, { method: "DELETE" })).then(() => setConfirmReset(false))}
                  className="rounded-md border border-danger/60 px-2.5 py-1 text-danger hover:bg-danger/10"
                >
                  {t("resetYes")}
                </button>
                <button onClick={() => setConfirmReset(false)} className="hover:text-ink">
                  {t("cancel")}
                </button>
              </span>
            ) : (
              <button onClick={() => setConfirmReset(true)} className="ml-auto rounded-md px-2.5 py-1 text-xs text-ink-muted hover:text-danger">
                {t("reset")}
              </button>
            ))}
        </div>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
