"use client";

/**
 * Sahne masası: Yaz modu (iyimser kilit + nabız), Cila modu (satır içi yorum, alternatif diyalog, tempo notu)
 * ve sağda canlı süreklilik paneli. Kayıt çakışırsa üç yollu birleştirme ekranı açılır.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/components/studio/types";
import MergeView from "./MergeView";
import { STATUS_TONE, when } from "./SceneList";
import { useRoomEvents, type Post } from "./WritersRoom";
import { useNarrow } from "./useNarrow";
import { ownerTone, type Editor, type NoteKind, type Scene, type SceneStatus, type Writer } from "./types";

const WRITE_ACTIONS = ["draft", "dialogue_polish", "structural_edit", "continuity_fix"] as const;
type Mode = "yaz" | "cila";

export default function SceneEditor({
  projectId,
  episode,
  scene: sceneNo,
  writers,
  me,
  leaseMs,
  post,
  onBack,
  onDirty,
  conflictFile,
}: {
  projectId: string;
  episode: number;
  scene: number;
  writers: Writer[];
  me: string;
  leaseMs: number;
  post: Post;
  onBack: () => void;
  onDirty: (d: boolean) => void;
  /** Eşitleme aracının bıraktığı çakışma kopyası: açılınca birleştirme ekranı gelir */
  conflictFile?: string;
}) {
  const t = useTranslations("writersRoom");
  const locale = useLocale();
  const [scene, setScene] = useState<Scene | null>(null);
  const [base, setBase] = useState<{ title: string; content: string; hash: string } | null>(null);
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<Mode>("yaz");
  const [holder, setHolder] = useState<Editor | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [override, setOverride] = useState(false);
  const [remoteChanged, setRemoteChanged] = useState<string | null>(null);
  const [actionType, setActionType] = useState<(typeof WRITE_ACTIONS)[number] | "">("");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [conflict, setConflict] = useState<Scene | null>(null);
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [note, setNote] = useState<{ kind: NoteKind; text: string; suggestion: string }>({ kind: "yorum", text: "", suggestion: "" });
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [syncCopy, setSyncCopy] = useState<{ file: string; scene: Scene } | null>(null);
  const blockedRef = useRef(false);
  const narrow = useNarrow();
  // Telefonda metin ve kenar paneli aynı anda sığmaz: sekmeyle geçilir
  const [pane, setPane] = useState<"metin" | "notlar">("metin");
  const dirty = !!base && (text !== base.content || title !== base.title);
  const key = `${episode}_${sceneNo}`;

  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const adopt = useCallback((s: Scene) => {
    setScene(s);
    setBase({ title: s.title, content: s.content, hash: s.version_hash });
    setText(s.content);
    setTitle(s.title);
    setRemoteChanged(null);
  }, []);

  const fetchScene = useCallback(() => api<{ scene: Scene }>(`/api/yazi-odasi/${projectId}/sahne/${key}`).then((d) => d.scene), [projectId, key]);

  useEffect(() => {
    fetchScene()
      .then((s) => {
        adopt(s);
        // Öbür yazar düzenliyorsa ya da sahne onaylıysa cila modunda aç
        if (s.active_editor && s.active_editor.name !== me) setMode("cila");
      })
      .catch((e) => setMsg({ ok: false, text: e.message }));
  }, [fetchScene, adopt, me]);

  // Eşitleme çakışma kopyası: sahne yüklenince kopyayı getir ve birleştirmeyi aç
  useEffect(() => {
    if (!conflictFile || !base) return;
    api<{ json?: Scene }>(`/api/yazi-odasi/${projectId}/catisma?file=${encodeURIComponent(conflictFile)}`)
      .then((d) => d.json?.content != null && setSyncCopy({ file: conflictFile, scene: d.json }))
      .catch((e) => setMsg({ ok: false, text: e.message }));
    // yalnızca ilk yüklemede
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conflictFile, !!base, projectId]);

  /* ---------- Yumuşak kilit: Yaz modundayken nabız ---------- */
  const leaseOp = useCallback(
    (op: "acquire" | "beat" | "release") =>
      me ? post<{ holder: Editor | null; blocked?: boolean }>({ action: "lease", episode, scene: sceneNo, op }) : Promise.resolve(null),
    [post, episode, sceneNo, me],
  );
  useEffect(() => {
    if (mode !== "yaz" || !me) return;
    let alive = true;
    const tick = (op: "acquire" | "beat") =>
      leaseOp(op)
        .then((r) => {
          if (!alive || !r) return;
          setHolder(r.holder);
          setBlocked(!!r.blocked);
          blockedRef.current = !!r.blocked;
        })
        .catch(() => {});
    tick("acquire");
    const id = setInterval(() => tick(blockedRef.current ? "acquire" : "beat"), Math.min(30_000, leaseMs / 3));
    const bye = () => navigator.sendBeacon?.(`/api/yazi-odasi/${projectId}`, new Blob([JSON.stringify({ action: "lease", author: me, episode, scene: sceneNo, op: "release" })], { type: "application/json" }));
    window.addEventListener("pagehide", bye);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("pagehide", bye);
      leaseOp("release").catch(() => {});
    };
  }, [mode, me, leaseOp, leaseMs, projectId, episode, sceneNo]);

  /* ---------- Canlı değişiklikler ---------- */
  // Olay işleyicisi en güncel tabanı görsün (kendi kaydımızın yankısını "öbür yazar kaydetti" sanmasın)
  const baseRef = useRef(base);
  const dirtyRef = useRef(dirty);
  baseRef.current = base;
  dirtyRef.current = dirty;
  useRoomEvents(
    projectId,
    useCallback(
      (e: { what: string; key?: string; by?: string }) => {
        if (e.key !== key) return;
        fetchScene()
          .then((s) => {
            if (e.what === "lock") {
              setScene((cur) => (cur ? { ...cur, active_editor: s.active_editor } : s));
              setHolder(s.active_editor);
              return;
            }
            const b = baseRef.current;
            const own = e.by === me;
            if (!b || s.version_hash === b.hash || own) {
              // Aynı metin (ya da kendi kaydımız): yalnızca notlar, durum, süreklilik tazelenir
              setScene((cur) => (cur ? { ...s, content: cur.content, title: cur.title, version_hash: cur.version_hash, version: cur.version } : s));
              return;
            }
            if (!dirtyRef.current) adopt(s);
            else {
              setRemoteChanged(s.updated_by ?? "?");
              setScene((cur) => (cur ? { ...cur, notes: s.notes, continuity: s.continuity, active_editor: s.active_editor } : s));
            }
          })
          .catch(() => {});
      },
      [key, fetchScene, adopt, me],
    ),
  );

  /* ---------- Kaydet ---------- */
  const save = useCallback(
    async (content = text, baseHash = base?.hash) => {
      if (!me) return setMsg({ ok: false, text: t("pickWriter") });
      if (!baseHash) return;
      setSaving(true);
      setMsg(null);
      try {
        const res = await fetch(`/api/yazi-odasi/${projectId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "save", author: me, episode, scene: sceneNo, baseHash, content, title, actionType: actionType || undefined, summary }),
        });
        const d = await res.json();
        if (res.status === 409 && d.current) {
          setConflict(d.current);
          return;
        }
        if (!res.ok) throw new Error(d.error ?? res.statusText);
        adopt(d.scene);
        setSummary("");
        const c = d.contribution as { lines_added: number; lines_modified: number } | null;
        setMsg({ ok: true, text: c ? t("savedStats", { added: c.lines_added, modified: c.lines_modified }) : t("savedNoChange") });
      } catch (e) {
        setMsg({ ok: false, text: (e as Error).message });
      } finally {
        setSaving(false);
      }
    },
    [text, base, me, projectId, episode, sceneNo, title, actionType, summary, adopt, t],
  );

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && !saving && mode === "yaz") save();
      }
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [dirty, saving, save, mode]);

  const act = async (payload: Record<string, unknown>) => {
    if (!me) return setMsg({ ok: false, text: t("pickWriter") });
    try {
      const r = await post<{ scene?: Scene }>({ episode, scene: sceneNo, ...payload });
      if (r.scene) {
        const s = r.scene;
        if (!dirty || s.version_hash === base?.hash) adopt(s);
        else setScene((cur) => (cur ? { ...cur, notes: s.notes, status: s.status, owner: s.owner, continuity: s.continuity } : s));
      }
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const jumpTo = (line: number, switched = false) => {
    if (pane !== "metin" && !switched) {
      setPane("metin");
      setTimeout(() => jumpTo(line, true), 60);
      return;
    }
    if (mode !== "yaz" || !taRef.current) {
      document.getElementById(`wr-line-${line}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const lines = text.split("\n");
    const pos = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
    taRef.current.focus();
    taRef.current.setSelectionRange(pos, pos + (lines[line]?.length ?? 0));
    const lh = parseFloat(getComputedStyle(taRef.current).lineHeight) || 22;
    taRef.current.scrollTop = Math.max(0, line * lh - taRef.current.clientHeight / 3);
  };

  if (!scene || !base)
    return (
      <div className="p-6">
        <button onClick={onBack} className="text-sm text-ink-muted hover:text-ink">← {t("backToScenes")}</button>
        {msg && <p className="mt-3 text-sm text-danger">{msg.text}</p>}
      </div>
    );

  const otherEditor = (holder && holder.name !== me ? holder : null) ?? (scene.active_editor && scene.active_editor.name !== me ? scene.active_editor : null);
  const openNotes = scene.notes.filter((n) => n.status === "acik");
  const lines = scene.content.split("\n");
  const warnings = scene.continuity.warnings;
  const sinceMin = (iso: string) => Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  const canType = mode === "yaz" && (!otherEditor || override);
  const owners = [...writers.map((w) => w.id), "ortak"];
  const openWarnings = warnings.filter((w) => !w.verdict).length;
  const showText = !narrow || pane === "metin";
  const showSide = !narrow || pane === "notlar";

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {narrow && (
        <div className="flex shrink-0 items-center gap-1 border-b border-line bg-panel px-2 py-1.5" role="tablist">
          {(["metin", "notlar"] as const).map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={pane === p}
              onClick={() => setPane(p)}
              className={`flex-1 rounded-md px-3 py-1.5 text-sm ${pane === p ? "bg-panel-raised text-ink" : "text-ink-muted"}`}
            >
              {t(`pane.${p}`)}
              {p === "notlar" && openNotes.length + openWarnings > 0 && (
                <span className="ml-1.5 rounded-full bg-accent px-1.5 text-[10px] text-accent-ink tabular-nums">{openNotes.length + openWarnings}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {/* Sol: metin */}
      <div className={`min-h-0 min-w-0 flex-1 flex-col ${showText ? "flex" : "hidden"}`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 sm:px-4">
          <button onClick={() => (!dirty || window.confirm(t("leaveUnsaved"))) && onBack()} className="text-sm text-ink-muted hover:text-ink">
            ← {t("backToScenes")}
          </button>
          <span className="text-xs text-ink-muted">{t("episodeSceneN", { e: episode, s: sceneNo })}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={!canType}
            className="min-w-40 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 font-serif text-lg hover:border-line focus:border-line disabled:opacity-90"
            aria-label={t("sceneTitle")}
          />
          <div className="flex rounded-md border border-line p-0.5 text-sm">
            {(["yaz", "cila"] as Mode[]).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`rounded px-2.5 py-0.5 ${mode === m ? "bg-panel-raised text-ink" : "text-ink-muted"}`}>
                {t(`mode.${m}`)}
              </button>
            ))}
          </div>
        </div>

        {otherEditor && (
          <div className="flex flex-wrap items-center gap-2 border-b border-accent/40 bg-accent/10 px-4 py-2 text-sm">
            <span className="size-2 animate-nefes rounded-full bg-accent" />
            <span>{t("lockBanner", { name: otherEditor.name, min: sinceMin(otherEditor.since) })}</span>
            {mode === "yaz" && !override && (
              <button onClick={() => setOverride(true)} className="ml-auto rounded border border-accent/50 px-2 py-0.5 text-xs">
                {t("editAnyway")}
              </button>
            )}
            {override && <span className="ml-auto text-xs text-ink-muted">{t("editAnywayNote")}</span>}
          </div>
        )}
        {remoteChanged && (
          <div className="flex items-center gap-2 border-b border-ochre/40 bg-ochre/10 px-4 py-2 text-sm">
            <span>{t("remoteSaved", { name: remoteChanged })}</span>
          </div>
        )}

        {mode === "yaz" ? (
          <textarea
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={!canType}
            spellCheck={false}
            placeholder={t("fountainPlaceholder")}
            className="min-h-0 flex-1 resize-none bg-paper px-4 py-4 font-mono text-[15px] leading-[1.6] text-paper-ink outline-none sm:px-12"
          />
        ) : (
          <ol className="min-h-0 flex-1 overflow-y-auto bg-paper py-4 font-mono text-[15px] leading-[1.6] text-paper-ink">
            {lines.map((l, i) => {
              const here = scene.notes.filter((n) => n.line === i && n.status === "acik");
              const flagged = warnings.some((w) => w.line === i);
              return (
                <li key={i} id={`wr-line-${i}`} className="group">
                  <div
                    onClick={() => {
                      setNoteAt(i);
                      setNote({ kind: "yorum", text: "", suggestion: l });
                    }}
                    className={`flex cursor-pointer gap-3 px-3 hover:bg-black/5 ${noteAt === i ? "bg-ochre/15" : ""} ${flagged ? "bg-accent/10" : ""}`}
                  >
                    <span className="w-6 shrink-0 select-none text-right text-xs leading-[1.6rem] opacity-40 sm:w-8">{i + 1}</span>
                    <span className="min-h-[1.6em] flex-1 whitespace-pre-wrap">{l}</span>
                    {here.length > 0 && <span className="text-xs text-accent">✦{here.length}</span>}
                  </div>
                  {here.map((n) => (
                    <NoteCard key={n.id} n={n} me={me} writers={writers} t={t} onResolve={(accept) => act({ action: "resolve", noteId: n.id, accept })} />
                  ))}
                  {noteAt === i && (
                    <div className="mx-2 my-2 space-y-2 rounded-md border border-ochre/50 sm:mx-3 sm:ml-14 bg-white/50 p-3 font-sans text-sm">
                      <div className="flex gap-1">
                        {(["yorum", "alternatif", "tempo"] as NoteKind[]).map((k) => (
                          <button
                            key={k}
                            onClick={() => setNote({ ...note, kind: k })}
                            className={`rounded border px-2 py-0.5 text-xs ${note.kind === k ? "border-ochre bg-ochre/20" : "border-black/15 opacity-70"}`}
                          >
                            {t(`noteKind.${k}`)}
                          </button>
                        ))}
                      </div>
                      {note.kind === "alternatif" && (
                        <textarea
                          value={note.suggestion}
                          onChange={(e) => setNote({ ...note, suggestion: e.target.value })}
                          rows={2}
                          className="w-full rounded border border-black/15 bg-white/70 px-2 py-1 font-mono text-sm"
                          placeholder={t("suggestionPh")}
                        />
                      )}
                      <textarea
                        value={note.text}
                        onChange={(e) => setNote({ ...note, text: e.target.value })}
                        rows={2}
                        autoFocus
                        className="w-full rounded border border-black/15 bg-white/70 px-2 py-1 text-sm"
                        placeholder={t(`notePh.${note.kind}`)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => {
                            act({ action: "note", kind: note.kind, line: i, text: note.text, suggestion: note.kind === "alternatif" ? note.suggestion : undefined });
                            setNoteAt(null);
                          }}
                          className="rounded bg-accent px-3 py-1 text-xs text-accent-ink"
                        >
                          {t("addNote")}
                        </button>
                        <button onClick={() => setNoteAt(null)} className="px-2 py-1 text-xs opacity-70">
                          {t("cancel")}
                        </button>
                        <button
                          onClick={async () => {
                            setNoteAt(null);
                            await act({ action: "ask_agent", line: i });
                            setMsg({ ok: true, text: t("askedDoctor") });
                          }}
                          title={t("askDoctorHint")}
                          className="ml-auto rounded border border-sage/60 px-2 py-1 text-xs text-sage"
                        >
                          {t("askDoctor")}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {mode === "yaz" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-panel px-4 py-2 text-sm">
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as typeof actionType)}
              className="rounded border border-line bg-bg px-2 py-1 text-xs"
              aria-label={t("actionTypeAria")}
            >
              <option value="">{t("actionAuto")}</option>
              {WRITE_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {t(`action.${a}`)}
                </option>
              ))}
            </select>
            <input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={t("summaryPh")}
              className="min-w-40 flex-1 rounded border border-line bg-bg px-2 py-1 text-xs"
            />
            {msg && <span className={`text-xs ${msg.ok ? "text-sage" : "text-danger"}`}>{msg.text}</span>}
            <button
              onClick={() => save()}
              disabled={!dirty || saving || !canType}
              className="rounded-md bg-accent px-4 py-1.5 text-accent-ink disabled:opacity-40"
              title="Ctrl+S"
            >
              {saving ? t("saving") : dirty ? t("saveScene") : t("saved")}
            </button>
          </div>
        )}
        {mode === "cila" && msg && <p className={`border-t border-line px-4 py-2 text-xs ${msg.ok ? "text-sage" : "text-danger"}`}>{msg.text}</p>}
      </div>

      {/* Sağ: durum, süreklilik, notlar */}
      <aside
        className={`w-full shrink-0 flex-col gap-4 overflow-y-auto border-line bg-panel/90 p-4 lg:max-h-none lg:w-[340px] lg:border-l ${
          showSide ? "flex" : "hidden"
        } ${narrow ? "min-h-0 flex-1" : "max-h-[45%] border-t lg:border-t-0"}`}
      >
        <section className="space-y-2">
          <p className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("sceneState")}</p>
          <div className="flex flex-wrap gap-1">
            {(["taslak", "cila", "onayli"] as SceneStatus[]).map((s) => (
              <button
                key={s}
                onClick={() => act({ action: "status", status: s })}
                className={`rounded border px-2 py-0.5 text-xs ${scene.status === s ? STATUS_TONE[s] + " bg-panel-raised" : "border-line text-ink-muted opacity-70"}`}
              >
                {t(`status.${s}`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {owners.map((o) => (
              <button
                key={o}
                onClick={() => act({ action: "status", status: scene.status, owner: o })}
                className={`rounded border px-1.5 py-0.5 text-[10px] tracking-wider ${scene.owner === o ? ownerTone(o, writers).chip + " bg-panel-raised" : "border-line text-ink-muted"}`}
              >
                [{(o === "ortak" ? t("shared") : writers.find((w) => w.id === o)?.name ?? o).toLocaleUpperCase("tr")}]
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-muted">
            {t("versionLine", { v: scene.version, by: scene.updated_by ?? "—", at: when(scene.updated_at, locale) })}
          </p>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("continuityTitle")}</p>
            <button
              onClick={() => act({ action: "check" })}
              disabled={scene.continuity.state === "denetleniyor"}
              className="rounded border border-line px-2 py-0.5 text-xs hover:bg-panel-raised disabled:opacity-40"
            >
              {t("checkNow")}
            </button>
          </div>
          <p className="text-xs text-ink-muted">
            {scene.continuity.state === "denetleniyor" ? (
              <span className="animate-nefes">{t("checkingLong")}</span>
            ) : scene.continuity.state === "hata" ? (
              <span className="text-danger">{scene.continuity.error}</span>
            ) : scene.continuity.state === "tamam" ? (
              <>
                {scene.continuity.checked_hash !== scene.version_hash ? t("checkedOld") : warnings.length ? t("warningsN", { n: warnings.length }) : t("clean")}
                {scene.continuity.model && <span className="block opacity-70">{scene.continuity.model} · {when(scene.continuity.checked_at, locale)}</span>}
              </>
            ) : (
              t("pendingCheck")
            )}
          </p>
          <ul className="space-y-1.5">
            {warnings.map((w, i) => (
              <li key={i} className="rounded-md border border-accent/30 bg-accent/5 p-2 text-xs">
                <button onClick={() => w.line != null && jumpTo(w.line)} className="mb-0.5 flex w-full items-center gap-1.5 text-left">
                  <span className="rounded bg-accent/20 px-1 text-[10px] uppercase tracking-wider text-accent">{t(`warnKind.${w.kind}`)}</span>
                  {w.line != null && <span className="text-ink-muted">{t("lineN", { n: w.line + 1 })}</span>}
                </button>
                <p className="text-ink">{w.issue}</p>
                {w.suggestion && <p className="mt-0.5 italic text-ink-muted">→ {w.suggestion}</p>}
                {w.verdict ? (
                  <p className="mt-1 text-[11px] text-ink-muted">{t(`verdict.${w.verdict}`, { name: w.verdict_by ?? "?" })}</p>
                ) : (
                  <div className="mt-1.5 flex gap-2 text-[11px]">
                    <button onClick={() => act({ action: "warning", index: i, verdict: "hakli" })} className="rounded border border-accent/40 px-2 py-1">
                      {t("verdictBtn.hakli")}
                    </button>
                    <button
                      onClick={() => {
                        const reason = window.prompt(t("verdictWhy")) ?? undefined;
                        act({ action: "warning", index: i, verdict: "yanlis", reason: reason?.trim() || undefined });
                      }}
                      className="rounded border border-line px-2 py-1 text-ink-muted"
                    >
                      {t("verdictBtn.yanlis")}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <p className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("openNotesTitle", { n: openNotes.length })}</p>
          {openNotes.length === 0 && <p className="text-xs italic text-ink-muted">{t("noNotesHint")}</p>}
          <ul className="space-y-1.5">
            {openNotes.map((n) => (
              <li key={n.id}>
                <button onClick={() => (mode === "cila" ? jumpTo(n.line) : (setMode("cila"), setTimeout(() => jumpTo(n.line), 50)))} className="w-full rounded-md border border-line bg-bg/40 p-2 text-left text-xs hover:border-ochre/50">
                  <span className="text-ink-muted">
                    {n.author} · {t(`noteKind.${n.kind}`)} · {t("lineN", { n: n.line + 1 })}
                  </span>
                  <span className="mt-0.5 block text-ink">{n.text || n.suggestion}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      {syncCopy && (
        <MergeView
          base=""
          mine={text}
          theirs={syncCopy.scene.content}
          theirsBy={t("sync.copyBy", { name: syncCopy.scene.updated_by ?? "?" })}
          onCancel={() => setSyncCopy(null)}
          onApply={async (merged) => {
            const file = syncCopy.file;
            setSyncCopy(null);
            setText(merged);
            await save(merged, base.hash);
            await post({ action: "drop_conflict", file }).catch(() => {});
          }}
        />
      )}
      {conflict && (
        <MergeView
          base={base.content}
          mine={text}
          theirs={conflict.content}
          theirsBy={conflict.updated_by ?? "?"}
          onCancel={() => setConflict(null)}
          onApply={(merged) => {
            const cur = conflict;
            setConflict(null);
            setScene((s) => (s ? { ...cur, content: s.content } : cur));
            setBase({ title: cur.title, content: cur.content, hash: cur.version_hash });
            setText(merged);
            setRemoteChanged(null);
            save(merged, cur.version_hash);
          }}
        />
      )}
    </div>
  );
}

function NoteCard({
  n,
  me,
  writers,
  t,
  onResolve,
}: {
  n: Scene["notes"][number];
  me: string;
  writers: Writer[];
  t: ReturnType<typeof useTranslations>;
  onResolve: (accept: boolean) => void;
}) {
  const tone = ownerTone(n.author, writers);
  return (
    <div className={`mx-2 my-1 rounded-md border-l-2 sm:mx-3 sm:ml-14 bg-white/45 px-3 py-2 font-sans text-sm ${tone.chip.split(" ")[0]}`}>
      <p className="text-[11px] opacity-70">
        <span className={tone.chip.split(" ")[1]}>{n.author}</span> · {t(`noteKind.${n.kind}`)}
      </p>
      {n.suggestion != null && n.kind === "alternatif" && (
        <pre className="my-1 whitespace-pre-wrap rounded bg-sage/15 px-2 py-1 font-mono text-[14px]">{n.suggestion}</pre>
      )}
      {n.text && <p>{n.text}</p>}
      <div className="mt-1 flex gap-3 text-xs">
        {n.kind === "alternatif" && (
          <button onClick={() => onResolve(true)} className="text-sage underline">
            {t("acceptSuggestion")}
          </button>
        )}
        <button onClick={() => onResolve(n.kind !== "alternatif")} className="opacity-70 underline">
          {n.kind === "alternatif" ? t("dismiss") : t("resolve")}
        </button>
        {n.author === me && <span className="opacity-50">{t("yourNote")}</span>}
      </div>
    </div>
  );
}
