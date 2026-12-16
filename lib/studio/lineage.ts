/**
 * Yaratım Şeceresi (creation_lineage): bir eserin nasıl dönüşerek olgunlaştığının sessiz günlüğü.
 * Tohum fikir → tez → elenen klişeler → masaya sürülen kısıt kartı → sentez → mutasyon kararı → düzeltme → mühür.
 * Kayıt hiçbir zaman akışı durdurmaz: hata olursa sessizce geçilir.
 */
import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export type LineageKind = (typeof schema.creationLineage.$inferInsert)["kind"];
export type LineageRow = typeof schema.creationLineage.$inferSelect;

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+\n/g, "\n").trim();
  return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t;
};

export function recordLineage(v: {
  projectId: string;
  taskId?: string | null;
  agentId?: string | null;
  kind: LineageKind;
  title?: string | null;
  content: string;
  meta?: Record<string, unknown>;
}): void {
  try {
    if (!v.content?.trim()) return;
    getDb()
      .insert(schema.creationLineage)
      .values({
        projectId: v.projectId,
        taskId: v.taskId ?? null,
        agentId: v.agentId ?? null,
        kind: v.kind,
        title: v.title ?? null,
        content: clip(v.content, 4000),
        metaJson: v.meta ?? null,
      })
      .run();
  } catch (e) {
    console.warn("[Stüdyo OS] Şecere kaydı atlandı:", (e as Error).message);
  }
}

export function listLineage(projectId: string, taskId?: string | null): LineageRow[] {
  try {
    return getDb()
      .select()
      .from(schema.creationLineage)
      .where(taskId ? and(eq(schema.creationLineage.projectId, projectId), eq(schema.creationLineage.taskId, taskId)) : eq(schema.creationLineage.projectId, projectId))
      .orderBy(asc(schema.creationLineage.createdAt))
      .all();
  } catch {
    return [];
  }
}

/** Antitez metninden "Klişe denetimi" maddelerini ve "Tek soru"yu çıkarır. */
export function parseAntithesis(text: string): { cliches: string[]; question: string | null } {
  const sec = (name: RegExp) => {
    const m = new RegExp(`^#{1,4}\\s*${name.source}[^\\n]*\\n([\\s\\S]*?)(?=^#{1,4}\\s|$(?![\\s\\S]))`, "im").exec(text);
    return m?.[1]?.trim() ?? "";
  };
  const cl = sec(/Kli[şs]e/);
  const cliches = cl
    .split("\n")
    .filter((l) => /^\s*[-*•]\s+/.test(l))
    .map((l) => l.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean)
    .slice(0, 6);
  const q = sec(/Tek soru/);
  return { cliches: cliches.length ? cliches : cl ? [clip(cl, 400)] : [], question: q ? clip(q.replace(/\n+/g, " "), 400) : null };
}
