import { z } from "zod";
import { produceImage, produceMedia } from "@/lib/studio/orchestrator";
import { body, handle } from "@/lib/studio/http";

const Input = z
  .object({
    projectId: z.string().min(1),
    /** image (varsayılan) · voice · music · video · scene (Kod Sahnesi) · film (kurgu) */
    kind: z.enum(["image", "voice", "music", "video", "scene", "film"]).default("image"),
    prompt: z.string().trim().max(60000).optional(),
    messageId: z.string().optional(),
    index: z.number().int().min(0).max(1).optional(),
    /** Ücretli Hero API (Higgsfield ya da fal.ai) — her zaman önce Onay Merkezi */
    hero: z.boolean().optional(),
    /** Video klip bu görselden başlasın (görselden videoya) */
    imageId: z.string().uuid().optional(),
  })
  .refine((v) => v.kind === "film" || v.prompt || v.messageId || (v.kind === "video" && v.imageId), "Bir tarif yaz.");

/** Medya üret: ajan mesajındaki bloktan ya da serbest tariften. Sonuç sohbete ve Eserler'e düşer. */
export async function POST(req: Request) {
  return handle(async () => {
    const v = Input.parse(await body(req));
    if (v.kind === "image") return produceImage({ projectId: v.projectId, prompt: v.prompt, messageId: v.messageId, index: v.index, hero: v.hero });
    return produceMedia({ projectId: v.projectId, kind: v.kind, text: v.prompt, messageId: v.messageId, index: v.index, hero: v.hero, imageId: v.imageId });
  }, 202);
}
