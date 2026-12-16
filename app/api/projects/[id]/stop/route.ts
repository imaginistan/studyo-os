import { z } from "zod";
import { stopProject } from "@/lib/studio/orchestrator";
import { body, handle } from "@/lib/studio/http";

const Input = z.object({ reset: z.boolean().optional() });

/** Durdur: projedeki süren yanıtları ve plan üretimini keser. reset: takılı masaları ve yarım mesajları da temizler. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const raw = await body(req).catch(() => ({}));
    const v = Input.parse(raw && typeof raw === "object" ? raw : {});
    return stopProject((await ctx.params).id, { reset: v.reset });
  });
}
