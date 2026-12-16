import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { SupportConfig, getSupport, saveSupport } from "@/lib/studio/support";

export const dynamic = "force-dynamic";

/** Okuma Odası dayanışma bloğu ayarları: GET ?projectId= */
export function GET(req: Request) {
  return handle(async () => {
    const projectId = new URL(req.url).searchParams.get("projectId");
    if (!projectId) throw new UserError("projectId gerekli");
    return getSupport(projectId);
  });
}

/** PUT { projectId, config, asDefault? } */
export async function PUT(req: Request) {
  return handle(async () => {
    const b = z.object({ projectId: z.string().min(1).max(64), config: SupportConfig, asDefault: z.boolean().optional() }).parse(await body(req));
    return saveSupport(b.projectId, b.config, b.asDefault);
  });
}
