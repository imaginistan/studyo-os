import { z } from "zod";
import { publicPlan, readPlan, requestPlanRun } from "@/lib/studio/production";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const rec = readPlan((await ctx.params).id);
    if (!rec) throw new UserError("Plan bulunamadı.");
    return { plan: publicPlan(rec) };
  });
}

const Input = z.object({ action: z.literal("run") });

/** "Tek tıkla üret": ücretliyse önce Onay Merkezi'ne düşer, ücretsizse hemen başlar. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    Input.parse(await body(req));
    return requestPlanRun((await ctx.params).id);
  }, 202);
}
