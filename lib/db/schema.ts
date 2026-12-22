/**
 * Stüdyo OS — SQLite şeması (Drizzle ORM)
 * Tek dosya: ./data/studyo.db  (USB ile taşınabilir)
 *
 * Kurallar:
 * - Kimlikler metindir (UUID veya agents.json'daki sabit id).
 * - Tarihler ISO-8601 metin olarak saklanır (taşınabilir ve okunabilir).
 * - Dosya yolları her zaman proje köküne GÖRELİ saklanır (ör. "data/library/not.md"),
 *   böylece klasör başka bir bilgisayara/USB'ye taşındığında kırılmaz.
 */
import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);

/** Çalışma alanları — ilk gün tek kullanıcı (owner); ileride kolektif/misafir sanatçı. */
export const workspaces = sqliteTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  role: text("role", { enum: ["owner", "collaborator", "guest"] }).notNull().default("owner"),
  /** İlk karşılamada seçilen meslek / üretim odağı (director, journalist, producer, publisher, serbest); null = henüz seçilmedi */
  focus: text("focus"),
  createdAt: createdAt(),
});

export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    type: text("type", { enum: ["film", "animation", "documentary", "short_social", "magazine"] }).notNull(),
    mode: text("mode", { enum: ["AUTEUR", "YAYIN"] }).notNull().default("AUTEUR"),
    status: text("status").notNull().default("active"),
    createdAt: createdAt(),
  },
  (t) => [index("projects_workspace_idx").on(t.workspaceId)],
);

export const agents = sqliteTable("agents", {
  id: text("id").primaryKey(), // agents.json'daki sabit id (ör. "director")
  name: text("name").notNull(),
  department: text("department").notNull(),
  roomId: text("room_id").notNull(),
  roleTitle: text("role_title").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  modelTier: text("model_tier", { enum: ["tier_auteur", "tier_balanced", "tier_fast"] }).notNull(),
  modelId: text("model_id"), // null => tier'a göre otomatik seçim
  allowedMcps: text("allowed_mcps", { mode: "json" }).$type<string[]>().notNull().default([]),
  requiresApproval: integer("requires_approval", { mode: "boolean" }).notNull().default(false),
  avatarConfig: text("avatar_config", { mode: "json" }).$type<Record<string, unknown>>(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  /** "config" = agents.json'dan gelir; "user" = arayüzden eklenmiş (seed ezmez). */
  source: text("source", { enum: ["config", "user"] }).notNull().default("config"),
  updatedAt: text("updated_at"),
});

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    assignedAgentId: text("assigned_agent_id").references(() => agents.id, { onDelete: "set null" }),
    parentTaskId: text("parent_task_id"),
    title: text("title").notNull(),
    status: text("status", { enum: ["idle", "thinking", "working", "waiting_approval", "done", "failed"] })
      .notNull()
      .default("idle"),
    revisionCount: integer("revision_count").notNull().default(0),
    outputJson: text("output_json", { mode: "json" }),
    createdAt: createdAt(),
  },
  (t) => [index("tasks_project_idx").on(t.projectId), index("tasks_parent_idx").on(t.parentTaskId)],
);

