import { handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { projectOf } from "@/lib/writers-room/api";
import { readConflict } from "@/lib/writers-room/sync";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ projectId: string }> };

/** Bir eşitleme çakışma kopyasının içeriği (birleştirme ekranı için). */
export const GET = async (req: Request, { params }: Ctx) => {
  const { projectId } = await params;
  return handle(() => {
    projectOf(projectId);
    const file = new URL(req.url).searchParams.get("file");
    if (!file) throw new UserError("Dosya belirtilmedi.");
    const text = readConflict(projectId, file);
    try {
      return { file, json: JSON.parse(text) };
    } catch {
      return { file, text };
    }
  });
};
