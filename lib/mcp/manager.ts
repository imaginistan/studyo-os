/**
 * MCP İstemci Yöneticisi.
 *
 * config/mcp-config.json'daki sunuculara @modelcontextprotocol/sdk ile bağlanır (stdio, Streamable HTTP, SSE),
 * bağlantıları süreç boyunca saklar ve her ajana YALNIZCA kendi allowed_mcps listesindeki araçları verir.
 *
 * Üç sunucu "yerleşik köprü" olarak çalışır, çünkü karşı tarafta gerçek bir MCP sunucusu yoktur:
 *  - memory    → Stüdyo hafızası (manifesto, dersler, kütüphane) doğrudan okunur
 *  - comfyui   → ComfyUI'nin kendi REST API'si (ücretsiz, yerel)
 *  - fal_media → onaylı Hero bulut (Higgsfield ya da fal.ai, ücretli) — her çağrı önce Onay Merkezi'ne düşer
 * Bir sunucu kapalı/eksikse ajan yine çalışır; yalnızca o araç listede olmaz.
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { dynamicTool, jsonSchema, type ToolSet } from "ai";
import { DATA_DIR, ROOT, paths } from "@/lib/paths";
import { loadMcpConfig, missingEnvFor, resolveMcpServer, McpFileSchema, McpServerSchema, type McpServerConfig } from "@/lib/config/loader";

export const NATIVE = new Set(["memory", "comfyui", "fal_media"]);

export type McpState = "connected" | "idle" | "disabled" | "missing_env" | "error" | "connecting";

export interface McpStatus {
  name: string;
  type: McpServerConfig["type"];
  enabled: boolean;
  native: boolean;
  state: McpState;
  detail: string;
  tools: string[];
  requiresApproval: boolean;
  notes?: string;
  usedBy: number;
}

interface Conn {
  client: Client;
  tools: { name: string; description?: string; inputSchema: Record<string, unknown> }[];
  at: number;
}

type G = { conns: Map<string, Conn>; errors: Map<string, string>; pending: Map<string, Promise<Conn>> };
const g = globalThis as unknown as { __studyoMcp?: G };
const st: G = (g.__studyoMcp ??= { conns: new Map(), errors: new Map(), pending: new Map() });

/* ---------------- yapılandırma (aç/kapat, ekle) ---------------- */

function readRaw(): { description?: string; mcpServers: Record<string, Record<string, unknown>> } {
  return JSON.parse(fs.readFileSync(paths.mcpConfig, "utf8"));
}
function writeRaw(raw: unknown) {
  McpFileSchema.parse(raw); // bozuk yapılandırma asla yazılmaz
  fs.writeFileSync(paths.mcpConfig, JSON.stringify(raw, null, 2) + "\n", "utf8");
}

export async function setEnabled(name: string, enabled: boolean) {
  const raw = readRaw();
  if (!raw.mcpServers[name]) throw new Error("Böyle bir MCP sunucusu yok.");
  raw.mcpServers[name].enabled = enabled;
  writeRaw(raw);
  if (!enabled) await disconnect(name);
  st.errors.delete(name);
}

export const NewServer = McpServerSchema.pick({ type: true, command: true, args: true, url: true, headers: true, env: true, notes: true, requires_user_approval: true });