export const messages = sqliteTable(
  "messages",
  {
    id: id(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    senderType: text("sender_type", { enum: ["user", "agent", "system"] }).notNull(),
    senderId: text("sender_id"),
    targetAgentId: text("target_agent_id"),
    content: text("content").notNull(),
    attachmentsJson: text("attachments_json", { mode: "json" }),
    createdAt: createdAt(),
  },
  (t) => [index("messages_project_idx").on(t.projectId, t.createdAt)],
);

export const approvals = sqliteTable(
  "approvals",
  {
    id: id(),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    agentId: text("agent_id").references(() => agents.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    summary: text("summary"),
    payloadJson: text("payload_json", { mode: "json" }),
    status: text("status", { enum: ["pending", "approved", "revision_requested", "rejected"] })
      .notNull()
      .default("pending"),
    userFeedback: text("user_feedback"),
    createdAt: createdAt(),
  },
  (t) => [index("approvals_status_idx").on(t.status)],
);

export const tasteFeedback = sqliteTable("taste_feedback", {
  id: id(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
  mediaType: text("media_type", { enum: ["text", "image", "video", "audio"] }).notNull(),
  prompt: text("prompt"),
  chosenRef: text("chosen_ref"),
  rejectedRefsJson: text("rejected_refs_json", { mode: "json" }).$type<string[]>(),
  notes: text("notes"),
  createdAt: createdAt(),
});

/** 3 katmanlı hafıza belgeleri: manifesto (1), dersler (2), kütüphane/RAG (3). */
export const memoryDocs = sqliteTable(
  "memory_docs",
  {
    id: id(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    /** Belge belirli bir ajanı "eğitmek" için yüklendiyse o ajan; null = tüm stüdyo */
    agentId: text("agent_id").references(() => agents.id, { onDelete: "set null" }),
    layer: text("layer", { enum: ["manifesto", "lessons", "library"] }).notNull(),
    title: text("title").notNull(),
    sourcePath: text("source_path"), // proje köküne göreli yol
    mimeType: text("mime_type"),
    content: text("content"),
    contentHash: text("content_hash"),
    indexedAt: text("indexed_at"),
    createdAt: createdAt(),
  },
  (t) => [index("memory_docs_layer_idx").on(t.layer), index("memory_docs_agent_idx").on(t.agentId)],
);

/**
 * Evrim Hafızası (Usta-Çırak Döngüsü): kurucunun onay, düzeltme, red ve mutasyon seçimlerinden
 * her ajan için çıkarılan tek cümlelik somut estetik ilkeler. Aynı içerik data/memory/agents/<id>.md'de de durur.
 */
export const agentPrinciples = sqliteTable(
  "agent_principles",
  {
    id: id(),
    agentId: text("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
    principle: text("principle").notNull(),
    source: text("source", { enum: ["approved", "edited", "revision", "rejected", "mutation", "reader", "manual"] }).notNull().default("manual"),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    taskTitle: text("task_title"),
    /** Kısa kanıt: geri bildirim notu ya da seçilen mutasyon */
    evidence: text("evidence"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: text("updated_at"),
  },
  (t) => [index("agent_principles_agent_idx").on(t.agentId)],
);

/** Yaratım Şeceresi: bir eserin tohumdan mühre nasıl dönüştüğünün sessiz günlüğü */
export const creationLineage = sqliteTable(
  "creation_lineage",
  {
    id: id(),
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "set null" }),
    agentId: text("agent_id"),
    kind: text("kind", {
      enum: ["seed", "thesis", "cliche", "constraint", "question", "synthesis", "mutation", "edit", "revision", "rejected", "sealed", "reader_note"],
    }).notNull(),
    title: text("title"),
    content: text("content").notNull(),
    metaJson: text("meta_json", { mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("creation_lineage_project_idx").on(t.projectId, t.createdAt)],
);

/**
 * Belgesel Masası: bir belgesel projesinin 9 adımlık hattı, iddia tablosu, röportaj/arşiv kayıtları ve kurgu listesi.
 * Biçimi lib/documentary/types.ts içindeki DeskState'tir; kapılar her okumada yeniden hesaplanır.
 */
export const documentaries = sqliteTable("documentaries", {
  projectId: text("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  stateJson: text("state_json", { mode: "json" }).notNull(),
  updatedAt: text("updated_at").notNull().$defaultFn(() => new Date().toISOString()).$onUpdateFn(() => new Date().toISOString()),
});

export const showcaseExports = sqliteTable("showcase_exports", {
  id: id(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  publicManifestJson: text("public_manifest_json", { mode: "json" }),
  makingOfLog: text("making_of_log"),
  awardScore: integer("award_score"),
  exportPath: text("export_path"), // data/exports/... (göreli)
  exportedAt: createdAt(),
});
