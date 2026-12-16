import { handle } from "@/lib/studio/http";
import { handleAct, overview } from "@/lib/writers-room/api";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ projectId: string }> };

export const GET = async (_req: Request, { params }: Ctx) => {
  const { projectId } = await params;
  return handle(() => overview(projectId));
};
export const POST = async (req: Request, { params }: Ctx) => handleAct((await params).projectId, req);
