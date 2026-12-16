/**
 * Başlangıç tohumlama (seed): her sunucu açılışında config/ klasörünü veritabanıyla eşitler.
 * - Varsayılan "owner" çalışma alanı yoksa oluşturur.
 * - agents.json'daki ajanları ekler/günceller (arayüzden eklenmiş "user" ajanlara dokunmaz;
 *   kullanıcının yaptığı is_active / model_id seçimlerini korur).
 * - manifesto.md'yi hafıza Katman 1 olarak memory_docs'a yazar (içerik değiştiyse günceller).
 * İşlem idempotenttir: tekrar tekrar çalıştırmak güvenlidir.
 */
import { createHash } from "node:crypto";
import { eq, and, notInArray, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "../db";
import { loadStudioConfig, type StudioConfig } from "./loader";
import { paths, toRelative } from "../paths";

export interface SeedResult {
  workspaceId: string;
  agentsUpserted: number;
  agentsDeactivated: number;
  manifestoUpdated: boolean;
  config: StudioConfig;
}

const DEFAULT_WORKSPACE = "Ana Stüdyo";

export function seed(db: DB = getDb()): SeedResult {
  const config = loadStudioConfig();
  const now = new Date().toISOString();

  return db.transaction((tx) => {
    // 1) Çalışma alanı
    let ws = tx.select().from(schema.workspaces).where(eq(schema.workspaces.role, "owner")).limit(1).get();
    if (!ws) ws = tx.insert(schema.workspaces).values({ name: DEFAULT_WORKSPACE, role: "owner" }).returning().get();

    // 2) Ajanlar
    const ids = config.agents.agents.map((a) => a.id);
    for (const a of config.agents.agents) {
      const row = {
        id: a.id,
        name: a.name,
        department: a.department,
        roomId: a.room_id ?? a.department,
        roleTitle: a.role_title,
        systemPrompt: a.system_prompt,
        modelTier: a.model_tier,
        allowedMcps: a.allowed_mcps,
        requiresApproval: a.requires_approval,
        avatarConfig: a.avatar_config ?? null,
        source: "config" as const,
        updatedAt: now,
      };
      tx.insert(schema.agents)
        .values({ ...row, modelId: a.model_id ?? null })
        .onConflictDoUpdate({
          target: schema.agents.id,
          // model_id ve is_active kullanıcı tercihidir; JSON'da açıkça model_id verilmişse o kazanır.
          set: a.model_id ? { ...row, modelId: a.model_id } : row,
          // Arayüzden düzenlenmiş (source = "user") ajanlar artık agents.json'dan bağımsızdır; ezilmez.
          setWhere: eq(schema.agents.source, "config"),
        })
        .run();
    }
    // agents.json'dan silinmiş config ajanlarını silmek yerine pasifleştir (geçmiş mesajlar korunur).
    const deactivated = tx
      .update(schema.agents)
      .set({ isActive: false, updatedAt: now })
      .where(and(eq(schema.agents.source, "config"), notInArray(schema.agents.id, ids), eq(schema.agents.isActive, true)))
      .run().changes;

    // 2b) İlk proje (sohbet ve görevler bir projeye bağlıdır)
    const anyProject = tx.select({ id: schema.projects.id }).from(schema.projects).limit(1).get();
    if (!anyProject)
      tx.insert(schema.projects)
        .values({ workspaceId: ws.id, title: "İlk Eser", type: "film", mode: config.agents.default_mode })
        .run();

    // 3) Manifesto (Hafıza Katman 1)
    const hash = createHash("sha256").update(config.manifesto).digest("hex");
    const existing = tx.select().from(schema.memoryDocs).where(eq(schema.memoryDocs.layer, "manifesto")).limit(1).get();
    let manifestoUpdated = false;
    if (!existing) {
      tx.insert(schema.memoryDocs)
        .values({
          workspaceId: ws.id,
          layer: "manifesto",
          title: "Stüdyo Manifestosu",
          sourcePath: toRelative(paths.manifesto),
          mimeType: "text/markdown",
          content: config.manifesto,
          contentHash: hash,
          indexedAt: now,
        })
        .run();
      manifestoUpdated = true;
    } else if (existing.contentHash !== hash) {
      tx.update(schema.memoryDocs)
        .set({ content: config.manifesto, contentHash: hash, indexedAt: now })
        .where(eq(schema.memoryDocs.id, existing.id))
        .run();
      manifestoUpdated = true;
    }

    return { workspaceId: ws.id, agentsUpserted: ids.length, agentsDeactivated: deactivated, manifestoUpdated, config };
  });
}

/** Panelde gösterilecek tablo sayımları. */
export function tableCounts(db: DB = getDb()): Record<string, number> {
  const tables = [
    "workspaces", "projects", "agents", "tasks", "messages",
    "approvals", "taste_feedback", "memory_docs", "showcase_exports",
  ];
  return Object.fromEntries(
    tables.map((t) => [t, db.get<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${t}`))!.n]),
  );
}
