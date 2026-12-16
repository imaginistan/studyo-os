"use client";

/**
 * Ortak Yazı Odası: iki senaristin ve ajanların aynı dizi üzerinde birbirini ezmeden çalıştığı oda.
 * Sekmeler: Beat Panosu · Sahneler (yazım, cila, süreklilik) · Dizi İncili · Katkı Defteri.
 * Canlılık: aynı sunucudaki değişiklikler SSE ile anında; eşitlenen klasörden gelenler 20 sn'lik yoklamayla.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { api, type Project } from "@/components/studio/types";
import BeatBoard from "./BeatBoard";
import SceneEditor from "./SceneEditor";
import SceneList from "./SceneList";
import Ledger from "./Ledger";
import BiblePanel from "./BiblePanel";
import type { Overview } from "./types";

type Tab = "pano" | "sahneler" | "incil" | "defter";
const LS_WRITER = "studyo.yazar";

export function useRoomEvents(projectId: string | undefined, on: (e: { what: string; key?: string; by?: string }) => void) {
  useEffect(() => {
    if (!projectId) return;
    const h = (ev: Event) => {
      const e = (ev as CustomEvent).detail;
      if (e?.type === "writers_room" && e.projectId === projectId) on(e);
    };
    window.addEventListener("studyo:event", h);
    return () => window.removeEventListener("studyo:event", h);
  }, [projectId, on]);
}

export default function WritersRoom({
  project,
  onClose,
  variant = "modal",
}: {
  project: Project | null;
  onClose?: () => void;
  /** "page": telefonda alt gezinmedeki "Yazı" sekmesi olarak tam sayfa */
  variant?: "modal" | "page";
}) {
  const page = variant === "page";
  const t = useTranslations("writersRoom");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pano");
  const [me, setMe] = useState<string>("");
  const [open, setOpen] = useState<{ episode: number; scene: number; conflictFile?: string } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => setMe(localStorage.getItem(LS_WRITER) ?? ""), []);
  const chooseMe = (name: string) => {
    setMe(name);
    localStorage.setItem(LS_WRITER, name);
  };

  const load = useCallback(() => {
    if (!project) return;
    api<Overview>(`/api/yazi-odasi/${project.id}`)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [project]);

  useEffect(load, [load]);
  // Eşitlenen klasör (Syncthing vb.) için hafif yoklama
  useEffect(() => {
    const id = setInterval(load, 20_000);
    return () => clearInterval(id);
  }, [load]);
  useRoomEvents(
    project?.id,
    useCallback(
      (e: { what: string }) => {
        if (e.what !== "contrib") load();
      },
      [load],
    ),
  );

  const close = useCallback(() => {
    if (dirty && !window.confirm(t("leaveUnsaved"))) return;
    onClose?.();
  }, [dirty, onClose, t]);

  useEffect(() => {
    if (page) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !open && close();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [close, open, page]);

  const post = useCallback(
    async <T,>(payload: Record<string, unknown>): Promise<T> => {
      if (!project) throw new Error(t("noProject"));
      return api<T>(`/api/yazi-odasi/${project.id}`, { method: "POST", body: JSON.stringify({ author: me, ...payload }) });
    },
    [project, me, t],
  );

  const openScene = (episode: number, scene: number, conflictFile?: string) => {
    setOpen({ episode, scene, conflictFile });
    setTab("sahneler");
  };

  const writers = data?.config.writers ?? [];
  const TABS: Tab[] = ["pano", "sahneler", "incil", "defter"];

  const header = page ? (
    <header className="texture-wood shrink-0 border-b border-line bg-panel">
      <div className="flex items-center gap-2 px-3 pt-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-lg leading-tight">{t("title")}</h2>
          <p className="truncate text-[11px] text-ink-muted">{project ? project.title : t("noProject")}</p>
        </div>
        {data && (
          <div className="relative">
            <button onClick={() => setShareOpen((o) => !o)} aria-expanded={shareOpen} className="rounded-md border border-line px-2 py-1 text-xs text-ink-muted">
              {t("share.button")}
            </button>
            {shareOpen && project && <SharePanel lanUrls={data.lanUrls} folder={`data/yazi-odasi/${project.id}/`} onClose={() => setShareOpen(false)} />}
          </div>
        )}
        <div className="flex rounded-md border border-line p-0.5">
          {writers.map((w) => (
            <button
              key={w.id}
              onClick={() => chooseMe(w.name)}
              className={`rounded px-2 py-1 text-xs ${me === w.name ? "bg-accent text-accent-ink" : "text-ink-muted"}`}
            >
              {w.name}
            </button>
          ))}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-2 py-1.5" aria-label={t("tabsAria")}>
        {TABS.map((x) => (
          <button
            key={x}
            onClick={() => setTab(x)}
            aria-current={tab === x ? "page" : undefined}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm ${tab === x ? "bg-panel-raised text-ink" : "text-ink-muted"}`}
          >
            {t(`tab.${x}`)}
          </button>
        ))}
      </nav>
    </header>
  ) : null;

  const body = (
    <>
        {header ?? <header className="texture-wood flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-serif text-xl leading-tight">{t("title")}</h2>
            <p className="truncate text-xs text-ink-muted">{project ? project.title : t("noProject")}</p>
          </div>
          <nav className="flex gap-1" aria-label={t("tabsAria")}>
            {TABS.map((x) => (
              <button
                key={x}
                onClick={() => setTab(x)}
                aria-current={tab === x ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-sm ${tab === x ? "bg-panel-raised text-ink" : "text-ink-muted hover:text-ink"}`}
              >
                {t(`tab.${x}`)}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {data && (
              <div className="relative">
                <button onClick={() => setShareOpen((o) => !o)} aria-expanded={shareOpen} className="rounded-md border border-line px-2.5 py-1 text-sm text-ink-muted hover:text-ink">
                  {t("share.button")}
                </button>
                {shareOpen && project && <SharePanel lanUrls={data.lanUrls} folder={`data/yazi-odasi/${project.id}/`} onClose={() => setShareOpen(false)} />}
              </div>
            )}
            <span className="text-xs text-ink-muted">{t("iAm")}</span>
            <div className="flex rounded-md border border-line p-0.5">
              {writers.map((w) => (
                <button
                  key={w.id}
                  onClick={() => chooseMe(w.name)}
                  className={`rounded px-2.5 py-1 text-sm ${me === w.name ? "bg-accent text-accent-ink" : "text-ink-muted hover:text-ink"}`}
                >
                  {w.name}
                </button>
              ))}
            </div>
            <button onClick={close} className="rounded-md px-2.5 py-1.5 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
              {t("close")}
            </button>
          </div>
        </header>}

        {error && <p className="border-b border-danger/40 bg-danger/10 px-4 py-2 text-sm text-danger">{error}</p>}
        {!project && <p className="p-8 font-serif text-lg italic text-ink-muted">{t("noProject")}</p>}
        {project && data && data.conflicts.length > 0 && (
          <ConflictBanner
            conflicts={data.conflicts}
            onOpenScene={(c) => openScene(c.episode!, c.scene!, c.file)}
            onDrop={async (file) => {
              if (!window.confirm(t("sync.confirmDrop"))) return;
              await post({ action: "drop_conflict", file }).catch((e) => setError(e.message));
              load();
            }}
          />
        )}
        {project && data && data.otherRooms.length > 0 && (
          <div className="space-y-1.5 border-b border-sage/40 bg-sage/10 px-4 py-2 text-sm">
            <p>{t("link.banner")}</p>
            <ul className="flex flex-wrap gap-2">
              {data.otherRooms.map((r) => (
                <li key={r.roomId}>
                  <button
                    onClick={async () => {
                      if (!window.confirm(t("link.confirm", { room: r.title, project: project.title }))) return;
                      await post({ action: "link_room", roomId: r.roomId }).catch((e) => setError(e.message));
                      load();
                    }}
                    className="rounded border border-sage/60 px-2.5 py-1 text-xs"
                  >
                    {t("link.button", { room: r.title, n: r.scenes })}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {project && data && !me && (
          <div className="border-b border-ochre/40 bg-ochre/10 px-4 py-2 text-sm text-ink">{t("pickWriter")}</div>
        )}

        {project && data && (
          <div className="min-h-0 flex-1 overflow-hidden">
            {tab === "pano" && <BeatBoard data={data} me={me} post={post} onChanged={load} onOpenScene={openScene} />}
            {tab === "sahneler" &&
              (open ? (
                <SceneEditor
                  key={`${open.episode}_${open.scene}_${open.conflictFile ?? ""}`}
                  conflictFile={open.conflictFile}
                  projectId={project.id}
                  episode={open.episode}
                  scene={open.scene}
                  writers={writers}
                  me={me}
                  leaseMs={data.leaseMs}
                  post={post}
                  onBack={() => {
                    setOpen(null);
                    setDirty(false);
                    load();
                  }}
                  onDirty={setDirty}
                />
              ) : (
                <SceneList data={data} me={me} post={post} onOpen={openScene} onChanged={load} />
              ))}
            {tab === "incil" && <BiblePanel data={data} me={me} post={post} onSaved={load} />}
            {tab === "defter" && <Ledger projectId={project.id} writers={writers} />}
          </div>
        )}
        {project && !data && !error && <p className="p-8 font-serif italic text-ink-muted">{t("loading")}</p>}
    </>
  );

  if (page) return <div className="texture-linen relative flex min-h-0 flex-1 flex-col bg-bg">{body}</div>;
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/60 sm:p-4">
      <div role="dialog" aria-label={t("title")} className="texture-linen flex min-h-0 w-full max-w-[1500px] flex-col overflow-hidden border border-line bg-bg shadow-2xl shadow-black/70 sm:rounded-xl">
        {body}
      </div>
    </div>
  );
}

export type Post = <T>(payload: Record<string, unknown>) => Promise<T>;

function SharePanel({ lanUrls, folder, onClose }: { lanUrls: string[]; folder: string; onClose: () => void }) {
  const t = useTranslations("writersRoom");
  return (
    <div className="absolute right-0 top-full z-30 mt-2 w-[min(380px,calc(100vw-1.5rem))] space-y-3 rounded-lg border border-line bg-panel p-4 text-sm shadow-2xl shadow-black/60">
      <div className="flex items-baseline justify-between">
        <h3 className="font-serif text-lg">{t("share.title")}</h3>
        <button onClick={onClose} className="text-xs text-ink-muted hover:text-ink">{t("close")}</button>
      </div>
      <section>
        <p className="font-medium">{t("share.syncTitle")}</p>
        <p className="mt-1 text-xs text-ink-muted">{t("share.syncBody")}</p>
        <code className="mt-1.5 block break-all rounded bg-bg px-2 py-1 text-xs">{folder}</code>
        <p className="mt-1 text-xs text-ink-muted">{t("share.syncNote")}</p>
      </section>
      <section className="border-t border-line pt-3">
        <p className="font-medium">{t("share.lanTitle")}</p>
        <p className="mt-1 text-xs text-ink-muted">{t("share.lanBody")}</p>
        {lanUrls.length ? (
          lanUrls.map((u) => (
            <code key={u} className="mt-1.5 block select-all rounded bg-bg px-2 py-1 text-xs">{u}</code>
          ))
        ) : (
          <p className="mt-1 text-xs italic text-ink-muted">{t("share.noLan")}</p>
        )}
      </section>
    </div>
  );
}

function ConflictBanner({
  conflicts,
  onOpenScene,
  onDrop,
}: {
  conflicts: Overview["conflicts"];
  onOpenScene: (c: Overview["conflicts"][number]) => void;
  onDrop: (file: string) => void;
}) {
  const t = useTranslations("writersRoom");
  return (
    <div className="space-y-1.5 border-b border-ochre/40 bg-ochre/10 px-4 py-2 text-sm">
      <p>{t("sync.banner", { n: conflicts.length })}</p>
      <ul className="space-y-1">
        {conflicts.map((c) => (
          <li key={c.file} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-ink">
              {c.kind === "scene" ? t("episodeSceneN", { e: c.episode!, s: c.scene! }) : t(`sync.kind.${c.kind}`)}
            </span>
            <code className="truncate text-ink-muted">{c.file}</code>
            {c.kind === "scene" ? (
              <button onClick={() => onOpenScene(c)} className="rounded border border-ochre/60 px-2 py-0.5">{t("sync.merge")}</button>
            ) : null}
            <button onClick={() => onDrop(c.file)} className="rounded border border-line px-2 py-0.5 text-ink-muted">{t("sync.drop")}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
