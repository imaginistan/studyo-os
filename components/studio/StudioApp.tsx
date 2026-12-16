"use client";

/**
 * Atölyenin ana kabuğu.
 * Masaüstü: üst bar + sanal atölye (3D/2D) + sağda canlı sohbet.
 * Telefon (<768px): sığ üst bar + tek ekran + alt gezinme (Atölye | Sohbet | Onaylar | Stüdyo); varsayılan 2D.
 * Canlı veriler /api/events (SSE) üzerinden akar.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import LangToggle from "./LangToggle";
import type { StudioTheme } from "@/theme/types";
import TopBar from "./TopBar";
import ViewToggle, { type ViewMode } from "./ViewToggle";
import Atmosphere from "./Atmosphere";
import ChatPanel from "@/components/chat/ChatPanel";
import ApprovalsPanel from "@/components/approvals/ApprovalsPanel";
import AgentStudio from "@/components/agent-factory/AgentStudio";
import Atolye2D from "@/components/studio-2d/Atolye2D";
import StatusLegend from "./StatusLegend";
import SettingsPanel from "@/components/settings/SettingsPanel";
import Eserler from "@/components/gallery/Eserler";
import WritersRoom from "@/components/writers-room/WritersRoom";
import { SealOverlay } from "@/components/atelier/Seal";
import FocusWelcome, { type FocusPackInfo } from "@/components/onboarding/FocusWelcome";
import { JournalBody, useJournal } from "@/components/atelier/Journal";
import { api, type Agent, type AgentStatus, type ApprovalRow, type Department, type McpSummary, type Project } from "./types";

const Atolye3D = dynamic(() => import("@/components/studio-3d/Atolye3D"), {
  ssr: false,
  loading: () => <SceneLoading />,
});

interface Props {
  theme: StudioTheme;
  studioName: string;
  gatekeeperMax: number;
  departments: Department[];
  mcpServers: McpSummary[];
  initialAgents: Agent[];
  initialProjects: Project[];
  initialApprovals: ApprovalRow[];
  initialStatuses: Record<string, AgentStatus>;
  /** null = ilk açılış: karşılama paneli kendiliğinden açılır */
  initialFocus: string | null;
  focusPacks: FocusPackInfo[];
}

const LS_PROJECT = "studyo.aktifProje";
const LS_VIEW = "studyo.gorunum";

type MobileTab = "atolye" | "sohbet" | "yazi" | "onaylar" | "studyo";

