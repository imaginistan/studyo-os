import { bootstrap } from "@/lib/bootstrap";
import { listAgents, listProjects, listApprovals } from "@/lib/studio/service";
import { agentStatuses } from "@/lib/studio/events";
import { mcpSummary } from "@/lib/studio/summary";
import { FOCUS_PACKS, getFocus } from "@/lib/studio/focus";
import { getTheme } from "@/theme";
import StudioApp from "@/components/studio/StudioApp";
import type { Agent, Project, ApprovalRow } from "@/components/studio/types";

export const dynamic = "force-dynamic";

export default function Home() {
  const state = bootstrap();

  if (!state.ok) {
    return (
      <main className="mx-auto max-w-3xl p-10">
        <h1 className="font-serif text-3xl">Atölye açılamadı</h1>
        <p className="mt-4 text-ink-muted">
          Aşağıdaki sorunu düzeltip sayfayı yenile. Verilerin <code>data/</code> klasöründe güvende.
        </p>
        <pre className="mt-6 whitespace-pre-wrap rounded-md border border-accent/40 bg-black/30 p-4 text-sm text-accent">
          {state.error}
        </pre>
      </main>
    );
  }

  const { config } = state.result;
  return (
    <StudioApp
      theme={getTheme(process.env.STUDYO_THEME)}
      studioName={config.agents.studio_name}
      gatekeeperMax={config.agents.gatekeeper_max_revisions}
      departments={config.agents.departments}
      mcpServers={mcpSummary(config.mcp)}
      initialAgents={listAgents() as Agent[]}
      initialProjects={listProjects() as Project[]}
      initialApprovals={listApprovals("pending") as ApprovalRow[]}
      initialStatuses={agentStatuses()}
      initialFocus={getFocus()}
      focusPacks={FOCUS_PACKS.map(({ welcome: _w, ...p }) => p)}
    />
  );
}
