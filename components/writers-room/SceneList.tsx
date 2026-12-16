"use client";

/** Sahneler: bölüm bölüm sahne dosyaları; kim düzenliyor, durum, açık cila notu ve süreklilik uyarısı bir bakışta. */
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Overview } from "./types";
import { ownerTone } from "./types";
import type { Post } from "./WritersRoom";

export const when = (iso: string | undefined | null, locale: string) =>
  iso ? new Date(iso).toLocaleString(locale === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export const STATUS_TONE: Record<string, string> = {
  taslak: "border-line text-ink-muted",
  cila: "border-ochre/60 text-ochre",
  onayli: "border-sage/60 text-sage",
};

export default function SceneList({
  data,
  me,
  post,
  onOpen,
  onChanged,
}: {
  data: Overview;
  me: string;
  post: Post;
  onOpen: (ep: number, sc: number) => void;
  onChanged: () => void;
}) {
  const t = useTranslations("writersRoom");
  const locale = useLocale();
  const [error, setError] = useState<string | null>(null);
  const { writers, episodes } = data.config;

  const create = async (episode: number) => {
    if (!me) return setError(t("pickWriter"));
    const title = window.prompt(t("newSceneTitle"));
    if (title == null) return;
    try {
      const r = await post<{ scene: { episode: number; scene: number } }>({ action: "create", episode, title, owner: writers.find((w) => w.name === me)?.id });
      onChanged();
      onOpen(r.scene.episode, r.scene.scene);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4">
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {episodes.map(({ n, title }) => {
          const scenes = data.scenes.filter((s) => s.episode === n);
          return (
            <section key={n} className="rounded-lg border border-line bg-panel/85 p-3">
              <header className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="font-serif text-lg">
                  {t("episodeN", { n })}
                  {title && <span className="ml-2 text-sm text-ink-muted">{title}</span>}
                </h3>
                <button onClick={() => create(n)} className="text-xs text-ink-muted hover:text-ink">
                  + {t("newScene")}
                </button>
              </header>
              {scenes.length === 0 && <p className="text-xs italic text-ink-muted">{t("noScenes")}</p>}
              <ul className="space-y-1.5">
                {scenes.map((s) => {
                  const tone = ownerTone(s.owner, writers);
                  const lockedByOther = s.active_editor && s.active_editor.name !== me;
                  const warn = s.continuity.warnings.length;
                  return (
                    <li key={s.scene}>
                      <button onClick={() => onOpen(s.episode, s.scene)} className="relative w-full rounded-md bg-paper px-3 py-2 text-left text-paper-ink hover:brightness-105">
                        <span className={`absolute inset-y-2 left-0 w-1 rounded-r ${tone.bar}`} />
                        <span className="flex items-center gap-2">
                          <span className="text-xs tabular-nums opacity-60">{s.scene}.</span>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.title}</span>
                          <span className={`rounded border px-1.5 text-[10px] ${STATUS_TONE[s.status]}`}>{t(`status.${s.status}`)}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] opacity-70">
                          {s.active_editor && (
                            <span className={lockedByOther ? "font-medium text-accent" : ""}>
                              ✎ {s.active_editor.name === me ? t("youEditing") : t("editingNow", { name: s.active_editor.name })}
                            </span>
                          )}
                          <span>{t("linesN", { n: s.lines })}</span>
                          {s.openNotes > 0 && <span>✦ {t("notesN", { n: s.openNotes })}</span>}
                          {warn > 0 && <span className="text-accent">⚠ {t("warningsN", { n: warn })}</span>}
                          {s.continuity.state === "denetleniyor" && <span className="animate-nefes">{t("checking")}</span>}
                          <span className="ml-auto">{s.updated_by} · {when(s.updated_at, locale)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
