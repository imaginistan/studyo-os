"use client";

/**
 * Ortak Beat Sheet panosu: her bölüm bir sütun, her kart bir sahne akışı adımı.
 * Kartlar sürükle-bırakla bölümler arasında ve bölüm içinde taşınır; her kart bir yazara ya da ORTAK'a atanır.
 */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { BeatCard, Overview } from "./types";
import { ownerTone } from "./types";
import type { Post } from "./WritersRoom";
import { useNarrow } from "./useNarrow";

export default function BeatBoard({
  data,
  me,
  post,
  onChanged,
  onOpenScene,
}: {
  data: Overview;
  me: string;
  post: Post;
  onChanged: () => void;
  onOpenScene: (ep: number, sc: number) => void;
}) {
  const t = useTranslations("writersRoom");
  const [cards, setCards] = useState<BeatCard[] | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ ep: number; index: number } | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  const [draft, setDraft] = useState({ title: "", note: "", owner: "ortak" });
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState({ title: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const { writers, episodes } = data.config;
  const narrow = useNarrow();
  const [epSel, setEpSel] = useState<number>(episodes[0]?.n ?? 1);
  const list = cards ?? data.beats;
  // Sunucudan taze pano gelince iyimser kopyayı bırak
  useEffect(() => setCards(null), [data.beats]);
  const owners = [...writers.map((w) => w.id), "ortak"];
  const ownerLabel = (o: string) => (o === "ortak" ? t("shared") : (writers.find((w) => w.id === o)?.name ?? o)).toLocaleUpperCase("tr");

  const run = async (op: Record<string, unknown>) => {
    if (!me) return setError(t("pickWriter"));
    setError(null);
    try {
      const r = await post<{ beats: BeatCard[] }>({ action: "beat", op });
      setCards(r.beats);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      setCards(null);
      onChanged();
    }
  };

  const drop = (ep: number, index: number) => {
    if (!drag) return;
    const c = list.find((x) => x.id === drag);
    setDrag(null);
    setOver(null);
    if (!c) return;
    // İyimser görünüm: kart hemen yeni yerinde
    const rest = list.filter((x) => x.id !== c.id);
    const col = rest.filter((x) => x.episode === ep).sort((a, b) => a.order - b.order);
    col.splice(Math.min(index, col.length), 0, { ...c, episode: ep });
    col.forEach((x, i) => (x.order = i));
    setCards([...rest.filter((x) => x.episode !== ep), ...col]);
    run({ op: "move", id: c.id, episode: ep, index });
  };

  /** Dokunmatik taşıma: sürüklemek yerine ↑ ↓ ve "bölüme taşı" */
  const moveTo = (c: BeatCard, ep: number, index: number) => {
    const rest = list.filter((x) => x.id !== c.id);
    const col = rest.filter((x) => x.episode === ep).sort((a, b) => a.order - b.order);
    const at = Math.max(0, Math.min(index, col.length));
    col.splice(at, 0, { ...c, episode: ep });
    col.forEach((x, i) => (x.order = i));
    setCards([...rest.filter((x) => x.episode !== ep), ...col]);
    run({ op: "move", id: c.id, episode: ep, index: at });
  };

  const makeScene = async (c: BeatCard) => {
    if (!me) return setError(t("pickWriter"));
    try {
      const r = await post<{ scene: { episode: number; scene: number } }>({
        action: "create",
        episode: c.episode,
        title: c.title,
        owner: c.owner,
        beatId: c.id,
        content: c.note ? `[[${c.note}]]\n\n` : "",
      });
      onChanged();
      onOpenScene(r.scene.episode, r.scene.scene);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-xs text-ink-muted">
        <span>{narrow ? t("boardHintTouch") : t("boardHint")}</span>
        <span className="ml-auto flex items-center gap-2">
          {owners.map((o) => (
            <span key={o} className={`rounded border px-1.5 py-0.5 text-[10px] tracking-wider ${ownerTone(o, writers).chip}`}>
              [{ownerLabel(o)}]
            </span>
          ))}
        </span>
      </div>
      {error && <p className="px-4 py-2 text-sm text-danger">{error}</p>}
      {narrow && (
        <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-line px-3 py-2" role="tablist" aria-label={t("episodesAria")}>
          {episodes.map(({ n }) => {
            const k = list.filter((c) => c.episode === n).length;
            return (
              <button
                key={n}
                role="tab"
                aria-selected={epSel === n}
                onClick={() => setEpSel(n)}
                className={`shrink-0 rounded-full border px-3 py-1 text-sm tabular-nums ${epSel === n ? "border-accent bg-accent text-accent-ink" : "border-line text-ink-muted"}`}
              >
                {n}
                {k > 0 && <span className="ml-1 text-[10px] opacity-70">·{k}</span>}
              </button>
            );
          })}
        </div>
      )}
      <div className={`flex min-h-0 flex-1 gap-3 overflow-x-auto ${narrow ? "p-3" : "p-4"}`}>
        {episodes.filter(({ n }) => !narrow || n === epSel).map(({ n, title }) => {
          const col = list.filter((c) => c.episode === n).sort((a, b) => a.order - b.order);
          return (
            <section
              key={n}
              className={`flex shrink-0 flex-col rounded-lg border bg-panel/80 ${narrow ? "w-full" : "w-64"} ${over?.ep === n ? "border-ochre/70" : "border-line"}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (over?.ep !== n || over.index !== col.length) setOver({ ep: n, index: col.length });
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(n, over?.ep === n ? over.index : col.length);
              }}
            >
              <header className="border-b border-line px-3 py-2">
                <p className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("episodeN", { n })}</p>
                {title && <p className="truncate font-serif text-sm">{title}</p>}
              </header>
              <ol className="min-h-16 flex-1 space-y-2 overflow-y-auto p-2">
                {col.map((c, i) => {
                  const tone = ownerTone(c.owner, writers);
                  return (
                    <li
                      key={c.id}
                      draggable={!narrow && editing !== c.id}
                      onDragStart={(e) => {
                        setDrag(c.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setOver(null);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const r = e.currentTarget.getBoundingClientRect();
                        const idx = e.clientY < r.top + r.height / 2 ? i : i + 1;
                        if (over?.ep !== n || over.index !== idx) setOver({ ep: n, index: idx });
                      }}
                      className={`group relative rounded-md bg-paper p-2.5 text-paper-ink shadow-sm ${drag === c.id ? "opacity-40" : ""} ${
                        over?.ep === n && over.index === i && drag ? "mt-4" : ""
                      } ${narrow ? "" : "cursor-grab active:cursor-grabbing"}`}
                    >
                      <span className={`absolute inset-y-2 left-0 w-1 rounded-r ${tone.bar}`} />
                      {editing === c.id ? (
                        <div className="space-y-1.5">
                          <input
                            value={edit.title}
                            onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                            className="w-full rounded border border-black/15 bg-white/60 px-1.5 py-1 text-sm"
                            autoFocus
                          />
                          <textarea
                            value={edit.note}
                            onChange={(e) => setEdit({ ...edit, note: e.target.value })}
                            rows={3}
                            className="w-full rounded border border-black/15 bg-white/60 px-1.5 py-1 text-xs"
                          />
                          <div className="flex gap-1.5 text-xs">
                            <button
                              onClick={() => {
                                setEditing(null);
                                run({ op: "update", id: c.id, title: edit.title, note: edit.note });
                              }}
                              className="rounded bg-accent px-2 py-0.5 text-accent-ink"
                            >
                              {t("save")}
                            </button>
                            <button onClick={() => setEditing(null)} className="px-2 py-0.5 opacity-70">
                              {t("cancel")}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2 pl-1.5">
                            <p className="text-sm font-medium leading-snug">{c.title}</p>
                            <button
                              onClick={() => run({ op: "update", id: c.id, owner: owners[(owners.indexOf(c.owner) + 1) % owners.length] })}
                              title={t("cycleOwner")}
                              className={`shrink-0 rounded border px-1 text-[9px] tracking-wider ${tone.chip.replace("text-", "text-")}`}
                            >
                              [{ownerLabel(c.owner)}]
                            </button>
                          </div>
                          {c.note && <p className="mt-1 whitespace-pre-wrap pl-1.5 text-xs opacity-75">{c.note}</p>}
                          <div
                            className={`mt-2 flex flex-wrap gap-x-2 pl-1.5 ${
                              narrow ? "gap-y-1 text-xs" : "text-[11px] opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
                            }`}
                          >
                            {c.scene ? (
                              <button onClick={() => onOpenScene(c.episode, c.scene!)} className="underline">
                                {t("openSceneN", { n: c.scene })}
                              </button>
                            ) : (
                              <button onClick={() => makeScene(c)} className="underline">
                                {t("toScene")}
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setEditing(c.id);
                                setEdit({ title: c.title, note: c.note });
                              }}
                            >
                              {t("edit")}
                            </button>
                            <button onClick={() => window.confirm(t("confirmDeleteBeat")) && run({ op: "delete", id: c.id })} className="text-danger">
                              {t("delete")}
                            </button>
                          </div>
                          {narrow && (
                            <div className="mt-2 flex items-center gap-1.5 pl-1.5 text-xs">
                              <button
                                disabled={i === 0}
                                onClick={() => moveTo(c, n, i - 1)}
                                aria-label={t("moveUp")}
                                className="size-8 rounded border border-black/15 disabled:opacity-30"
                              >
                                ↑
                              </button>
                              <button
                                disabled={i === col.length - 1}
                                onClick={() => moveTo(c, n, i + 1)}
                                aria-label={t("moveDown")}
                                className="size-8 rounded border border-black/15 disabled:opacity-30"
                              >
                                ↓
                              </button>
                              <select
                                value=""
                                onChange={(e) => {
                                  const to = Number(e.target.value);
                                  if (to) moveTo(c, to, list.filter((x) => x.episode === to).length);
                                }}
                                aria-label={t("moveToEpisode")}
                                className="h-8 min-w-0 flex-1 rounded border border-black/15 bg-white/50 px-1.5"
                              >
                                <option value="">{t("moveToEpisode")}</option>
                                {episodes
                                  .filter((x) => x.n !== n)
                                  .map((x) => (
                                    <option key={x.n} value={x.n}>
                                      {t("episodeN", { n: x.n })}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}
                          {c.scene && <span className="absolute bottom-1.5 right-2 text-[10px] opacity-60">{t("sceneShort", { n: c.scene })}</span>}
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
              {adding === n ? (
                <div className="space-y-1.5 border-t border-line p-2">
                  <input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && draft.title.trim()) {
                        run({ op: "add", episode: n, ...draft });
                        setDraft({ ...draft, title: "", note: "" });
                      }
                    }}
                    placeholder={t("beatTitle")}
                    className="w-full rounded border border-line bg-bg px-2 py-1 text-sm"
                    autoFocus
                  />
                  <textarea
                    value={draft.note}
                    onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                    placeholder={t("beatNote")}
                    rows={2}
                    className="w-full rounded border border-line bg-bg px-2 py-1 text-xs"
                  />
                  <div className="flex flex-wrap gap-1">
                    {owners.map((o) => (
                      <button
                        key={o}
                        onClick={() => setDraft({ ...draft, owner: o })}
                        className={`rounded border px-1.5 py-0.5 text-[10px] ${draft.owner === o ? ownerTone(o, writers).chip + " bg-panel-raised" : "border-line text-ink-muted"}`}
                      >
                        [{ownerLabel(o)}]
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5 text-xs">
                    <button
                      disabled={!draft.title.trim()}
                      onClick={() => {
                        run({ op: "add", episode: n, ...draft });
                        setDraft({ ...draft, title: "", note: "" });
                      }}
                      className="rounded bg-accent px-2 py-1 text-accent-ink disabled:opacity-40"
                    >
                      {t("addBeat")}
                    </button>
                    <button onClick={() => setAdding(null)} className="px-2 py-1 text-ink-muted">
                      {t("cancel")}
                    </button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setAdding(n)} className="border-t border-line px-3 py-2 text-left text-xs text-ink-muted hover:text-ink">
                  + {t("addBeat")}
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
