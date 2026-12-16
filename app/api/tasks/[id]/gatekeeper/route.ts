import { z } from "zod";
import { gatekeeperChoice } from "@/lib/studio/orchestrator";
import { UserError } from "@/lib/studio/service";
import { body, handle } from "@/lib/studio/http";

const Choice = z.object({ choice: z.enum(["lock", "continue"]) });

/** Yapımcı kararı: "Kilitleyip Geç" (lock) ya da "Derinleşmeye Devam Et" (continue). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const { choice } = Choice.parse(await body(req));
    try {
      return await gatekeeperChoice(id, choice);
    } catch (e) {
      throw new UserError((e as Error).message, 409);
    }
  });
}
