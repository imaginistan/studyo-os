import { z } from "zod";
import { createPlanFromBrief, publicPlan } from "@/lib/studio/production";
import { body, handle } from "@/lib/studio/http";

const Input = z.object({ projectId: z.string().min(1), brief: z.string().trim().min(10).max(8000) });

/** Brif → Baş Yönetmen'in kilitli çekim planı (sohbete plan kartı olarak düşer). */
export async function POST(req: Request) {
  return handle(async () => {
    const v = Input.parse(await body(req));
    return { plan: publicPlan(await createPlanFromBrief(v.projectId, v.brief)) };
  }, 201);
}
