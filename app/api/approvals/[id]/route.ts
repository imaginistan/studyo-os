import { decideApproval } from "@/lib/studio/service";
import { body, handle } from "@/lib/studio/http";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => ({ approval: decideApproval(id, (await body(req)) as never) }));
}
