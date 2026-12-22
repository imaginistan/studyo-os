/**
 * Stüdyo servis katmanı: API rotaları ve sunucu bileşenleri yalnızca buradan veri okur/yazar.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { bootstrap } from "@/lib/bootstrap";
import { paths, toRelative } from "@/lib/paths";
import { emit } from "./events";
import { handleUserMessage, onApprovalDecision } from "./orchestrator";

export const DEFAULT_AGENT_ID = "director";

export class UserError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function workspaceId(): string {
  const s = bootstrap();
  if (!s.ok) throw new UserError(s.error, 500);
  return s.result.workspaceId;
}

/* ---------------- Projeler ---------------- */

export const ProjectInput = z.object({
  title: z.string().trim().min(1, "Proje adı boş olamaz").max(120),
  type: z.enum(["film", "animation", "documentary", "short_social", "magazine"]),
  mode: z.enum(["AUTEUR", "YAYIN"]).default("AUTEUR"),
});

export function listProjects() {
  return getDb().select().from(schema.projects).orderBy(desc(schema.projects.createdAt)).all();
}

export function createProject(input: z.input<typeof ProjectInput>) {
  const data = ProjectInput.parse(input);
  const row = getDb().insert(schema.projects).values({ ...data, workspaceId: workspaceId() }).returning().get();
  emit({ type: "projects_changed" });
  return row;
}

export const ProjectPatch = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  mode: z.enum(["AUTEUR", "YAYIN"]).optional(),
  status: z.string().max(40).optional(),
});

export function updateProject(id: string, patch: z.input<typeof ProjectPatch>) {
  const data = ProjectPatch.parse(patch);
  const row = getDb().update(schema.projects).set(data).where(eq(schema.projects.id, id)).returning().get();
  if (!row) throw new UserError("Proje bulunamadı", 404);
  emit({ type: "projects_changed" });
  return row;
}

/* ---------------- Ajanlar ---------------- */

export function listAgents() {
  return getDb().select().from(schema.agents).orderBy(asc(schema.agents.department), asc(schema.agents.name)).all();
}

export function getAgent(id: string) {
  return getDb().select().from(schema.agents).where(eq(schema.agents.id, id)).get();
}

const AgentFields = {
  name: z.string().trim().min(1, "Ajan adı boş olamaz").max(80),
  department: z.string().trim().min(1),
  roleTitle: z.string().trim().min(1, "Rol unvanı boş olamaz").max(160),
  systemPrompt: z.string().trim().min(10, "Sistem promptu en az 10 karakter olmalı"),
  modelTier: z.enum(["tier_auteur", "tier_balanced", "tier_fast"]),
  modelId: z.string().trim().max(200).nullable().optional(),
  allowedMcps: z.array(z.string()).default([]),
  requiresApproval: z.boolean().default(false),
  isActive: z.boolean().default(true),
};

export const AgentCreate = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{2,40}$/, "Kısa ad yalnızca küçük harf, rakam ve _ içerebilir (2-40 karakter)"),
  ...AgentFields,
});
export const AgentPatch = z.object(AgentFields).partial();

function checkRefs(department?: string, mcps?: string[]) {
  const s = bootstrap();
  if (!s.ok) return;
  if (department && !s.result.config.agents.departments.some((d) => d.id === department))
    throw new UserError(`Bilinmeyen oda: ${department}`);
  const known = Object.keys(s.result.config.mcp.mcpServers);
  const bad = (mcps ?? []).filter((m) => !known.includes(m));
  if (bad.length) throw new UserError(`Tanımsız MCP aracı: ${bad.join(", ")}`);
}

