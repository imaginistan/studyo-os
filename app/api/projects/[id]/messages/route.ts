import { listMessages, postUserMessage } from "@/lib/studio/service";
import { body, handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => ({ messages: listMessages(id) }));
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => ({ message: postUserMessage(id, (await body(req)) as never) }), 201);
}
