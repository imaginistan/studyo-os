/**
 * Atölye Kiti (.studyo): ajan kadrosu, skill'ler, manifesto ve tema tek dosyada.
 * Bir .studyo aslında bir ZIP'tir:
 *   kit.json        → sürüm, ad, tarih, odak, sayılar
 *   agents.json     → config/agents.json ile aynı biçim (departmanlar + ajanlar, şu anki kadro)
 *   skills/*.md     → skill dosyaları
 *   manifesto.md    → stüdyo manifestosu
 *   tema.json       → etkin temanın kimliği ve paleti
 * İçe aktarma: yeni ajanlar eklenir, aynı kısa adlı ajanlar güncellenir, kitte olmayanlara dokunulmaz.
 * Her içe aktarmadan önce mevcut atölyenin yedeği data/exports/kitler/ içine otomatik alınır.
 * API anahtarları ve .env.local asla kite girmez.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { paths } from "@/lib/paths";
import { bootstrap } from "@/lib/bootstrap";
import { listSkills, saveSkill, skillName } from "@/lib/studio/skills";
import { UserError } from "@/lib/studio/service";
import { emit } from "@/lib/studio/events";
import { getFocus } from "@/lib/studio/focus";
import { writeEnvLocal } from "@/lib/llm/settings";
import { getTheme, themes } from "@/theme";
import { createZip, readZip } from "./zip";

export const KIT_DIR = path.join(paths.exports, "kitler");
const KIT_VERSION = 1;

const KitAgent = z.object({
  id: z.string().regex(/^[a-z0-9_]{2,40}$/),
  name: z.string().trim().min(1).max(80),
  department: z.string().min(1).max(40),
  role_title: z.string().trim().min(1).max(160),
  model_tier: z.enum(["tier_auteur", "tier_balanced", "tier_fast"]).default("tier_balanced"),
  model_id: z.string().max(200).nullable().optional(),
  requires_approval: z.boolean().default(false),
  allowed_mcps: z.array(z.string().max(60)).max(30).default([]),
  system_prompt: z.string().min(10).max(40_000),
  is_active: z.boolean().default(true),
});
const KitAgents = z.object({
  departments: z.array(z.object({ id: z.string(), name: z.string(), floor: z.number().optional() })).default([]),
  agents: z.array(KitAgent).max(400),
});
const KitMeta = z.object({
  studyo_kit: z.number().int().min(1).max(KIT_VERSION),
  ad: z.string().max(120).default("Atölye Kiti"),
  olusturuldu: z.string().optional(),
  odak: z.string().nullable().optional(),
  tema: z.string().max(40).optional(),
});

function stamp() {
  return new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
}

/** Şu anki atölyeyi .studyo arşivi olarak döner */
export function exportKit(name = "Atölye Kiti"): { file: string; data: Buffer; counts: { agents: number; skills: number } } {
  const db = getDb();
  const s = bootstrap();
  const departments = s.ok ? s.result.config.agents.departments : [];
  const agents = db.select().from(schema.agents).all();
  const skills = listSkills();
  let manifesto = "";
  try {
    manifesto = fs.readFileSync(paths.manifesto, "utf8");
  } catch {}
  let principles = "";
  try {
    principles = fs.readFileSync(paths.principles, "utf8");
  } catch {}
  const theme = getTheme(process.env.STUDYO_THEME);
  const meta = {
    studyo_kit: KIT_VERSION,
    ad: name,
    olusturuldu: new Date().toISOString(),
    odak: getFocus(),
    tema: theme.id,
    sayilar: { ajan: agents.length, skill: skills.length, manifesto: !!manifesto },
    not: "Stüdyo OS Atölye Kiti. Ajan Stüdyosu → Atölye Kiti Yükle ile kurulur. API anahtarı içermez.",
  };
  const agentsJson = {
    departments,
    agents: agents.map((a) => ({
      id: a.id,
      name: a.name,
      department: a.department,
      role_title: a.roleTitle,
      model_tier: a.modelTier,
      model_id: a.modelId,
      requires_approval: a.requiresApproval,
      allowed_mcps: a.allowedMcps,
      system_prompt: a.systemPrompt,
      is_active: a.isActive,
    })),
  };
  const data = createZip([
    { name: "kit.json", data: Buffer.from(JSON.stringify(meta, null, 2)) },
    { name: "agents.json", data: Buffer.from(JSON.stringify(agentsJson, null, 2)) },
    ...(manifesto ? [{ name: "manifesto.md", data: Buffer.from(manifesto) }] : []),
    ...(principles ? [{ name: "ilkeler.md", data: Buffer.from(principles) }] : []),
    { name: "tema.json", data: Buffer.from(JSON.stringify({ id: theme.id, ad: theme.name, palet: theme.ui, departmanlar: theme.departments }, null, 2)) },
    ...skills.map((sk) => ({ name: `skills/${sk.name}.md`, data: Buffer.from(sk.raw) })),
  ]);
  return { file: `atolye-kiti-${stamp()}.studyo`, data, counts: { agents: agents.length, skills: skills.length } };
}

