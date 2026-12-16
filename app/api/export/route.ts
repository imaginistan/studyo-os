import { z } from "zod";
import { eq } from "drizzle-orm";
import { body, handle } from "@/lib/studio/http";
import { getDb, schema } from "@/lib/db";
import { EXPORT_KINDS, PROFESSIONS, buildExport, exportCapabilities, recentExports } from "@/lib/export/pro";
import { slug } from "@/lib/export/common";
import { getFocus } from "@/lib/studio/focus";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

/** Mesleğe göre çıktı seçenekleri + bu projenin son çıktıları */
export function GET(req: Request) {
  const projectId = new URL(req.url).searchParams.get("projectId") ?? "";
  return handle(async () => {
    const project = projectId ? getDb().select().from(schema.projects).where(eq(schema.projects.id, projectId)).get() : null;
    return {
      kinds: EXPORT_KINDS,
      professions: PROFESSIONS,
      focus: getFocus(),
      capabilities: await exportCapabilities(),
      recent: project ? recentExports(slug(project.title)) : [],
    };
  });
}

/** Çıktı üret: { projectId, kind, signature, ai } */
export async function POST(req: Request) {
  return handle(async () => {
    const b = z
      .object({ projectId: z.string().min(1), kind: z.string().min(1).max(30), signature: z.boolean().default(true), ai: z.boolean().default(true), lang: z.enum(["tr", "en"]).optional() })
      .parse(await body(req));
    return buildExport(b.projectId, b.kind, { signature: b.signature, ai: b.ai, lang: b.lang });
  }, 201);
}