export function createAgent(input: z.input<typeof AgentCreate>) {
  const data = AgentCreate.parse(input);
  checkRefs(data.department, data.allowedMcps);
  if (getAgent(data.id)) throw new UserError(`"@${data.id}" kısa adı zaten kullanılıyor`);
  const row = getDb()
    .insert(schema.agents)
    .values({ ...data, modelId: data.modelId || null, roomId: data.department, source: "user", updatedAt: new Date().toISOString() })
    .returning()
    .get();
  emit({ type: "agents_changed" });
  return row;
}

export function updateAgent(id: string, patch: z.input<typeof AgentPatch>) {
  const data = AgentPatch.parse(patch);
  checkRefs(data.department, data.allowedMcps);
  const row = getDb()
    .update(schema.agents)
    .set({
      ...data,
      ...(data.department ? { roomId: data.department } : {}),
      ...(data.modelId !== undefined ? { modelId: data.modelId || null } : {}),
      // Arayüzden düzenlenen ajan agents.json senkronundan ayrılır; düzenlemeler korunur.
      source: "user",
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.agents.id, id))
    .returning()
    .get();
  if (!row) throw new UserError("Ajan bulunamadı", 404);
  emit({ type: "agents_changed" });
  return row;
}

/* ---------------- Mesajlar ---------------- */

export function listMessages(projectId: string, limit = 200) {
  return getDb()
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.projectId, projectId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit)
    .all()
    .reverse();
}

/** Mesajdaki ilk geçerli @kısa_ad etiketini bulur. */
export function findMention(content: string, agentIds: Set<string>): string | null {
  for (const m of content.matchAll(/@([a-z0-9_]+)/g)) if (agentIds.has(m[1])) return m[1];
  return null;
}

export const MessageInput = z.object({
  content: z.string().trim().min(1, "Boş mesaj gönderilemez").max(20_000),
  targetAgentId: z.string().optional(),
});

export function postUserMessage(projectId: string, input: z.input<typeof MessageInput>) {
  const data = MessageInput.parse(input);
  const db = getDb();
  if (!db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, projectId)).get())
    throw new UserError("Proje bulunamadı", 404);

  const active = new Set(
    db.select({ id: schema.agents.id }).from(schema.agents).where(eq(schema.agents.isActive, true)).all().map((a) => a.id),
  );
  // Öncelik: metindeki @etiket → seçili ajan (masaya tıklama) → Baş Yönetmen
  const target =
    findMention(data.content, active) ??
    (data.targetAgentId && active.has(data.targetAgentId) ? data.targetAgentId : null) ??
    DEFAULT_AGENT_ID;

  const msg = db
    .insert(schema.messages)
    .values({ projectId, senderType: "user", senderId: "owner", targetAgentId: target, content: data.content })
    .returning()
    .get();
  emit({ type: "message", projectId, message: msg });
  handleUserMessage(projectId, target, data.content);
  return msg;
}

/* ---------------- Onay Merkezi ---------------- */

export function listApprovals(status?: "pending" | "approved" | "revision_requested" | "rejected") {
  const db = getDb();
  const q = db
    .select({
      approval: schema.approvals,
      agentName: schema.agents.name,
      taskTitle: schema.tasks.title,
      projectId: schema.tasks.projectId,
    })
    .from(schema.approvals)
    .leftJoin(schema.agents, eq(schema.approvals.agentId, schema.agents.id))
    .leftJoin(schema.tasks, eq(schema.approvals.taskId, schema.tasks.id));
  return (status ? q.where(eq(schema.approvals.status, status)) : q).orderBy(desc(schema.approvals.createdAt)).all();
}

export const ApprovalDecision = z.object({
  status: z.enum(["approved", "revision_requested", "rejected"]),
  feedback: z.string().trim().max(5000).optional(),
  /** Kurucunun kendi eliyle düzelttiği metin (yalnızca onayda): ana taslak olur, Evrim Hafızası farktan öğrenir */
  editedContent: z.string().trim().max(60000).optional(),
});

