/**
 * Yapılandırma yükleyici: config/agents.json, config/mcp-config.json, config/manifesto.md
 * Dosyalar zod ile doğrulanır; hatalı bir dosya anlaşılır Türkçe mesajla raporlanır.
 */
import fs from "node:fs";
import { z } from "zod";
import { paths, toRelative } from "../paths";

/* ---------- agents.json ---------- */

export const DepartmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  floor: z.number().int().default(1),
});

export const AgentConfigSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/, "Ajan id'si yalnızca küçük harf, rakam ve _ içermeli"),
  name: z.string().min(1),
  department: z.string().min(1),
  room_id: z.string().optional(),
  role_title: z.string().min(1),
  model_tier: z.enum(["tier_auteur", "tier_balanced", "tier_fast"]),
  model_id: z.string().optional(),
  requires_approval: z.boolean().default(false),
  allowed_mcps: z.array(z.string()).default([]),
  system_prompt: z.string().min(1),
  avatar_config: z.record(z.string(), z.unknown()).optional(),
});

export const AgentsFileSchema = z
  .object({
    studio_name: z.string(),
    version: z.string(),
    default_mode: z.enum(["AUTEUR", "YAYIN"]).default("AUTEUR"),
    gatekeeper_max_revisions: z.number().int().positive().default(3),
    departments: z.array(DepartmentSchema).min(1),
    agents: z.array(AgentConfigSchema).min(1),
  })
  .superRefine((file, ctx) => {
    const deptIds = new Set(file.departments.map((d) => d.id));
    const seen = new Set<string>();
    file.agents.forEach((a, i) => {
      if (seen.has(a.id)) ctx.addIssue({ code: "custom", path: ["agents", i, "id"], message: `Tekrarlanan ajan id: ${a.id}` });
      seen.add(a.id);
      if (!deptIds.has(a.department))
        ctx.addIssue({ code: "custom", path: ["agents", i, "department"], message: `Bilinmeyen departman: ${a.department}` });
    });
  });

export type AgentsFile = z.infer<typeof AgentsFileSchema>;
export type AgentConfig = z.infer<typeof AgentConfigSchema>;

/* ---------- mcp-config.json ---------- */

export const McpServerSchema = z.object({
  enabled: z.boolean().default(true),
  type: z.enum(["stdio", "http", "sse", "internal"]),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  url: z.string().optional(),
  endpoint: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  requires_user_approval: z.boolean().default(false),
  notes: z.string().optional(),
});

export const McpFileSchema = z.object({
  description: z.string().optional(),
  mcpServers: z.record(z.string(), McpServerSchema),
});

export type McpServerConfig = z.infer<typeof McpServerSchema>;
export type McpFile = z.infer<typeof McpFileSchema>;

/* ---------- Ortam değişkeni açma: ${VAR} ve ${VAR:-varsayılan} ---------- */

const ENV_PATTERN = /\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/g;

/** Metindeki ${VAR} ifadelerinin listesini ve eksik olanları döndürür. */
export function envRefs(value: string): { name: string; hasDefault: boolean }[] {
  return [...value.matchAll(ENV_PATTERN)].map((m) => ({ name: m[1], hasDefault: m[2] !== undefined }));
}

export function expandEnv(value: string, env: NodeJS.ProcessEnv = process.env): string {
  return value.replace(ENV_PATTERN, (_, name: string, def?: string) => env[name] ?? def ?? "");
}

/** Bir MCP sunucusunun çalışması için gereken ama tanımlanmamış ortam değişkenleri. */
export function missingEnvFor(server: McpServerConfig, env: NodeJS.ProcessEnv = process.env): string[] {
  const values = [server.url, server.endpoint, ...(server.args ?? []), ...Object.values(server.headers ?? {}), ...Object.values(server.env ?? {})];
  const missing = new Set<string>();
  for (const v of values) if (v) for (const r of envRefs(v)) if (!r.hasDefault && !env[r.name]) missing.add(r.name);
  return [...missing];
}

/** Gerçek bağlantı için ortam değişkenleri açılmış kopya (Faz 4 MCP istemcisi kullanır; arayüze GÖNDERİLMEZ). */
export function resolveMcpServer(server: McpServerConfig, env: NodeJS.ProcessEnv = process.env): McpServerConfig {
  const map = (r?: Record<string, string>) => r && Object.fromEntries(Object.entries(r).map(([k, v]) => [k, expandEnv(v, env)]));
  return {
    ...server,
    url: server.url && expandEnv(server.url, env),
    endpoint: server.endpoint && expandEnv(server.endpoint, env),
    args: server.args?.map((a) => expandEnv(a, env)),
    headers: map(server.headers),
    env: map(server.env),
  };
}

/* ---------- Okuma ---------- */

export class ConfigError extends Error {
  constructor(public file: string, message: string) {
    super(`${file}: ${message}`);
    this.name = "ConfigError";
  }
}

function readJson<T>(file: string, schema: z.ZodType<T>): T {
  const rel = toRelative(file);
  if (!fs.existsSync(file)) throw new ConfigError(rel, "Dosya bulunamadı.");
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new ConfigError(rel, `Geçersiz JSON — ${(e as Error).message}`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `  • ${i.path.join(".") || "(kök)"}: ${i.message}`).join("\n");
    throw new ConfigError(rel, `Doğrulama hatası:\n${detail}`);
  }
  return parsed.data;
}

export function loadAgentsConfig(): AgentsFile {
  return readJson(paths.agentsConfig, AgentsFileSchema);
}

export function loadMcpConfig(): McpFile {
  return readJson(paths.mcpConfig, McpFileSchema);
}

export function loadManifesto(): string {
  if (!fs.existsSync(paths.manifesto)) throw new ConfigError(toRelative(paths.manifesto), "Dosya bulunamadı.");
  return fs.readFileSync(paths.manifesto, "utf8");
}

export interface StudioConfig {
  agents: AgentsFile;
  mcp: McpFile;
  manifesto: string;
}

export function loadStudioConfig(): StudioConfig {
  const agents = loadAgentsConfig();
  const mcp = loadMcpConfig();
  // Ajanların izin verilen MCP'leri mcp-config.json'da tanımlı olmalı.
  const known = new Set(Object.keys(mcp.mcpServers));
  const unknown = agents.agents.flatMap((a) => a.allowed_mcps.filter((m) => !known.has(m)).map((m) => `${a.id} → ${m}`));
  if (unknown.length) throw new ConfigError("config/agents.json", `mcp-config.json'da olmayan MCP sunucuları: ${unknown.join(", ")}`);
  return { agents, mcp, manifesto: loadManifesto() };
}
