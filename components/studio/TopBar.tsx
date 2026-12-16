"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { api, PROJECT_TYPES, type Journal, type Mode, type Project, type ProjectType } from "./types";
import { JournalChip } from "@/components/atelier/Journal";
import ManifestoButton from "./ManifestoButton";
import LangToggle from "./LangToggle";

interface Props {
  studioName: string;
  projects: Project[];
  project: Project | null;
  onSelectProject: (id: string) => void;
  onProjectCreated: (p: Project) => void;
  onProjectUpdated: (p: Project) => void;
  pendingCount: number;
  onOpenApprovals: () => void;
  onOpenStudio: () => void;
  onOpenSettings: () => void;
  onOpenJournal: () => void;
  onOpenWorks: () => void;
  onOpenRoom: () => void;
  onOpenFocus: () => void;
  /** Logo: ana sayfaya (karşılama kartlarına) dön */
  onHome: () => void;
  /** Seçili meslek paketi (yoksa null) */
  focusLabel: string | null;
  journal: Journal | null;
  live: boolean;
  /** Telefon: yalnızca proje, ritim ve canlılık; gerisi alt gezinmede */
  compact?: boolean;
  /** Telefon: sağ üstteki yazar rozeti; Onaylar, Yazı Odası ve Stüdyo menüsünü açar */
  onOpenMenu?: () => void;
  menuInitials?: string;
}

