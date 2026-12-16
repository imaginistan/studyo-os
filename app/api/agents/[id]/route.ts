import { updateAgent } from "@/lib/studio/service";
import { body, handle } from "@/lib/studio/http";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => ({ agent: updateAgent(id, (await body(req)) as never) }));
}