export function addServer(name: string, server: unknown) {
  if (!/^[a-z0-9_]{2,40}$/.test(name)) throw new Error("Sunucu adı küçük harf, rakam ve _ olmalı (ör. notion_mcp).");
  const s = NewServer.parse(server);
  if (s.type === "internal") throw new Error("Yeni sunucu stdio, http ya da sse olmalı.");
  if (s.type === "stdio" && !s.command) throw new Error("stdio sunucusu için komut gerekli (ör. npx).");
  if ((s.type === "http" || s.type === "sse") && !/^https?:\/\//.test(s.url ?? "")) throw new Error("Adres http:// ya da https:// ile başlamalı.");
  const raw = readRaw();
  if (raw.mcpServers[name]) throw new Error("Bu adla bir sunucu zaten var.");
  raw.mcpServers[name] = { enabled: true, ...s };
  writeRaw(raw);
}

export async function removeServer(name: string) {
  const raw = readRaw();
  if (!raw.mcpServers[name]) return;
  if (NATIVE.has(name) || ["filesystem", "ffmpeg", "blender", "web_search"].includes(name))
    throw new Error("Stüdyonun temel sunucuları silinemez; kapatabilirsin.");
  delete raw.mcpServers[name];
  writeRaw(raw);
  await disconnect(name);
}

/* ---------------- bağlantı ---------------- */

async function disconnect(name: string) {
  const c = st.conns.get(name);
  st.conns.delete(name);
  if (c) await c.client.close().catch(() => {});
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label} ${Math.round(ms / 1000)} sn içinde yanıt vermedi`)), ms))]);
}

async function open(name: string, cfg: McpServerConfig): Promise<Conn> {
  const s = resolveMcpServer(cfg);
  const client = new Client({ name: "studyo-os", version: "0.4.0" });
  if (s.type === "stdio") {
    const env = Object.fromEntries(Object.entries({ ...process.env, ...(s.env ?? {}) }).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    // Göreli yollar (./data) taşınabilir klasörün köküne göre çözülür
    const transport = new StdioClientTransport({ command: s.command!, args: s.args ?? [], env, cwd: ROOT, stderr: "ignore" });
    await withTimeout(client.connect(transport), 90_000, "Sunucu"); // npx ilk açılışta paketi indirir
  } else {
    const url = new URL(s.url ?? s.endpoint ?? "");
    const init = { requestInit: { headers: s.headers ?? {} } };
    try {
      await withTimeout(client.connect(new StreamableHTTPClientTransport(url, init)), 15_000, "Sunucu");
    } catch {
      await withTimeout(client.connect(new SSEClientTransport(url, init)), 15_000, "Sunucu");
    }
  }
  const { tools } = await withTimeout(client.listTools(), 15_000, "Araç listesi");
  return { client, tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema as Record<string, unknown> })), at: Date.now() };
}

/** Sunucuya bağlanır (zaten bağlıysa mevcut bağlantıyı döndürür). */
export async function connect(name: string): Promise<Conn> {
  const cur = st.conns.get(name);
  if (cur) return cur;
  const pend = st.pending.get(name);
  if (pend) return pend;
  const cfg = loadMcpConfig().mcpServers[name];
  if (!cfg) throw new Error("Böyle bir MCP sunucusu yok.");
  if (!cfg.enabled) throw new Error("Sunucu kapalı.");
  if (NATIVE.has(name)) throw new Error("Yerleşik köprü; bağlantı gerekmez.");
  const missing = missingEnvFor(cfg);
  if (missing.length) throw new Error(`Eksik anahtar: ${missing.join(", ")} (.env.local)`);
  const p = open(name, cfg)
    .then((c) => {
      st.conns.set(name, c);
      st.errors.delete(name);
      return c;
    })
    .catch((e: Error) => {
      const msg = /ENOENT/.test(e.message) ? `"${cfg.command}" bu bilgisayarda bulunamadı` : e.message;
      st.errors.set(name, msg);
      throw new Error(msg);
    })
    .finally(() => st.pending.delete(name));
  st.pending.set(name, p);
  return p;
}

/* ---------------- durum ---------------- */

export async function mcpStatus(agentAllowed: string[][] = []): Promise<McpStatus[]> {
  const cfg = loadMcpConfig().mcpServers;
  const { engineStatus } = await import("@/lib/media/images");
  const img = await engineStatus();
  return Object.entries(cfg).map(([name, s]) => {
    const base = {
      name,
      type: s.type,
      enabled: s.enabled,
      native: NATIVE.has(name),
      requiresApproval: s.requires_user_approval,
      notes: s.notes,
      usedBy: agentAllowed.filter((l) => l.includes(name)).length,
    };
    const tools = nativeToolNames(name);
    if (!s.enabled) return { ...base, state: "disabled" as const, detail: "Kapalı", tools: [] };
    if (name === "memory") return { ...base, state: "connected" as const, detail: "Yerleşik: manifesto, dersler, kütüphane", tools };
    if (name === "comfyui")
      return img.comfy.reachable
        ? { ...base, state: img.comfy.checkpoints.length ? ("connected" as const) : ("error" as const), detail: img.comfy.checkpoints.length ? `Açık · ${img.comfy.checkpoints.length} model` : "Açık ama model (checkpoint) yok", tools }
        : { ...base, state: "error" as const, detail: "Yerel motor kapalı. Görseller ücretsiz bulutla ya da onaylı Hero API ile üretilebilir.", tools };
    if (name === "fal_media")
      return img.hero.id
        ? { ...base, state: "connected" as const, detail: `${img.hero.name} bağlı · her üretim önce onaya düşer`, tools }
        : { ...base, state: "missing_env" as const, detail: "Hero sağlayıcısı yok: Higgsfield ya da fal.ai bağla (Ayarlar → Medya Motorları)", tools };
    const missing = missingEnvFor(s);
    if (missing.length) return { ...base, state: "missing_env" as const, detail: `Eksik anahtar: ${missing.join(", ")}`, tools: [] };
    if (st.pending.has(name)) return { ...base, state: "connecting" as const, detail: "Bağlanıyor…", tools: [] };
    const c = st.conns.get(name);
    if (c) return { ...base, state: "connected" as const, detail: `Bağlı · ${c.tools.length} araç`, tools: c.tools.map((t) => t.name) };
    const err = st.errors.get(name);
    if (err) return { ...base, state: "error" as const, detail: err, tools: [] };
    return { ...base, state: "idle" as const, detail: "Hazır; ilk kullanımda bağlanır", tools: [] };
  });
}

/* ---------------- ajan araçları ---------------- */

function nativeToolNames(name: string): string[] {
  if (name === "memory") return ["hafiza_oku"];
  if (name === "comfyui") return ["gorsel_uret_yerel"];
  if (name === "fal_media") return ["gorsel_uret_bulut"];
  return [];
}

/** filesystem sunucusundan ajanlara açılan araçlar: okuma serbest, yazma yalnızca data/exports altına. */
const FS_ALLOWED = new Set(["read_text_file", "list_directory", "search_files", "write_file", "get_file_info"]);
const EXPORTS = path.join(DATA_DIR, "exports");

function textOf(result: unknown): string {
  const r = result as { content?: { type: string; text?: string }[]; isError?: boolean };
  const t = (r.content ?? []).map((c) => (c.type === "text" ? c.text : `[${c.type}]`)).join("\n");
  return (r.isError ? "HATA: " : "") + t.slice(0, 6000);
}

export interface ToolContext {
  agentId: string;
  projectId: string;
  taskId?: string | null;
  /** Ücretli araç çağrısı için Onay Merkezi kaydı açar */
  requestApproval: (p: { server: string; tool: string; args: Record<string, unknown>; title: string }) => string;
  /** Yerel görsel üretimi başlatır, sohbete düşer */
  localImage: (prompt: string) => Promise<string>;
}

/**
 * Ajanın kullanabileceği araçlar. allowed_mcps dışındaki hiçbir sunucu buraya giremez.
 * maxTools: yerel (işlemci) modelde istem kısa kalsın diye üst sınır.
 */
export async function toolsForAgent(allowed: string[], ctx: ToolContext, maxTools = 12): Promise<{ tools: ToolSet; names: string[] }> {
  const cfg = loadMcpConfig().mcpServers;
  const tools: ToolSet = {};
  const add = (key: string, t: ToolSet[string]) => {
    if (Object.keys(tools).length < maxTools) tools[key] = t;
  };

  // Önce yerleşik (küçük) araçlar, sonra dış sunucular: üst sınırda en kullanışlılar kalsın
  const ordered = [...allowed].sort((a, b) => Number(!NATIVE.has(a)) - Number(!NATIVE.has(b)));
  for (const name of ordered) {
    const s = cfg[name];
    if (!s?.enabled) continue;

    if (name === "memory") {
      add(
        "hafiza_oku",
        dynamicTool({
          description: "Stüdyo hafızasını oku: 'manifesto', 'dersler' (kurucunun geçmiş geri bildirimleri) ya da 'kutuphane' (yüklenen belgeler; sorgu ile ara).",
          inputSchema: jsonSchema<{ katman: string; sorgu?: string }>({
            type: "object",
            properties: { katman: { type: "string", enum: ["manifesto", "dersler", "kutuphane"] }, sorgu: { type: "string" } },
            required: ["katman"],
          }),
          execute: async (input) => memoryRead(input as { katman: string; sorgu?: string }),
        }),
      );
      continue;
    }
    if (name === "comfyui" || name === "fal_media") {
      const { engineStatus } = await import("@/lib/media/images");
      const img = await engineStatus();
      if (name === "comfyui" && img.active === "comfyui")
        add(
          "gorsel_uret_yerel",
          dynamicTool({
            description: "Yerel ComfyUI ile ücretsiz görsel üret. İstem İngilizce ve somut olsun. Sonuç sohbete ve Eserler'e düşer.",
            inputSchema: jsonSchema<{ istem: string }>({ type: "object", properties: { istem: { type: "string" } }, required: ["istem"] }),
            execute: async (input) => ctx.localImage((input as { istem: string }).istem),
          }),
        );
      if (name === "fal_media" && img.hero.id)
        add(
          "gorsel_uret_bulut",
          dynamicTool({
            description: "Onaylı Hero bulutla (Higgsfield/fal.ai) ÜCRETLİ görsel üret (yalnızca hero sahneler). Çağrı hemen çalışmaz; kurucunun Onay Merkezi'nden onayına düşer.",
            inputSchema: jsonSchema<{ istem: string }>({ type: "object", properties: { istem: { type: "string" } }, required: ["istem"] }),
            execute: async (input) => {
              const args = input as { istem: string };
              ctx.requestApproval({ server: "fal_media", tool: "gorsel_uret_bulut", args, title: `Ücretli görsel: ${args.istem.slice(0, 60)}` });
              return "Onay Merkezi'ne düştü. Kurucu onaylarsa görsel üretilecek; şimdilik metninde bunu belirt ve devam et.";
            },
          }),
        );
      continue;
    }

    let conn: Conn;
    try {
      conn = await connect(name);
    } catch {
      continue; // sunucu yoksa ajan araçsız devam eder
    }
    for (const t of conn.tools) {
      if (name === "filesystem" && !FS_ALLOWED.has(t.name)) continue;
      const key = `${name}__${t.name}`.slice(0, 64);
      add(
        key,
        dynamicTool({
          description: `[${name}] ${t.description ?? t.name}`.slice(0, 600),
          inputSchema: jsonSchema(t.inputSchema as Parameters<typeof jsonSchema>[0]),
          execute: async (input) => {
            const args = (input ?? {}) as Record<string, unknown>;
            if (s.requires_user_approval) {
              ctx.requestApproval({ server: name, tool: t.name, args, title: `${name} aracı: ${t.name}` });
              return "Bu araç ücretli/kritik; Onay Merkezi'ne düştü. Onaylanınca çalışacak.";
            }
            if (name === "filesystem" && t.name === "write_file") {
              const target = path.resolve(DATA_DIR, String(args.path ?? "").replace(/^\.?\/?data\//, ""));
              if (!target.startsWith(EXPORTS + path.sep)) return "Yazma yalnızca data/exports/ klasörüne izinli.";
              args.path = target;
            }
            return textOf(await conn.client.callTool({ name: t.name, arguments: args }));
          },
        }),
      );
    }
  }
  return { tools, names: Object.keys(tools) };
}

/** Onaylanmış bir araç çağrısını çalıştırır (Onay Merkezi'nden sonra). */
export async function callApproved(server: string, tool: string, args: Record<string, unknown>): Promise<string> {
  const conn = await connect(server);
  return textOf(await conn.client.callTool({ name: tool, arguments: args }));
}

async function memoryRead({ katman, sorgu }: { katman: string; sorgu?: string }): Promise<string> {
  const read = (f: string) => {
    try {
      return fs.readFileSync(f, "utf8");
    } catch {
      return "";
    }
  };
  if (katman === "manifesto") return read(paths.manifesto).slice(0, 6000) || "Manifesto boş.";
  if (katman === "dersler") return read(paths.lessons).split("\n").filter((l) => l.startsWith("- ")).slice(-40).join("\n") || "Henüz ders yok.";
  const { getDb, schema } = await import("@/lib/db");
  const { eq } = await import("drizzle-orm");
  const docs = getDb().select({ title: schema.memoryDocs.title, content: schema.memoryDocs.content }).from(schema.memoryDocs).where(eq(schema.memoryDocs.layer, "library")).all();
  const q = (sorgu ?? "").toLocaleLowerCase("tr");
  const hits = docs
    .map((d) => {
      const c = d.content ?? "";
      const i = q ? c.toLocaleLowerCase("tr").indexOf(q) : 0;
      return i < 0 ? null : `### ${d.title}\n${c.slice(Math.max(0, i - 400), i + 1200)}`;
    })
    .filter(Boolean)
    .slice(0, 4);
  return hits.join("\n\n") || "Kütüphanede eşleşme yok.";
}
