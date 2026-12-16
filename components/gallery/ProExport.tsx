"use client";

/**
 * Pro Dışa Aktarma: mesleğe göre profesyonel çıktılar (PDF, Fountain, CSV, MP4, MP3, web/bülten paketi).
 * Hepsi yerelde üretilir; "Stüdyo OS ile üretildi" imzası isteğe bağlıdır.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { api, type Project } from "@/components/studio/types";
import SupportForm from "./SupportForm";

type Profession = "director" | "producer" | "publisher" | "journalist" | "archive";
interface Kind {
  id: string;
  profession: Profession;
  title: string;
  format: string;
  desc: string;
  needs: ("pdf" | "ffmpeg" | "tts")[];
  ai?: boolean;
  slow?: boolean;
}
interface Recent {
  file: string;
  name: string;
  title: string;
  at: string;
  size: number;
}
interface Info {
  kinds: Kind[];
  professions: Record<Profession, string>;
  focus: string | null;
  capabilities: { pdf: boolean; ffmpeg: boolean };
  recent: Recent[];
}
interface Made {
  file: string;
  name: string;
  size: number;
  note?: string;
  extra?: Made[];
}

const ORDER: Profession[] = ["director", "producer", "publisher", "journalist", "archive"];
const GLYPH: Record<Profession, string> = { director: "◐", producer: "▤", publisher: "❡", journalist: "✎", archive: "❦" };
const SIGN_KEY = "studyo:imza";

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const href = (f: string, show = false) => `/api/export/indir?f=${encodeURIComponent(f)}${show ? "&goster=1" : ""}`;
const viewable = (f: string) => /\.(pdf|mp4|mp3|png)$/i.test(f);

export default function ProExport({ project }: { project: Project | null }) {
  const t = useTranslations("proExport");
  const locale = useLocale();
  const kt = (k: Kind, f: "title" | "desc") => (t.has(`kind.${k.id}.${f}`) ? t(`kind.${k.id}.${f}`) : k[f]);
  const [info, setInfo] = useState<Info | null>(null);
  const [tab, setTab] = useState<Profession>("director");
  const [signature, setSignature] = useState(true);
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [made, setMade] = useState<Record<string, Made>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const tabSet = useRef(false);

  const load = useCallback(() => {
    if (!project) return;
    api<Info>(`/api/export?projectId=${project.id}`)
      .then((d) => {
        setInfo(d);
        if (!tabSet.current && ORDER.includes(d.focus as Profession)) setTab(d.focus as Profession);
        tabSet.current = true;
      })
      .catch(() => {});
  }, [project]);
  useEffect(load, [load]);
  useEffect(() => {
    setSignature(localStorage.getItem(SIGN_KEY) !== "0");
  }, []);

  const toggleSign = (v: boolean) => {
    setSignature(v);
    localStorage.setItem(SIGN_KEY, v ? "1" : "0");
  };

  const run = async (k: Kind) => {
    if (!project) return;
    setBusy(k.id);
    setErrors((e) => ({ ...e, [k.id]: "" }));
    try {
      const r = await api<Made>("/api/export", { method: "POST", body: JSON.stringify({ projectId: project.id, kind: k.id, signature, ai, lang: locale === "en" ? "en" : "tr" }) });
      setMade((m) => ({ ...m, [k.id]: r }));
      load();
    } catch (e) {
      setErrors((x) => ({ ...x, [k.id]: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  };

  if (!info) return null;
  const caps = info.capabilities;
  const kinds = info.kinds.filter((k) => k.profession === tab);
  const blocked = (k: Kind) => (k.needs.includes("ffmpeg") && !caps.ffmpeg ? t("noFfmpeg") : null);

  return (
    <section className="overflow-hidden rounded-lg border border-ochre/40 bg-gradient-to-b from-ochre/[0.07] to-transparent">
      <div className="flex flex-wrap items-end gap-3 border-b border-line/70 px-3.5 pb-2.5 pt-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] uppercase tracking-[0.22em] text-ochre">{t("eyebrow")}</p>
          <h3 className="font-serif text-lg leading-tight">{t("title")}</h3>
          <p className="text-xs leading-snug text-ink-muted">{t("subtitle")}</p>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <label className="flex cursor-pointer items-center gap-2" title={t("signHint")}>
            <input type="checkbox" checked={signature} onChange={(e) => toggleSign(e.target.checked)} className="accent-[var(--ui-accent)]" />
            <span>{t.rich("sign", { em: (c) => <em className="font-serif not-italic">{c}</em> })}</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2" title={t("aiHint")}>
            <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} className="accent-[var(--ui-accent)]" />
            <span>{t("ai")}</span>
          </label>
        </div>
      </div>

      <div role="tablist" className="flex gap-1 overflow-x-auto px-2.5 pt-2">
        {ORDER.map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={tab === p}
            onClick={() => setTab(p)}
            className={`flex shrink-0 items-center gap-1.5 rounded-t-md border-b-2 px-3 py-1.5 text-sm ${
              tab === p ? "border-ochre bg-panel-raised/70 text-ink" : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            <span className="text-ochre">{GLYPH[p]}</span>
            {t(`prof.${p}`)}
            {info.focus === p && <span className="size-1.5 rounded-full bg-ochre" title={t("yourFocus")} />}
          </button>
        ))}
      </div>

      <div className="grid gap-2.5 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {kinds.map((k) => {
          const m = made[k.id];
          const err = errors[k.id];
          const block = blocked(k);
          const isBusy = busy === k.id;
          return (
            <div key={k.id} className="flex flex-col rounded-md border border-line bg-panel px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-serif text-[15.5px] leading-tight">{kt(k, "title")}</h4>
                <span className="shrink-0 rounded-sm bg-panel-raised px-1.5 py-0.5 font-mono text-[10.5px] text-ochre">{k.format}</span>
              </div>
              <p className="mt-1 flex-1 text-xs leading-snug text-ink-muted">{kt(k, "desc")}</p>
              {k.needs.includes("pdf") && !caps.pdf && (
                <p className="mt-1 text-[11px] text-ochre">{t("noChrome")}</p>
              )}
              {k.needs.includes("tts") && <p className="mt-1 text-[11px] text-ink-muted">{t("ttsNet")}</p>}
              {err && <p className="mt-1.5 rounded bg-danger/15 px-2 py-1 text-[11.5px] leading-snug text-danger">{err}</p>}
              {m && (
                <div className="mt-1.5 rounded bg-sage/15 px-2 py-1.5 text-[11.5px] leading-snug">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a href={href(m.file)} className="font-semibold text-ink underline decoration-ochre underline-offset-2">
                      {t("download", { name: m.name })}
                    </a>
                    {viewable(m.file) && (
                      <a href={href(m.file, true)} target="_blank" rel="noreferrer" className="text-ink-muted underline underline-offset-2 hover:text-ink">
                        {t("open")}
                      </a>
                    )}
                    <span className="text-ink-muted">{size(m.size)}</span>
                    {m.extra?.map((x) => (
                      <a key={x.file} href={href(x.file)} className="text-ink underline decoration-ochre/60 underline-offset-2">
                        + {x.name}
                      </a>
                    ))}
                  </div>
                  {m.note && <p className="mt-1 text-ink-muted">{m.note}</p>}
                </div>
              )}
              <button
                onClick={() => run(k)}
                disabled={!!busy || !project || !!block}
                title={block ?? undefined}
                className="mt-2 rounded-md border border-ochre/60 px-3 py-1 text-sm text-ink hover:bg-ochre/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isBusy ? (k.slow ? t("preparingSlow") : t("preparing")) : block ?? (m ? t("remake") : t("make"))}
              </button>
            </div>
          );
        })}
      </div>

      {tab === "archive" && project && <SupportForm projectId={project.id} />}

      {info.recent.length > 0 && (
        <details className="border-t border-line/70 px-3.5 py-2 text-xs">
          <summary className="cursor-pointer text-ink-muted hover:text-ink">{t("recent", { n: info.recent.length })}</summary>
          <ul className="mt-1.5 space-y-1">
            {info.recent.map((r) => (
              <li key={r.file} className="flex items-center justify-between gap-3 rounded bg-panel-raised/50 px-2 py-1">
                <a href={href(r.file)} className="min-w-0 truncate hover:underline">
                  <span className="text-ink">{r.title}</span> <span className="text-ink-muted">· {r.name}</span>
                </a>
                <span className="shrink-0 text-ink-muted">
                  {size(r.size)} · {new Date(r.at).toLocaleString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-ink-muted">{t("folder")}</p>
        </details>
      )}
    </section>
  );
}
