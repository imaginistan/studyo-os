import { z } from "zod";
import { retryTask } from "@/lib/studio/orchestrator";
import { body, handle } from "@/lib/studio/http";

const Retry = z.object({ messageId: z.string().optional() });

/** Teknik Servis kartındaki "Yeniden dene": başarısız görevi aynı brif ile yeniden başlatır. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const { messageId } = Retry.parse(await body(req).catch(() => ({})));
    await retryTask(id, messageId);
    return { ok: true };
  });
}