export interface KitPlan {
  ad: string;
  olusturuldu?: string;
  newAgents: string[];
  updatedAgents: string[];
  skippedAgents: { id: string; reason: string }[];
  newSkills: string[];
  updatedSkills: string[];
  manifesto: "yok" | "aynı" | "değişecek";
  theme: { id: string; known: boolean; changes: boolean } | null;
  warnings: string[];
}

interface Parsed {
  meta: z.infer<typeof KitMeta>;
  agents: z.infer<typeof KitAgent>[];
  skills: { name: string; raw: string }[];
  manifesto: string | null;
  principles: string | null;
  theme: string | null;
}

function parseKit(buf: Buffer): Parsed {
  if (buf.length > 25 * 1024 * 1024) throw new UserError("Kit dosyası çok büyük (en fazla 25 MB).");
  let files;
  try {
    files = readZip(buf, 1500, 40 * 1024 * 1024);
  } catch (e) {
    throw new UserError(`Bu bir .studyo atölye kiti değil ya da dosya bozuk: ${(e as Error).message}`);
  }
  // Kit bir klasörle sıkıştırılmışsa ortak öneki at
  const roots = new Set(files.map((f) => f.name.split("/")[0]));
  const prefix = !files.some((f) => f.name === "kit.json") && roots.size === 1 ? `${[...roots][0]}/` : "";
  const get = (n: string) => files.find((f) => f.name === prefix + n)?.data.toString("utf8") ?? null;
  const metaRaw = get("kit.json");
  if (!metaRaw) throw new UserError("kit.json bulunamadı: bu dosya bir Stüdyo OS atölye kiti değil.");
  let meta, agents;
  try {
    meta = KitMeta.parse(JSON.parse(metaRaw));
  } catch {
    throw new UserError("kit.json okunamadı ya da bu Stüdyo OS sürümüyle uyumsuz.");
  }
  const agentsRaw = get("agents.json");
  try {
    agents = agentsRaw ? KitAgents.parse(JSON.parse(agentsRaw)).agents : [];
  } catch (e) {
    const issue = (e as z.ZodError).issues?.[0];
    throw new UserError(`agents.json geçersiz${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}.`);
  }
  const skills = files
    .filter((f) => f.name.startsWith(prefix + "skills/") && f.name.endsWith(".md"))
    .map((f) => ({ name: skillName(path.basename(f.name)), raw: f.data.toString("utf8") }))
    .filter((s) => /^[a-z0-9][a-z0-9-]{1,60}$/.test(s.name) && s.raw.length <= 60_000);
  let theme: string | null = null;
  try {
    const t = get("tema.json");
    theme = t ? String(JSON.parse(t).id ?? "") || null : meta.tema ?? null;
  } catch {}
  const manifesto = get("manifesto.md");
  const principles = get("ilkeler.md");
  return {
    meta,
    agents,
    skills,
    manifesto: manifesto && manifesto.length < 200_000 ? manifesto : null,
    principles: principles && principles.length < 200_000 ? principles : null,
    theme,
  };
}