export function decideApproval(id: string, input: z.input<typeof ApprovalDecision>) {
  const data = ApprovalDecision.parse(input);
  if (data.status !== "approved" && !data.feedback)
    throw new UserError("Revize veya red için kısa bir gerekçe yaz; Zevk Motoru bundan öğrenecek.");
  const prev = getDb().select().from(schema.approvals).where(eq(schema.approvals.id, id)).get();
  const edited = data.status === "approved" && data.editedContent && data.editedContent !== prev?.summary?.trim() ? data.editedContent : undefined;
  const row = getDb()
    .update(schema.approvals)
    .set({
      status: data.status,
      userFeedback: data.feedback ?? null,
      ...(edited ? { payloadJson: { ...((prev?.payloadJson as Record<string, unknown>) ?? {}), editedContent: edited } } : {}),
    })
    .where(and(eq(schema.approvals.id, id), eq(schema.approvals.status, "pending")))
    .returning()
    .get();
  if (!row) throw new UserError("Onay bulunamadı ya da zaten karara bağlanmış", 404);
  emit({ type: "approvals_changed" });
  // Zevk Motoru + revizyon / mühür / Yapımcı akışı arka planda yürür.
  onApprovalDecision(row).catch((e) => console.error("[Stüdyo OS] Karar işlenemedi:", e));
  return row;
}

/* ---------------- Kütüphane (Hafıza Katman 3) ---------------- */

const ALLOWED = new Map([
  [".md", "text/markdown"],
  [".markdown", "text/markdown"],
  [".txt", "text/plain"],
  [".pdf", "application/pdf"],
]);
const MAX_BYTES = 25 * 1024 * 1024;

export function listLibrary(agentId?: string) {
  const db = getDb();
  const cols = {
    id: schema.memoryDocs.id,
    title: schema.memoryDocs.title,
    sourcePath: schema.memoryDocs.sourcePath,
    mimeType: schema.memoryDocs.mimeType,
    agentId: schema.memoryDocs.agentId,
    indexedAt: schema.memoryDocs.indexedAt,
    createdAt: schema.memoryDocs.createdAt,
  };
  const base = eq(schema.memoryDocs.layer, "library");
  return db
    .select(cols)
    .from(schema.memoryDocs)
    .where(agentId ? and(base, eq(schema.memoryDocs.agentId, agentId)) : base)
    .orderBy(desc(schema.memoryDocs.createdAt))
    .all();
}

export async function addLibraryFile(file: File, agentId?: string | null) {
  const ext = path.extname(file.name).toLowerCase();
  const mime = ALLOWED.get(ext);
  if (!mime) throw new UserError(`"${file.name}" desteklenmiyor. PDF, Markdown veya TXT yükleyebilirsin.`);
  if (file.size > MAX_BYTES) throw new UserError(`"${file.name}" 25 MB sınırını aşıyor.`);
  if (agentId && !getAgent(agentId)) throw new UserError("Ajan bulunamadı", 404);

  const buf = Buffer.from(await file.arrayBuffer());
  const hash = createHash("sha256").update(buf).digest("hex");
  const safe = path.basename(file.name, ext).normalize("NFC").replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(0, 80) || "belge";
  const dir = agentId ? path.join(paths.library, agentId) : paths.library;
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `${safe}-${hash.slice(0, 8)}${ext}`);
  fs.writeFileSync(target, buf);

  const isText = mime !== "application/pdf";
  const row = getDb()
    .insert(schema.memoryDocs)
    .values({
      workspaceId: workspaceId(),
      agentId: agentId || null,
      layer: "library",
      title: file.name,
      sourcePath: toRelative(target),
      mimeType: mime,
      content: isText ? buf.toString("utf8") : null, // PDF metni Faz 3'te RAG indeksiyle çıkarılacak
      contentHash: hash,
      indexedAt: null,
    })
    .returning({ id: schema.memoryDocs.id, title: schema.memoryDocs.title, sourcePath: schema.memoryDocs.sourcePath })
    .get();
  return row;
}
