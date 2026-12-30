import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { isLocalRequest } from "@/lib/studio/gate";
import { deleteSkill, listSkills, saveSkill } from "@/lib/studio/skills";

export const dynamic = "force-dynamic";

/** Skill kütüphanesi (skills/*.md) */
export async function GET() {
  return handle(async () => ({ skills: listSkills().map(({ raw, ...s }) => ({ ...s, raw })) }));
}

const Save = z.object({ name: z.string().trim().min(2).max(80), content: z.string().min(10).max(60_000), previousName: z.string().optional() });

export async function POST(req: Request) {
  return handle(async () => {
    if (!isLocalRequest(req)) throw new UserError("Skill dosyaları yalnızca stüdyonun çalıştığı bilgisayardan düzenlenebilir.", 403);
    const v = Save.parse(await body(req));
    const skill = saveSkill(v.name, v.content);
    if (v.previousName && v.previousName !== skill.name) deleteSkill(v.previousName);
    return { skill };
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    if (!isLocalRequest(req)) throw new UserError("Skill dosyaları yalnızca stüdyonun çalıştığı bilgisayardan silinebilir.", 403);
    const name = new URL(req.url).searchParams.get("name") ?? "";
    if (!deleteSkill(name)) throw new UserError("Skill bulunamadı.", 404);
    return { ok: true };
  });
}