function plan(p: Parsed): KitPlan {
  const db = getDb();
  const s = bootstrap();
  const depts = new Set((s.ok ? s.result.config.agents.departments : []).map((d) => d.id));
  const mcps = new Set(s.ok ? Object.keys(s.result.config.mcp.mcpServers) : []);
  const existing = new Map(db.select().from(schema.agents).all().map((a) => [a.id, a]));
  const skills = new Map(listSkills().map((k) => [k.name, k.raw]));
  const out: KitPlan = {
    ad: p.meta.ad,
    olusturuldu: p.meta.olusturuldu,
    newAgents: [],
    updatedAgents: [],
    skippedAgents: [],
    newSkills: [],
    updatedSkills: [],
    manifesto: "yok",
    theme: null,
    warnings: [],
  };
  for (const a of p.agents) {
    if (!depts.has(a.department)) {
      out.skippedAgents.push({ id: a.id, reason: `bu atölyede "${a.department}" odası yok` });
      continue;
    }
    const cur = existing.get(a.id);
    if (!cur) out.newAgents.push(a.id);
    else if (
      cur.name !== a.name ||
      cur.department !== a.department ||
      cur.roleTitle !== a.role_title ||
      cur.systemPrompt !== a.system_prompt ||
      cur.modelTier !== a.model_tier ||
      (cur.modelId ?? null) !== (a.model_id ?? null) ||
      cur.requiresApproval !== a.requires_approval ||
      cur.isActive !== a.is_active ||
      JSON.stringify([...cur.allowedMcps].sort()) !== JSON.stringify(a.allowed_mcps.filter((m) => mcps.has(m)).sort())
    )
      out.updatedAgents.push(a.id);
    const missing = a.allowed_mcps.filter((m) => !mcps.has(m));
    if (missing.length) out.warnings.push(`@${a.id}: tanımsız MCP aracı atlanacak (${missing.join(", ")})`);
  }
  for (const sk of p.skills) {
    const cur = skills.get(sk.name);
    if (cur === undefined) out.newSkills.push(sk.name);
    else if (cur.replace(/\r\n/g, "\n") !== sk.raw.replace(/\r\n/g, "\n")) out.updatedSkills.push(sk.name);
  }
  if (p.manifesto) {
    let cur = "";
    try {
      cur = fs.readFileSync(paths.manifesto, "utf8");
    } catch {}
    out.manifesto = cur.trim() === p.manifesto.trim() ? "aynı" : "değişecek";
  }
  if (p.theme) {
    const known = !!themes[p.theme];
    out.theme = { id: p.theme, known, changes: known && getTheme(process.env.STUDYO_THEME).id !== p.theme };
    if (!known) out.warnings.push(`"${p.theme}" teması bu kurulumda yok; mevcut tema korunacak.`);
  }
  return out;
}

/** Kiti inceler; hiçbir şey değiştirmez */
export function previewKit(buf: Buffer): KitPlan {
  return plan(parseKit(buf));
}

/** Kiti kurar (önce otomatik yedek alır) */
export function installKit(buf: Buffer): KitPlan & { backup: string } {
  const p = parseKit(buf);
  const pl = plan(p);
  // 1) Yedek
  fs.mkdirSync(KIT_DIR, { recursive: true });
  const bk = exportKit("Otomatik yedek (kit yüklemeden önce)");
  const backup = path.join(KIT_DIR, `yedek-${bk.file}`);
  fs.writeFileSync(backup, bk.data);

  const db = getDb();
  const s = bootstrap();
  const mcps = new Set(s.ok ? Object.keys(s.result.config.mcp.mcpServers) : []);
  const skip = new Set(pl.skippedAgents.map((x) => x.id));
  const now = new Date().toISOString();
  db.transaction((tx) => {
    for (const a of p.agents) {
      if (skip.has(a.id)) continue;
      const values = {
        name: a.name,
        department: a.department,
        roomId: a.department,
        roleTitle: a.role_title,
        systemPrompt: a.system_prompt,
        modelTier: a.model_tier,
        modelId: a.model_id || null,
        allowedMcps: a.allowed_mcps.filter((m) => mcps.has(m)),
        requiresApproval: a.requires_approval,
        isActive: a.is_active,
        // Kitten gelen ajan arayüzden düzenlenmiş sayılır: agents.json senkronu onu ezmez
        source: "user" as const,
        updatedAt: now,
      };
      if (pl.newAgents.includes(a.id)) tx.insert(schema.agents).values({ id: a.id, ...values }).run();
      else if (pl.updatedAgents.includes(a.id)) tx.update(schema.agents).set(values).where(eq(schema.agents.id, a.id)).run();
    }
  });
  // 2) Skill'ler
  for (const sk of p.skills) if (pl.newSkills.includes(sk.name) || pl.updatedSkills.includes(sk.name)) saveSkill(sk.name, sk.raw);
  // 3) Manifesto
  if (p.manifesto && pl.manifesto === "değişecek") fs.writeFileSync(paths.manifesto, p.manifesto.replace(/\r\n/g, "\n"));
  if (p.principles) fs.writeFileSync(paths.principles, p.principles.replace(/\r\n/g, "\n"));
  // 4) Tema (yeniden başlatınca tam uygulanır)
  if (pl.theme?.changes) writeEnvLocal({ STUDYO_THEME: pl.theme.id });
  emit({ type: "agents_changed" });
  return { ...pl, backup: path.relative(paths.exports, backup).split(path.sep).join("/") };
}