function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mobile;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function StudioApp(p: Props) {
  const t = useTranslations("studio");
  const c = useTranslations("common");
  const pk = useTranslations("packs");
  const [agents, setAgents] = useState(p.initialAgents);
  const [projects, setProjects] = useState(p.initialProjects);
  const [approvals, setApprovals] = useState(p.initialApprovals);
  const [statuses, setStatuses] = useState(p.initialStatuses);
  const [projectId, setProjectId] = useState<string | null>(p.initialProjects[0]?.id ?? null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode | null>(null);
  const [webgl, setWebgl] = useState(true);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState<null | { agentId?: string }>(null);
  const [live, setLive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [worksOpen, setWorksOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [tab, setTab] = useState<MobileTab>("atolye");
  const [unread, setUnread] = useState(0);
  const [focus, setFocus] = useState<string | null>(p.initialFocus);
  // Karşılama her açılışta (ve logoya tıklayınca) gelir; sahne arkada canlı kalır
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [dockOpen, setDockOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const focusPack = p.focusPacks.find((x) => x.id === focus) ?? null;
  const mobile = useIsMobile();
  const journal = useJournal();

  const project = projects.find((x) => x.id === projectId) ?? null;
  const activeAgents = useMemo(() => agents.filter((a) => a.isActive), [agents]);

  // İlk açılış: kayıtlı görünüm ve proje tercihi, WebGL kontrolü
  useEffect(() => {
    const gl = hasWebGL();
    setWebgl(gl);
    const saved = localStorage.getItem(LS_VIEW) as ViewMode | null;
    // Telefonda varsayılan hafif 2D; tek dokunuşla 3D'ye geçilir (tercih hatırlanır)
    const small = window.matchMedia("(max-width: 767px)").matches;
    setView(!gl ? "2d" : saved === "2d" || saved === "3d" ? saved : small ? "2d" : "3d");
    const savedProject = localStorage.getItem(LS_PROJECT);
    if (savedProject && p.initialProjects.some((x) => x.id === savedProject)) setProjectId(savedProject);
  }, [p.initialProjects]);

  const changeView = (v: ViewMode) => {
    setView(v);
    localStorage.setItem(LS_VIEW, v);
  };
  const changeProject = (id: string) => {
    setProjectId(id);
    localStorage.setItem(LS_PROJECT, id);
  };

  const refreshAgents = useCallback(async () => {
    const d = await api<{ agents: Agent[] }>("/api/agents");
    setAgents(d.agents);
  }, []);
  const refreshProjects = useCallback(async () => {
    const d = await api<{ projects: Project[] }>("/api/projects");
    setProjects(d.projects);
  }, []);
  const refreshApprovals = useCallback(async () => {
    const d = await api<{ approvals: ApprovalRow[] }>("/api/approvals?status=pending");
    setApprovals(d.approvals);
  }, []);

  // Canlı olay akışı (SSE). Bağlantı koparsa tarayıcı kendisi yeniden bağlanır.
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.onmessage = (ev) => {
      const e = JSON.parse(ev.data);
      if (e.type === "hello") setStatuses(e.statuses);
      else if (e.type === "agent_status")
        setStatuses((s) => {
          const n = { ...s };
          if (e.status === "idle") delete n[e.agentId];
          else n[e.agentId] = e.status;
          return n;
        });
      else if (e.type === "agents_changed") refreshAgents().catch(() => {});
      else if (e.type === "projects_changed") refreshProjects().catch(() => {});
      else if (e.type === "approvals_changed") refreshApprovals().catch(() => {});
      else if (e.type === "message" && e.message?.senderType !== "user") setUnread((n) => n + 1);
      window.dispatchEvent(new CustomEvent("studyo:event", { detail: e }));
    };
    return () => es.close();
  }, [refreshAgents, refreshProjects, refreshApprovals]);

  // Sohbet görünürken okunmamış sayısı sıfır
  useEffect(() => {
    if (!mobile || tab === "sohbet") setUnread(0);
  }, [mobile, tab, unread]);

  const selectAgent = (id: string | null) => {
    setSelectedAgentId((cur) => (cur === id ? null : id));
    // Telefonda masaya dokunmak doğrudan o ajanla sohbete götürür
    if (mobile && id) setTab("sohbet");
  };
  const openApprovals = () => (mobile ? setTab("onaylar") : setApprovalsOpen((o) => !o));

  const sceneProps = {
    /** arka planı Atmosphere (Diyalektik Takımyıldız) çizer */
    transparentBg: true,
    theme: p.theme,
    departments: p.departments,
    agents: activeAgents,
    statuses,
    selectedAgentId,
    onSelectAgent: selectAgent,
    focusRooms: focusPack?.rooms,
    highlight: welcomeOpen || dockOpen ? preview : null,
    highlightLift: welcomeOpen,
  };

  /** Masalar arasında tek tıkla geçiş: odak kaydedilir, o masanın örnek projesi açılır */
  const switchFocus = async (id: string) => {
    setSwitching(id);
    try {
      const d = await api<{ project: Project | null }>("/api/focus", { method: "POST", body: JSON.stringify({ focus: id }) });
      setFocus(id);
      if (d.project) {
        const pr = d.project;
        setProjects((xs) => [pr, ...xs.filter((x) => x.id !== pr.id)]);
        changeProject(pr.id);
      }
      setDockOpen(false);
    } catch {
      /* sessiz: panelden tekrar denenebilir */
    } finally {
      setSwitching(null);
    }
  };

  const skipWelcome = () => {
    setWelcomeOpen(false);
    setPreview(null);
    // İlk açılışta "Şimdilik Geç" serbest atölye olarak kaydedilir; panel bir daha kendiliğinden açılmaz
    if (focus === null) {
      setFocus("serbest");
      api("/api/focus", { method: "POST", body: JSON.stringify({ focus: "serbest" }) }).catch(() => {});
    }
  };

  const scene = (
    <main className="relative min-w-0 flex-1 overflow-hidden" aria-label={t("sceneAria")}>
      <Atmosphere view={view === "2d" ? "2d" : "3d"} />
      {view === "3d" && webgl && <Atolye3D {...sceneProps} />}
      {view === "2d" && <Atolye2D {...sceneProps} />}
      {view === null && <SceneLoading />}

      <div className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 ${mobile ? "p-2.5" : "p-4"}`}>
        <div className="pointer-events-auto min-w-0 max-w-2xl rounded-md bg-panel/80 px-3 py-2 text-xs text-ink-muted backdrop-blur-sm">
          {project ? (
            <>
              <span className="font-serif text-sm text-ink">{project.title}</span>
              <span className="mx-1.5">·</span>
              {project.mode === "AUTEUR" ? t("depthRhythm") : t("yayinRhythm")}
              {!mobile && (
                <>
                  <span className="mx-1.5">·</span>{t("gatekeeper", { n: p.gatekeeperMax })}
                </>
              )}
            </>
          ) : (
            t("noProject")
          )}
        </div>
        {!welcomeOpen && focus !== null && (
          <div className="pointer-events-auto relative mr-auto shrink-0">
            <button
              onClick={() => setDockOpen((o) => !o)}
              aria-expanded={dockOpen}
              className="flex items-center gap-1.5 rounded-md border border-ochre/40 bg-panel/80 px-2.5 py-2 text-xs text-ink backdrop-blur-sm hover:border-ochre/80"
              title={t("switchDesks")}
            >
              <span className="size-1.5 rounded-full bg-ochre" />
              {focusPack ? pk(`${focusPack.id}.title`) : t("freeAtelier")}
              <span className="text-ink-muted">▾</span>
            </button>
            {dockOpen && (
              <div className="absolute left-0 top-full z-30 mt-1.5 w-64 rounded-lg border border-line bg-panel/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-md">
                <p className="px-2 pb-1 pt-0.5 text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("goToDesk")}</p>
                {p.focusPacks.map((x) => (
                  <button
                    key={x.id}
                    onClick={() => switchFocus(x.id)}
                    onMouseEnter={() => setPreview(x.rooms)}
                    onMouseLeave={() => setPreview(null)}
                    disabled={!!switching}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-panel-raised disabled:opacity-50 ${focus === x.id ? "text-ochre" : "text-ink"}`}
                  >
                    {pk(`${x.id}.title`)}
                    <span className="text-[11px] text-ink-muted">{switching === x.id ? "…" : focus === x.id ? t("youAreHere") : x.mode === "AUTEUR" ? c("auteur") : c("yayin")}</span>
                  </button>
                ))}
                <div className="my-1 border-t border-line" />
                <button
                  onClick={() => switchFocus("serbest")}
                  disabled={!!switching}
                  className={`w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-panel-raised ${focus === "serbest" ? "text-ochre" : "text-ink"}`}
                >
                  {t("freeAtelier")}
                </button>
              </div>
            )}
          </div>
        )}
        {view && <ViewToggle value={view} onChange={changeView} webgl={webgl} className="pointer-events-auto shrink-0" />}
      </div>
      {!mobile && !welcomeOpen && <StatusLegend theme={p.theme} className="absolute bottom-4 left-4" />}
      {welcomeOpen && (
        <FocusWelcome
          packs={p.focusPacks}
          current={focusPack?.id ?? null}
          mobile={mobile}
          onPreview={setPreview}
          onSkip={skipWelcome}
          onDone={(f, pr) => {
            setFocus(f);
            setWelcomeOpen(false);
            setPreview(null);
            if (pr) {
              setProjects((xs) => [pr, ...xs.filter((x) => x.id !== pr.id)]);
              changeProject(pr.id);
            }
            if (mobile) setTab("sohbet");
          }}
        />
      )}
      {mobile && !welcomeOpen && (
        <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs italic text-ink-muted">
          {t("tapDesk")}
        </p>
      )}
    </main>
  );

  const chat = (
    <ChatPanel
      theme={p.theme}
      project={project}
      agents={activeAgents}
      departments={p.departments}
      statuses={statuses}
      selectedAgentId={selectedAgentId}
      onSelectAgent={setSelectedAgentId}
      onOpenAgent={(id) => setStudioOpen({ agentId: id })}
      onOpenSettings={() => setSettingsOpen(true)}
      onOpenApprovals={openApprovals}
      mobile={mobile}
    />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar
        studioName={p.studioName}
        projects={projects}
        project={project}
        onSelectProject={changeProject}
        onProjectCreated={(pr) => {
          setProjects((xs) => [pr, ...xs.filter((x) => x.id !== pr.id)]);
          changeProject(pr.id);
        }}
        onProjectUpdated={(pr) => setProjects((xs) => xs.map((x) => (x.id === pr.id ? pr : x)))}
        pendingCount={approvals.length}
        onOpenApprovals={openApprovals}
        onOpenStudio={() => setStudioOpen({})}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenJournal={() => setJournalOpen((o) => !o)}
        onOpenWorks={() => setWorksOpen(true)}
        onOpenRoom={() => setRoomOpen(true)}
        onOpenFocus={() => {
          if (mobile) setTab("atolye");
          setWelcomeOpen((o) => !o);
        }}
        onHome={() => {
          if (mobile) setTab("atolye");
          setDockOpen(false);
          setWelcomeOpen(true);
        }}
        focusLabel={focusPack ? pk(`${focusPack.id}.title`) : null}
        journal={journal}
        live={live}
        compact={mobile}
      />

      {mobile ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {tab === "atolye" && scene}
          {tab === "sohbet" && chat}
          {tab === "yazi" && <WritersRoom project={project} variant="page" />}
          {tab === "onaylar" && (
            <ApprovalsPanel
              variant="page"
              approvals={approvals}
              onDecided={(id) => setApprovals((xs) => xs.filter((x) => x.approval.id !== id))}
            />
          )}
          {tab === "studyo" && (
            <StudyoTab
              onOpenStudio={() => setStudioOpen({})}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenWorks={() => setWorksOpen(true)}
              onOpenRoom={() => setTab("yazi")}
              onOpenFocus={() => {
                setTab("atolye");
                setWelcomeOpen(true);
              }}
              focusLabel={focusPack ? pk(`${focusPack.id}.title`) : null}
              journal={<JournalBody journal={journal} />}
              legend={<StatusLegend theme={p.theme} />}
            />
          )}
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1">
          {scene}
          {chat}
          {approvalsOpen && (
            <ApprovalsPanel
              approvals={approvals}
              onClose={() => setApprovalsOpen(false)}
              onDecided={(id) => setApprovals((xs) => xs.filter((x) => x.approval.id !== id))}
            />
          )}
          {journalOpen && (
            <div className="absolute right-3 top-3 z-40 w-[400px] rounded-lg border border-line bg-panel p-4 shadow-2xl shadow-black/60">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="font-serif text-xl">Atölye Günlüğü</h2>
                <button
                  onClick={() => setJournalOpen(false)}
                  className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink"
                >
                  Kapat
                </button>
              </div>
              <JournalBody journal={journal} />
            </div>
          )}
        </div>
      )}

      {mobile && (
        <BottomNav
          tab={tab}
          onTab={setTab}
          pending={approvals.length}
          unread={tab === "sohbet" ? 0 : unread}
          busy={Object.values(statuses).some((x) => x === "thinking" || x === "working")}
        />
      )}

      {studioOpen && (
        <AgentStudio
          theme={p.theme}
          agents={agents}
          departments={p.departments}
          mcpServers={p.mcpServers}
          initialAgentId={studioOpen.agentId}
          onClose={() => setStudioOpen(null)}
          onSaved={(a) => setAgents((xs) => (xs.some((x) => x.id === a.id) ? xs.map((x) => (x.id === a.id ? a : x)) : [...xs, a]))}
        />
      )}
      {worksOpen && (
        <Eserler
          project={project}
          onClose={() => setWorksOpen(false)}
          onOpenSettings={() => {
            setWorksOpen(false);
            setSettingsOpen(true);
          }}
        />
      )}
      {roomOpen && <WritersRoom project={project} onClose={() => setRoomOpen(false)} />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      <SealOverlay />
    </div>
  );
}

