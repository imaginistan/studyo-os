import { handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { projectOf } from "@/lib/writers-room/api";
import { readScene } from "@/lib/writers-room/scenes";
import { parseSceneKey } from "@/lib/writers-room/store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ projectId: string; key: string }> };

export const GET = async (_req: Request, { params }: Ctx) => {
  const { projectId, key } = await params;
  return handle(() => {
    projectOf(projectId);
    const { episode, scene } = parseSceneKey(key);
    const s = readScene(projectId, episode, scene);
    if (!s) throw new UserError("Sahne bulunamadı.", 404);
    return { scene: s };
  });
};
