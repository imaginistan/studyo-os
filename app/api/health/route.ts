import { NextResponse } from "next/server";
import { bootstrap } from "@/lib/bootstrap";
import { tableCounts } from "@/lib/config/seed";
import { missingEnvFor } from "@/lib/config/loader";

export const dynamic = "force-dynamic";

/** Sistem durumu: veritabanı, tablo sayıları, MCP sunucularının yapılandırma durumu. */
export function GET(req: Request) {
  const reload = new URL(req.url).searchParams.get("reload") === "1";
  const state = bootstrap(reload);
  if (!state.ok) return NextResponse.json({ ok: false, error: state.error }, { status: 500 });
  const { config } = state.result;
  return NextResponse.json({
    ok: true,
    bootedAt: state.at,
    studio: config.agents.studio_name,
    defaultMode: config.agents.default_mode,
    tables: tableCounts(),
    mcp: Object.entries(config.mcp.mcpServers).map(([name, s]) => ({
      name,
      type: s.type,
      enabled: s.enabled,
      requiresUserApproval: s.requires_user_approval,
      missingEnv: missingEnvFor(s),
    })),
  });
}