const NAV: { id: MobileTab; label: string; icon: React.ReactNode }[] = [
  {
    id: "atolye",
    label: "Atölye",
    icon: <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  },
  {
    id: "sohbet",
    label: "Sohbet",
    icon: <path d="M4 5h16v11H9l-5 4z" />,
  },
  {
    id: "yazi",
    label: "Yazı",
    icon: (
      <>
        <path d="M4 20h4L19 9l-4-4L4 16z" />
        <path d="m13.5 6.5 4 4" />
      </>
    ),
  },
  {
    id: "onaylar",
    label: "Onaylar",
    icon: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="m8.5 12.2 2.4 2.3 4.6-4.8" />
      </>
    ),
  },
  {
    id: "studyo",
    label: "Stüdyo",
    icon: (
      <>
        <path d="M5 4h11l3 3v13H5z" />
        <path d="M9 9h6M9 13h6M9 17h3" />
      </>
    ),
  },
];

function BottomNav({
  tab,
  onTab,
  pending,
  unread,
  busy,
}: {
  tab: MobileTab;
  onTab: (t: MobileTab) => void;
  pending: number;
  unread: number;
  busy: boolean;
}) {
  const t = useTranslations("nav");
  return (
    <nav className="alt-guvenli texture-wood relative z-30 shrink-0 border-t border-line bg-panel" aria-label={t("aria")}>
      <ul className="grid grid-cols-5">
        {NAV.map((n) => {
          const on = tab === n.id;
          const badge = n.id === "onaylar" ? pending : n.id === "sohbet" ? unread : 0;
          return (
            <li key={n.id}>
              <button
                onClick={() => onTab(n.id)}
                aria-current={on ? "page" : undefined}
                className={`relative flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
                  on ? "text-ink" : "text-ink-muted"
                }`}
              >
                {on && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-accent" />}
                <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  {n.icon}
                </svg>
                {t(n.id)}
                {badge > 0 && (
                  <span className="absolute left-1/2 top-1.5 ml-2 min-w-4 rounded-full bg-accent px-1 text-[10px] leading-4 text-accent-ink tabular-nums">
                    {badge > 9 ? "9+" : badge}
                  </span>
                )}
                {n.id === "atolye" && busy && !on && (
                  <span className="animate-nefes absolute left-1/2 top-2 ml-2.5 size-1.5 rounded-full bg-ochre" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function StudyoTab({
  onOpenStudio,
  onOpenSettings,
  onOpenWorks,
  onOpenRoom,
  onOpenFocus,
  focusLabel,
  journal,
  legend,
}: {
  onOpenStudio: () => void;
  onOpenSettings: () => void;
  onOpenWorks: () => void;
  onOpenRoom: () => void;
  onOpenFocus: () => void;
  focusLabel: string | null;
  journal: React.ReactNode;
  legend: React.ReactNode;
}) {
  const t = useTranslations("studyoTab");
  return (
    <div className="texture-linen min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
      <section className="rounded-lg border border-line bg-panel p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-serif text-xl">{t("journal")}</h2><LangToggle /></div>
        {journal}
      </section>
      <section className="grid grid-cols-2 gap-2">
        <button onClick={onOpenFocus} className="col-span-2 rounded-lg border border-line bg-panel px-3 py-3 text-left">
          <span className="block font-serif text-base">{t("focus")}</span>
          <span className="text-xs text-ink-muted">{focusLabel ? t("focusSet", { label: focusLabel }) : t("focusHint")}</span>
        </button>
        <button onClick={onOpenWorks} className="col-span-2 rounded-lg border border-ochre/50 bg-panel px-3 py-3 text-left">
          <span className="block font-serif text-base">{t("works")}</span>
          <span className="text-xs text-ink-muted">{t("worksHint")}</span>
        </button>
        <button onClick={onOpenRoom} className="col-span-2 rounded-lg border border-line bg-panel px-3 py-3 text-left">
          <span className="block font-serif text-base">{t("writersRoom")}</span>
          <span className="text-xs text-ink-muted">{t("writersRoomHint")}</span>
        </button>
        <button onClick={onOpenStudio} className="rounded-lg border border-line bg-panel px-3 py-3 text-left">
          <span className="block font-serif text-base">{t("agentStudio")}</span>
          <span className="text-xs text-ink-muted">{t("agentStudioHint")}</span>
        </button>
        <button onClick={onOpenSettings} className="rounded-lg border border-line bg-panel px-3 py-3 text-left">
          <span className="block font-serif text-base">{t("settings")}</span>
          <span className="text-xs text-ink-muted">{t("settingsHint")}</span>
        </button>
        <a href="/durum" className="col-span-2 rounded-lg border border-line bg-panel px-3 py-3">
          <span className="block font-serif text-base">{t("system")}</span>
          <span className="text-xs text-ink-muted">{t("systemHint")}</span>
        </a>
      </section>
      <section className="rounded-lg border border-line bg-panel p-3">{legend}</section>
    </div>
  );
}

function SceneLoading() {
  const t = useTranslations("studio");
  return (
    <div className="texture-linen flex h-full items-center justify-center">
      <p className="font-serif text-lg italic text-ink-muted">{t("loading")}</p>
    </div>
  );
}
