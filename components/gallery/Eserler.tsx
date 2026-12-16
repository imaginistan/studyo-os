"use client";

/**
 * Eserler: projenin mühürlenmiş (onaylı) metinleri, görseller, sesler, müzikler, videolar, kurgu ve Vitrin Paketi.
 * Sonuçların "nerede" olduğu sorusunun cevabı burası.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import Markdown from "@/components/chat/Markdown";
import ProExport from "./ProExport";
import ReaderNotesImport from "./ReaderNotesImport";
import { MutateButton, MutationCards } from "@/components/chat/Mutations";
import { api, type Message, type Project } from "@/components/studio/types";

interface Work {
  taskId: string;
  title: string;
  agent: string;
  sealedAt: string | null;
  lockedBy: string;
  versions: number;
  model: string | null;
  content: string;
  readerNotes?: { id: string; reader: string | null; excerpt: string; note: string; at: string }[];
}
interface Img {
  id: string;
  prompt: string;
  engine: string;
  model: string;
  createdAt: string;
}
interface Media {
  id: string;
  kind: "voice" | "music" | "video";
  title: string;
  prompt: string;
  engine: string;
  model: string;
  durationSec: number | null;
  subtitles?: string;
  createdAt: string;
}
interface Engine {
  active: string | null;
  summary: string;
}
type MakeKind = "image" | "voice" | "music" | "video";
const MAKE_KINDS: MakeKind[] = ["image", "voice", "music", "video"];
interface ExportRow {
  id: string;
  exportPath: string | null;
  exportedAt: string;
}
interface Data {
  works: Work[];
  images: Img[];
  media: Media[];
  ffmpeg: boolean;
  engine: Engine;
  exports: ExportRow[];
}

const whenIn = (iso: string | null, locale: string) =>
  iso ? new Date(iso).toLocaleString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export default function Eserler({ project, onClose, onOpenSettings }: { project: Project | null; onClose: () => void; onOpenSettings: () => void }) {
  const t = useTranslations("works");
  const locale = useLocale();
  const when = (iso: string | null) => whenIn(iso, locale);
  const engineName = (e: string) => (t.has(`engine.${e}`) ? t(`engine.${e}`) : e);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Eser kartının altında üretilen mutasyon kartları (taskId → mesaj) */
  const [mutations, setMutations] = useState<Record<string, Message | undefined>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<"export" | "make" | "film" | null>(null);
  const [kind, setKind] = useState<MakeKind>("image");
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!project) return;
    api<Data>(`/api/eserler?projectId=${project.id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [project]);

  useEffect(load, [load]);

  useEffect(() => {
    const on = (ev: Event) => {
      const e = (ev as CustomEvent).detail;
      if (["media_changed", "sealed", "journal_changed", "approvals_changed"].includes(e?.type)) load();
    };
    window.addEventListener("studyo:event", on);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("studyo:event", on);
      document.removeEventListener("keydown", esc);
    };
  }, [load, onClose]);

  const exportShowcase = async () => {
    if (!project) return;
    setBusy("export");
    setError(null);
    setNote(null);
    try {
      const r = await api<{ path: string; works: number; images: number; animatic: boolean; logEntries: number }>("/api/vitrin", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id }),
      });
      setNote(
        t(r.animatic ? "exportedAnimatic" : "exported", { works: r.works, images: r.images, log: r.logEntries, path: r.path }),
      );
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const makeFilm = async () => {
    if (!project) return;
    setBusy("film");
    setError(null);
    setNote(null);
    try {
      await api("/api/media/uret", { method: "POST", body: JSON.stringify({ projectId: project.id, kind: "film" }) });
      setNote(t("filmStarted"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const makeImage = async () => {
    if (!project || prompt.trim().length < 4) return;
    setBusy("make");
    setError(null);
    setNote(null);
    try {
      const r = await api<{ queuedForApproval?: boolean; unavailable?: boolean }>("/api/media/uret", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id, prompt: prompt.trim(), kind }),
      });
      setNote(
        r.unavailable
          ? t("unavailable")
          : r.queuedForApproval
            ? t("queuedApproval")
            : t("makeStarted", { kind: t(`make.${kind}.label`) }),
      );
      setPrompt("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-6" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={t("title")}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-4xl flex-col rounded-t-xl border border-line bg-panel shadow-2xl shadow-black/60 sm:rounded-xl"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-xl leading-tight">{t("title")}</h2>
            <p className="truncate text-xs text-ink-muted">{project?.title ?? t("noProject")} · {t("subtitle")}</p>
          </div>
          <button
            onClick={exportShowcase}
            disabled={!!busy || !project}
            className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110 disabled:opacity-40"
          >
            {busy === "export" ? t("packing") : t("export")}
          </button>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
            {t("close")}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
          {error && <p className="rounded-md bg-danger/15 px-3 py-2 text-sm text-danger">{error}</p>}
          {note && <p className="rounded-md bg-sage/15 px-3 py-2 text-sm leading-relaxed break-words">{note}</p>}
          {!data ? (
            <p className="text-sm italic text-ink-muted">{t("loading")}</p>
          ) : (
            <>
              <ProExport project={project} />

              <section className="rounded-lg border border-line bg-panel-raised/40 p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-serif text-lg leading-tight">{t("editDesk")}</h3>
                    <p className="text-xs leading-snug text-ink-muted">
                      {t("editDeskHint")}
                    </p>
                  </div>
                  <button
                    onClick={makeFilm}
                    disabled={!!busy || !data.ffmpeg || (!data.images.length && !data.media.some((m) => m.kind === "video"))}
                    title={!data.ffmpeg ? t("noFfmpegShort") : !data.images.length ? t("needImage") : ""}
                    className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110 disabled:opacity-40"
                  >
                    {busy === "film" ? t("starting") : t("makeFilm")}
                  </button>
                </div>
                {!data.ffmpeg && <p className="mt-2 text-xs text-danger">{t("noFfmpeg")}</p>}
              </section>

              {data.media.some((m) => m.kind === "video") && (
                <section>
                  <h3 className="mb-2 font-serif text-lg">{t("videos")}</h3>
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {data.media
                      .filter((m) => m.kind === "video")
                      .map((v) => (
                        <li key={v.id} className="overflow-hidden rounded-md border border-line bg-bg">
                          <video controls preload="metadata" src={`/api/media/${v.id}`} className="aspect-video w-full bg-black" />
                          <p className="px-2 pt-1.5 text-sm leading-snug">{v.title}</p>
                          <p className="px-2 pb-1.5 text-[11px] text-ink-muted/80">
                            {engineName(v.engine)} · {v.durationSec ? `${Math.round(v.durationSec)} ${t("sec")} · ` : ""}
                            {when(v.createdAt)} ·{" "}
                            <a className="underline" href={`/api/media/${v.id}?indir=1`}>
                              {t("download")}
                            </a>
                          </p>
                        </li>
                      ))}
                  </ul>
                </section>
              )}

              {data.media.some((m) => m.kind !== "video") && (
                <section>
                  <h3 className="mb-2 font-serif text-lg">{t("audio")}</h3>
                  <ul className="space-y-2">
                    {data.media
                      .filter((m) => m.kind !== "video")
                      .map((a) => (
                        <li key={a.id} className="rounded-md border border-line px-3 py-2">
                          <p className="text-sm">
                            <span className="mr-1.5 rounded bg-panel-raised px-1.5 py-0.5 text-[11px] uppercase tracking-wider text-ochre">
                              {a.kind === "voice" ? t("make.voice.label") : t("make.music.label")}
                            </span>
                            {a.title}
                          </p>
                          <audio controls preload="metadata" src={`/api/media/${a.id}`} className="mt-1.5 w-full" />
                          <p className="text-[11px] text-ink-muted/80">
                            {a.model} · {when(a.createdAt)} ·{" "}
                            <a className="underline" href={`/api/media/${a.id}?indir=1`}>
                              {t("download")}
                            </a>
                          </p>
                        </li>
                      ))}
                  </ul>
                </section>
              )}

              <section>
                <div className="mb-2 flex items-baseline justify-between">
                  <h3 className="font-serif text-lg">{t("images")}</h3>
                  <span className="text-xs text-ink-muted">{t("imageCount", { n: data.images.length })}</span>
                </div>
                <div className={`mb-3 rounded-md px-3 py-2 text-sm leading-relaxed ${data.engine.active ? "bg-sage/10" : "bg-ochre/15"}`}>
                  {data.engine.summary}
                  <button onClick={onOpenSettings} className="ml-2 rounded-md border border-line px-2 py-0.5 text-xs hover:bg-panel-raised">
                    {t("engines")}
                  </button>
                </div>
                <div className="mb-3 space-y-2">
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("whatToMake")}>
                    {MAKE_KINDS.map((k) => (
                      <button
                        key={k}
                        role="radio"
                        aria-checked={kind === k}
                        onClick={() => setKind(k)}
                        className={`rounded-full border px-3 py-1 text-xs ${kind === k ? "border-ochre bg-ochre/15 text-ink" : "border-line text-ink-muted hover:text-ink"}`}
                      >
                        {t(`make.${k}.label`)}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <textarea
                      value={prompt}
                      rows={kind === "voice" ? 3 : 1}
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && kind !== "voice" && (e.preventDefault(), makeImage())}
                      placeholder={t(`make.${kind}.placeholder`)}
                      className="min-w-0 flex-1 resize-y rounded-md border border-line bg-bg px-2.5 py-2 text-sm outline-none focus:border-ochre"
                    />
                    <button
                      onClick={makeImage}
                      disabled={!!busy || prompt.trim().length < 4}
                      className="self-start rounded-md border border-line px-3 py-2 text-sm hover:bg-panel-raised disabled:opacity-40"
                    >
                      {busy === "make" ? "…" : t("make.button")}
                    </button>
                  </div>
                </div>
                {data.images.length ? (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {data.images.map((im) => (
                      <li key={im.id} className="overflow-hidden rounded-md border border-line bg-bg">
                        <a href={`/api/media/${im.id}`} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/media/${im.id}`} alt={im.prompt} className="aspect-video w-full object-cover" loading="lazy" />
                        </a>
                        <p className="line-clamp-2 px-2 pt-1.5 text-xs leading-snug text-ink-muted">{im.prompt}</p>
                        <p className="px-2 pb-1.5 text-[11px] text-ink-muted/70">
                          {engineName(im.engine)} · {when(im.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm italic text-ink-muted">
                    {t.rich("noImages", { b: (c) => <strong>{c}</strong> })}
                  </p>
                )}
              </section>

              <section>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-serif text-lg">{t("sealed")}</h3>
                  <span className="text-xs text-ink-muted">{t("workCount", { n: data.works.length })}</span>
                </div>
                {project && data.works.length > 0 && (
                  <div className="mb-2">
                    <ReaderNotesImport projectId={project.id} onDone={load} />
                  </div>
                )}
                {data.works.length ? (
                  <ul className="space-y-2">
                    {data.works.map((w) => (
                      <li key={w.taskId} className="rounded-lg border border-line">
                        <button
                          onClick={() => setOpen((o) => (o === w.taskId ? null : w.taskId))}
                          className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
                          aria-expanded={open === w.taskId}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block font-serif text-base leading-tight">{w.title}</span>
                            <span className="block text-xs text-ink-muted">
                              {w.agent} · {when(w.sealedAt)} · {t("versions", { n: w.versions })}
                              {w.lockedBy === "gatekeeper" ? ` · ${t("byProducer")}` : ""}
                            </span>
                          </span>
                          <span className="text-ink-muted" aria-hidden>
                            {open === w.taskId ? "▴" : "▾"}
                          </span>
                        </button>
                        {open === w.taskId && (
                          <div className="border-t border-line px-3.5 py-3 text-[15px] leading-relaxed">
                            <Markdown text={w.content} />
                            {!!w.readerNotes?.length && (
                              <div className="mt-3 space-y-2 border-t border-dashed border-line pt-2.5">
                                <p className="text-[11px] uppercase tracking-wider text-ochre">{t("readerNotes", { n: w.readerNotes.length })}</p>
                                {w.readerNotes.map((n) => (
                                  <div key={n.id} className="rotate-[-0.3deg] rounded-sm border border-[#e3cf95] bg-[#fff6d9] px-3 py-2 text-[#3b2c12] shadow-sm">
                                    {n.excerpt && <p className="line-clamp-2 border-l-2 border-[#c08a2e] pl-2 text-xs italic opacity-75">{n.excerpt}</p>}
                                    <p className="mt-1 font-hand text-[19px] leading-snug">{n.note}</p>
                                    <p className="mt-0.5 text-[10.5px] opacity-60">
                                      {n.reader ?? t("reader")} · {new Date(n.at).toLocaleDateString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short" })}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="mt-3 border-t border-dashed border-line pt-2.5">
                              {mutations[w.taskId]?.attachmentsJson?.options?.length ? (
                                <MutationCards
                                  wide
                                  messageId={mutations[w.taskId]!.id}
                                  title={w.title}
                                  options={mutations[w.taskId]!.attachmentsJson!.options!}
                                  chosen={mutations[w.taskId]!.attachmentsJson!.chosen ?? null}
                                  onChosen={() => load()}
                                />
                              ) : (
                                <MutateButton taskId={w.taskId} onDone={(m) => setMutations((x) => ({ ...x, [w.taskId]: m }))} />
                              )}
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm italic text-ink-muted">
                    {t.rich("noWorks", { b: (c) => <strong>{c}</strong> })}
                  </p>
                )}
              </section>

              {data.exports.length > 0 && (
                <section>
                  <h3 className="mb-2 font-serif text-lg">{t("exports")}</h3>
                  <ul className="space-y-1 text-sm">
                    {data.exports.map((x) => (
                      <li key={x.id} className="flex justify-between gap-3 rounded-md bg-panel-raised/50 px-3 py-1.5">
                        <code className="truncate text-xs">{x.exportPath}</code>
                        <span className="shrink-0 text-xs text-ink-muted">{when(x.exportedAt)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    {t("exportsHint")}
                  </p>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
