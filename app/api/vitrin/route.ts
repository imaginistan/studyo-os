import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { createShowcase, listShowcases } from "@/lib/studio/showcase";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const projectId = new URL(req.url).searchParams.get("projectId") ?? "";
  return handle(async () => ({ exports: listShowcases(projectId) }));
}

/** Vitrin Paketi Oluştur */
export async function POST(req: Request) {
  return handle(async () => createShowcase(z.object({ projectId: z.string().min(1) }).parse(await body(req)).projectId), 201);
}
