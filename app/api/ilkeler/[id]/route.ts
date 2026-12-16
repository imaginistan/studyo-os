import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { deletePrinciple, updatePrinciple } from "@/lib/studio/evolution";

const Patch = z.object({ principle: z.string().trim().max(400).optional(), isActive: z.boolean().optional() });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    try {
      return { principle: updatePrinciple(id, Patch.parse(await body(req))) };
    } catch (e) {
      if (e instanceof z.ZodError) throw e;
      throw new UserError((e as Error).message);
    }
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => (deletePrinciple(id), { ok: true }));
}
