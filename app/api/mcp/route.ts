/**
 * Stüdyo OS'u dışarıya MCP sunucusu olarak açar (Streamable HTTP, durumsuz).
 * Claude Desktop, Cursor vb. şuraya bağlanır: http://localhost:3333/api/mcp
 *
 * Güvenlik: varsayılan olarak yalnızca bu bilgisayardan (localhost) gelen istekler kabul edilir.
 * Başka bir makineden bağlanmak için .env.local'e STUDYO_MCP_TOKEN=<uzun-rastgele> yaz ve
 * istemcide "Authorization: Bearer <token>" başlığını gönder.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isLocalRequest } from "@/lib/studio/gate";
import { envValue } from "@/lib/llm/settings";
import { bootstrap } from "@/lib/bootstrap";
import { listApprovals, listMessages, listProjects, postUserMessage } from "@/lib/studio/service";
import { journal, works } from "@/lib/studio/orchestrator";
import { listImages } from "@/lib/media/images";

export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  if (isLocalRequest(req)) return true;
  const token = envValue("STUDYO_MCP_TOKEN");
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || token.length < 16 || got.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(token));
}

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

function pickProject(id?: string) {
  const all = listProjects();
  const p = id ? all.find((x) => x.id === id || x.title.toLocaleLowerCase("tr") === id.toLocaleLowerCase("tr")) : all[0];
  if (!p) throw new Error(id ? `"${id}" adlı proje bulunamadı.` : "Henüz proje yok; önce Stüdyo OS'ta bir proje oluştur.");
  return p;
}

function buildServer() {
  const server = new McpServer({ name: "studyo-os", version: "0.4.0" });

  server.registerTool(
    "delegate_to_director",
    {
      description: "Baş Yönetmen'e bir iş/fikir ilet. Baş Yönetmen işi ilgili departman ajanlarına dağıtır; sonuçlar Stüdyo OS sohbetine ve Onay Merkezi'ne düşer.",
      inputSchema: {
        mesaj: z.string().min(3).max(8000).describe("Baş Yönetmen'e iletilecek istek (Türkçe)"),
        proje: z.string().optional().describe("Proje adı ya da kimliği; boşsa en son proje"),
      },
    },
    async ({ mesaj, proje }) => {
      const p = pickProject(proje);
      const m = postUserMessage(p.id, { content: `[Dış MCP istemcisi] ${mesaj}`, targetAgentId: "director" });
      return text(`İletildi: "${p.title}" projesinde Baş Yönetmen işi aldı (mesaj ${m.id}). Yanıtlar Stüdyo OS sohbetine düşecek; durum için get_project_status kullan.`);
    },
  );

  server.registerTool(
    "get_project_status",
    {
      description: "Bir projenin durumu: son sohbet mesajları, mühürlenmiş eserler, üretilen görseller ve atölye günlüğü.",
      inputSchema: { proje: z.string().optional().describe("Proje adı ya da kimliği; boşsa en son proje") },
    },
    async ({ proje }) => {
      const p = pickProject(proje);
      const msgs = listMessages(p.id, 12).map((m) => ({
        kimden: m.senderId,
        zaman: m.createdAt,
        metin: m.content.slice(0, 600) || "(yazıyor…)",
      }));
      return text({
        proje: { id: p.id, ad: p.title, tur: p.type, mod: p.mode },
        mühürlenenler: works(p.id).map((w) => ({ baslik: w.title, ajan: w.agent, zaman: w.sealedAt, versiyon: w.versions })),
        gorseller: listImages(p.id).map((i) => ({ istem: i.prompt, motor: i.engine, zaman: i.createdAt })),
        gunluk: journal(),
        son_mesajlar: msgs,
      });
    },
  );

  server.registerTool(
    "list_approvals",
    { description: "Onay Merkezi'nde kurucunun kararını bekleyen işler.", inputSchema: {} },
    async () =>
      text(
        listApprovals("pending").map((r) => ({
          id: r.approval.id,
          baslik: r.approval.title,
          ajan: r.agentName,
          ozet: (r.approval.summary ?? "").slice(0, 800),
          zaman: r.approval.createdAt,
        })),
      ),
  );

  server.registerTool(
    "list_projects",
    { description: "Stüdyodaki projeler.", inputSchema: {} },
    async () => text(listProjects().map((p) => ({ id: p.id, ad: p.title, tur: p.type, mod: p.mode }))),
  );
  return server;
}

async function handle(req: Request): Promise<Response> {
  if (!authorized(req))
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Yetkisiz: Stüdyo OS MCP sunucusu yalnızca bu bilgisayardan ya da STUDYO_MCP_TOKEN ile kullanılabilir." }, id: null },
      { status: 401 },
    );
  bootstrap();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildServer();
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
