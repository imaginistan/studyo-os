import { missingEnvFor, type McpFile } from "@/lib/config/loader";

/** Arayüze güvenle gönderilebilecek MCP özeti (anahtar değerleri ASLA içermez). */
export function mcpSummary(mcp: McpFile) {
  return Object.entries(mcp.mcpServers).map(([name, s]) => ({
    name,
    type: s.type,
    enabled: s.enabled,
    requiresUserApproval: s.requires_user_approval,
    notes: s.notes ?? "",
    missingEnv: missingEnvFor(s),
  }));
}
export type McpSummary = ReturnType<typeof mcpSummary>[number];
