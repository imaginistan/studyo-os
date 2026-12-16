import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError, listAgents } from "@/lib/studio/service";
import { isLocalRequest } from "@/lib/llm/public";
import { addServer, connect, mcpStatus, removeServer, setEnabled, NATIVE } from "@/lib/mcp/manager";
import { emit } from "@/lib/studio/events";

export const dynamic = "force-dynamic";

const status = async () => ({ servers: await mcpStatus(listAgents().map((a) => a.allowedMcps ?? [])) });

/** MCP sunucularının canlı durumu */
export function GET() {
  return handle(status);
}

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("toggle"), name: z.string(), enabled: z.boolean() }),
  z.object({ action: z.literal("connect"), name: z.string() }),
  z.object({ action: z.literal("remove"), name: z.string() }),
  z.object({
    action: z.literal("add"),
    name: z.string(),
    type: z.enum(["stdio", "http", "sse"]),
    command: z.string().trim().max(200).optional(),
    args: z.array(z.string().max(400)).max(30).optional(),
    url: z.string().trim().max(400).optional(),
    notes: z.string().trim().max(400).optional(),
    requires_user_approval: z.boolean().optional(),
  }),
]);

/** Aç/kapat, bağlan (test), ekle, sil. Yapılandırma değişiklikleri yalnızca bu bilgisayardan. */
export async function POST(req: Request) {
  return handle(async () => {
    const a = Action.parse(await body(req));
    if (a.action !== "connect" && !isLocalRequest(req))
      throw new UserError("Güvenlik için MCP ayarları yalnızca stüdyonun çalıştığı bilgisayardan değiştirilebilir.", 403);
    try {
      if (a.action === "toggle") await setEnabled(a.name, a.enabled);
      else if (a.action === "remove") await removeServer(a.name);
      else if (a.action === "add") {
        const { action: _a, name, ...rest } = a;
        void _a;
        addServer(name, rest);
      } else if (!NATIVE.has(a.name)) await connect(a.name);
    } catch (e) {
      if (a.action !== "connect") throw new UserError((e as Error).message);
      // bağlantı hatası durum listesinde görünür
    }
    emit({ type: "agents_changed" });
    return status();
  });
}