export default function TopBar(p: Props) {
  const t = useTranslations("topbar");
  const c = useTranslations("common");
  const [modeError, setModeError] = useState<string | null>(null);

  const setMode = async (mode: Mode) => {
    if (!p.project || p.project.mode === mode) return;
    setModeError(null);
    const prev = p.project;
    p.onProjectUpdated({ ...prev, mode }); // iyimser güncelleme
    try {
      const d = await api<{ project: Project }>(`/api/projects/${prev.id}`, { method: "PATCH", body: JSON.stringify({ mode }) });
      p.onProjectUpdated(d.project);
    } catch (e) {
      p.onProjectUpdated(prev);
      setModeError((e as Error).message);
    }
  };

  return (
    <header
      className={`texture-wood relative z-30 flex shrink-0 items-center border-b border-line bg-panel ${
        p.compact ? "ust-guvenli box-content h-12 gap-2 px-2.5" : "h-14 gap-3 px-4 2xl:gap-4"
      }`}
    >
      <button
        type="button"
        onClick={p.onHome}
        title={t("home")}
        aria-label="Stüdyo OS"
        className={`flex shrink-0 items-center gap-2 rounded-md text-left transition-opacity hover:opacity-80 ${p.compact ? "" : "pr-2"}`}
      >
        {/* Masaüstü: simge + Stüdyo OS + studyo-os.org (logo sistemi); telefonda yalnızca simge */}
        {p.compact ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/marka/sistem/simge.svg" alt="" width={32} height={32} className="shrink-0" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/marka/sistem/logo-yatay-baslik.svg" alt="" width={147} height={44} className="h-11 w-auto shrink-0" />
        )}
        <span className="hidden whitespace-nowrap text-xs text-ink-muted min-[1760px]:inline" title={p.studioName}>
          {t("tagline")}
        </span>
      </button>

      <ProjectPicker {...p} />

      <div role="radiogroup" aria-label={t("rhythmGroup")} className="flex shrink-0 rounded-md border border-line p-0.5 text-sm">
        {(
          [
            ["AUTEUR", c("auteur"), c("depth")],
            ["YAYIN", c("yayin"), c("rhythm")],
          ] as const
        ).map(([m, label, sub]) => {
          const on = p.project?.mode === m;
          return (
            <button
              key={m}
              role="radio"
              aria-checked={on}
              disabled={!p.project}
              onClick={() => setMode(m)}
              title={m === "AUTEUR" ? t("auteurHint") : t("yayinHint")}
              className={`rounded-[5px] ${p.compact ? "px-2 py-1 text-[13px]" : "px-3 py-1"} transition-colors disabled:opacity-40 ${
                on ? (m === "AUTEUR" ? "bg-accent text-accent-ink" : "bg-sage text-paper-ink") : "text-ink-muted hover:text-ink"
              }`}
            >
              {label} {!p.compact && <span className="hidden text-xs opacity-75 lg:inline">· {sub}</span>}
            </button>
          );
        })}
      </div>
      {modeError && <span className="text-xs text-danger">{modeError}</span>}

      {p.compact ? (
        <>
        <span
          className={`ml-auto size-2 shrink-0 rounded-full ${p.live ? "bg-sage" : "animate-nefes bg-ochre"}`}
          title={p.live ? t("liveOn") : t("liveRetry")}
          aria-label={p.live ? t("live") : t("connecting")}
        />
        <button
          onClick={p.onOpenMenu}
          aria-label={t("menu")}
          className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-ink"
        >
          {p.menuInitials || "☰"}
          {p.pendingCount > 0 && (
            <span className="absolute -right-1 -top-1 min-w-4 rounded-full border border-panel bg-ochre px-1 text-[10px] leading-4 text-bg tabular-nums">
              {p.pendingCount > 9 ? "9+" : p.pendingCount}
            </span>
          )}
        </button>
        </>
      ) : (
      <div className="ml-auto flex items-center gap-2">
        <JournalChip journal={p.journal} onClick={p.onOpenJournal} />
        <span
          className="hidden items-center gap-1.5 text-xs text-ink-muted 2xl:flex"
          title={p.live ? t("liveOn") : t("liveRetry")}
        >
          <span className={`size-1.5 rounded-full ${p.live ? "bg-sage" : "animate-nefes bg-ochre"}`} />
          {p.live ? t("live") : t("connecting")}
        </span>
        <a href="/durum" className="hidden rounded-md px-2.5 py-1.5 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink 2xl:inline">
          {t("system")}
        </a>
        <ManifestoButton />
        <LangToggle />
        <button onClick={p.onOpenSettings} className="rounded-md px-2.5 py-1.5 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
          {t("settings")}
        </button>
        <button
          onClick={p.onOpenFocus}
          title={p.focusLabel ? t("focusOf", { label: p.focusLabel }) : t("focusHint")}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-ink hover:bg-panel-raised"
        >
          <span className={`size-1.5 rounded-full ${p.focusLabel ? "bg-ochre" : "bg-ink-muted/50"}`} />
          {t("focus")}
        </button>
        <button onClick={p.onOpenRoom} className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-ink hover:bg-panel-raised">
          {t("writersRoom")}
        </button>
        <button onClick={p.onOpenWorks} className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-ink hover:bg-panel-raised">
          {t("works")}
        </button>
        <button onClick={p.onOpenStudio} className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-ink hover:bg-panel-raised">
          {t("agentStudio")}
        </button>
        <button
          onClick={p.onOpenApprovals}
          className="relative flex items-center gap-2 whitespace-nowrap rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel-raised"
          aria-label={t("approvalsAria", { count: p.pendingCount })}
        >
          <span className="hidden lg:inline">{t("approvals")}</span>
          <span className="lg:hidden">{t("approvalsShort")}</span>
          <span
            className={`min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums ${
              p.pendingCount ? "bg-accent text-accent-ink" : "bg-panel-raised text-ink-muted"
            }`}
          >
            {p.pendingCount}
          </span>
        </button>
      </div>
      )}
    </header>
  );
}

