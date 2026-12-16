import { bootstrap } from "@/lib/bootstrap";
import { createAgent, listAgents } from "@/lib/studio/service";
import { agentStatuses } from "@/lib/studio/events";
import { body, handle } from "@/lib/studio/http";
import { mcpSummary } from "@/lib/studio/summary";

export const dynamic = "force-dynamic";

/** Departmanlar, ajanlar ve canlı durumlar. */
export const GET = () =>
  handle(() => {
    const s = bootstrap();
    return {
      departments: s.ok ? s.result.config.agents.departments : [],
      mcpServers: s.ok ? mcpSummary(s.result.config.mcp) : [],
      agents: listAgents(),
      statuses: agentStatuses(),
    };
  });

export const POST = async (req: Request) => handle(async () => ({ agent: createAgent((await body(req)) as never) }), 201);
