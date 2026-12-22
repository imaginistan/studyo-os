import { deskAction, deskView } from "@/lib/documentary/desk";
import { body, handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ projectId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { projectId } = await ctx.params;
  return handle(() => deskView(projectId));
}

/** Masadaki her karar tek uçtan geçer; kapılar burada, sunucuda denetlenir. */
export async function POST(req: Request, ctx: Ctx) {
  const { projectId } = await ctx.params;
  return handle(async () => deskAction(projectId, await body(req)));
}