function ProjectPicker(p: Props) {
  const t = useTranslations("topbar");
  const c = useTranslations("common");
  const pt = useTranslations("projectTypes");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className={`relative min-w-0 ${p.compact ? "" : "min-w-[9rem]"}`}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`flex w-full items-center gap-2 overflow-hidden rounded-md border border-line text-sm hover:bg-panel-raised ${
          p.compact ? "max-w-full px-2 py-1" : "max-w-[min(18rem,100%)] px-3 py-1.5"
        }`}
      >
        {!p.compact && <span className="text-xs text-ink-muted">{t("project")}</span>}
        <span className="truncate font-serif">{p.project?.title ?? c("select")}</span>
        <span aria-hidden className="text-ink-muted">▾</span>
      </button>
      {open && (
        <div className={`${p.compact ? "fixed inset-x-2.5 top-12" : "absolute left-0 top-full w-80"} mt-2 rounded-lg border border-line bg-panel p-2 shadow-2xl shadow-black/50`}>
          {!creating ? (
            <>
              <ul className="max-h-72 overflow-y-auto">
                {p.projects.map((x) => (
                  <li key={x.id}>
                    <button
                      onClick={() => {
                        p.onSelectProject(x.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-baseline justify-between gap-2 rounded-md px-2.5 py-2 text-left hover:bg-panel-raised ${
                        x.id === p.project?.id ? "bg-panel-raised" : ""
                      }`}
                    >
                      <span className="truncate font-serif">{x.title}</span>
                      <span className="shrink-0 text-xs text-ink-muted">
                        {pt(x.type)} · {x.mode === "AUTEUR" ? c("auteur") : c("yayin")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => setCreating(true)}
                className="mt-1 w-full rounded-md border border-dashed border-line px-2.5 py-2 text-left text-sm text-ink-muted hover:border-accent hover:text-ink"
              >
                {t("newProject")}
              </button>
              <SampleProjects
                onInstalled={(pr) => {
                  p.onProjectCreated(pr);
                  setOpen(false);
                }}
              />
            </>
          ) : (
            <NewProjectForm
              onCancel={() => setCreating(false)}
              onCreated={(pr) => {
                p.onProjectCreated(pr);
                setCreating(false);
                setOpen(false);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Hazır örnek projeler: tek tıkla şablon olarak kurulur (mühürlü bölümler + örnek dayanışma bloğu). */
function SampleProjects({ onInstalled }: { onInstalled: (p: Project) => void }) {
  const t = useTranslations("topbar");
  const locale = useLocale();
  const lang = locale === "en" ? "en" : "tr";
  const [list, setList] = useState<{ id: string; title: string; type: ProjectType }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ samples: { id: string; title: string; type: ProjectType }[] }>(`/api/ornekler?lang=${lang}`)
      .then((d) => setList(d.samples))
      .catch(() => {});
  }, [lang]);
  if (!list.length) return null;
  const install = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      const d = await api<{ project: Project }>("/api/ornekler", { method: "POST", body: JSON.stringify({ id, lang }) });
      onInstalled(d.project);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mt-2 border-t border-line pt-2">
      <p className="px-1 text-[11px] uppercase tracking-[0.18em] text-ochre">{t("samples")}</p>
      <ul className="mt-1 space-y-1">
        {list.map((s) => (
          <li key={s.id}>
            <button
              onClick={() => install(s.id)}
              disabled={!!busy}
              className="w-full rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-panel-raised disabled:opacity-50"
            >
              <span className="block truncate font-serif">{s.title}</span>
              <span className="block text-[11px] text-ink-muted">{busy === s.id ? t("sampleInstalling") : t(`sampleHint.${s.id}`)}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="px-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

function NewProjectForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (p: Project) => void }) {
  const t = useTranslations("topbar");
  const c = useTranslations("common");
  const pt = useTranslations("projectTypes");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ProjectType>("film");
  const [mode, setMode] = useState<Mode>("AUTEUR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const d = await api<{ project: Project }>("/api/projects", { method: "POST", body: JSON.stringify({ title, type, mode }) });
      onCreated(d.project);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 p-1.5">
      <p className="font-serif text-lg">{t("newProjectTitle")}</p>
      <label className="block text-xs text-ink-muted">
        {t("name")}
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("namePlaceholder")}
          className="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-1.5 text-sm text-ink outline-none focus:border-ochre"
        />
      </label>
      <label className="block text-xs text-ink-muted">
        {t("type")}
        <select
          value={type}
          onChange={(e) => setType(e.target.value as ProjectType)}
          className="mt-1 w-full rounded-md border border-line bg-bg px-2 py-1.5 text-sm text-ink"
        >
          {Object.keys(PROJECT_TYPES).map((k) => (
            <option key={k} value={k}>
              {pt(k as ProjectType)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="text-xs text-ink-muted">
        <legend>{t("rhythm")}</legend>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          {(["AUTEUR", "YAYIN"] as const).map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-sm ${mode === m ? "border-accent text-ink" : "border-line"}`}
            >
              <input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
              {m === "AUTEUR" ? t("auteurFull") : t("yayinFull")}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm text-ink-muted hover:text-ink">
          {c("cancel")}
        </button>
        <button
          disabled={busy || !title.trim()}
          className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-50"
        >
          {busy ? c("creating") : c("create")}
        </button>
      </div>
    </form>
  );
}
