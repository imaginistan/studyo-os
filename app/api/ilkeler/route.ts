/** Evrim Hafızası: bir ajanın kurucudan öğrendiği ilkeler (listele, elle ekle, sıfırla). */
import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { addPrinciple, agentMemoryFile, listPrinciples, principleCounts, resetPrinciples } from "@/lib/studio/evolution";
import { toRelative } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const agentId = new URL(req.url).searchParams.get("agentId");
  return handle(() =>
    agentId ? { principles: listPrinciples(agentId), file: toRelative(agentMemoryFile(agentId)) } : { counts: principleCounts() },
  );
}

const Add = z.object({ agentId: z.string().min(1), principle: z.string().trim().min(8, "İlke en az bir anlamlı cümle olmalı.").max(400) });

export async function POST(req: Request) {
  return handle(async () => {
    const v = Add.parse(await body(req));
    const p = addPrinciple({ agentId: v.agentId, principle: v.principle, source: "manual" });
    if (!p) throw new UserError("İlke kaydedilemedi.");
    return { principle: p };
  }, 201);
}

export async function DELETE(req: Request) {
  const agentId = new URL(req.url).searchParams.get("agentId");
  return handle(() => {
    if (!agentId) throw new UserError("Hangi ajanın hafızası sıfırlanacak?");
    return { removed: resetPrinciples(agentId) };
  });
}
