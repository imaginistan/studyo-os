import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { addMaterial, deskView } from "@/lib/documentary/desk";
import { isDocumentary, materialDir } from "@/lib/documentary/store";
import type { Material } from "@/lib/documentary/types";
import { handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";

export const dynamic = "force-dynamic";

const MEDIA: Record<string, Material["media"]> = {
  ".mp4": "video", ".mov": "video", ".m4v": "video", ".webm": "video", ".mkv": "video",
  ".mp3": "audio", ".wav": "audio", ".m4a": "audio", ".ogg": "audio", ".flac": "audio",
  ".jpg": "image", ".jpeg": "image", ".png": "image", ".webp": "image",
};

/** Dosya ham gövde olarak gelir ve doğrudan diske akar: saatlik röportaj belleğe alınmaz. ?ad=…&tur=roportaj|arsiv|cekim */
export async function POST(req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  return handle(async () => {
    if (!isDocumentary(projectId)) throw new UserError("Malzeme yalnızca belgesel projesine eklenir.");
    const q = new URL(req.url).searchParams;
    const name = path.basename((q.get("ad") ?? "").replace(/\\/g, "/")).slice(0, 200);
    const ext = path.extname(name).toLowerCase();
    const media = MEDIA[ext];
    if (!media) throw new UserError(`Bu dosya türü desteklenmiyor. Kullanılabilenler: ${Object.keys(MEDIA).join(", ")}`);
    if (!req.body) throw new UserError("Dosya boş.");
    const kind = q.get("tur");
    const id = randomUUID();
    const dir = materialDir(projectId);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${id}${ext}`);
    try {
      await pipeline(Readable.fromWeb(req.body as ReadableStream), fs.createWriteStream(file));
      if (!fs.statSync(file).size) throw new UserError("Dosya boş.");
      await addMaterial(projectId, { id, file: `${id}${ext}`, title: name.slice(0, -ext.length) || name, media, kind: kind === "roportaj" || kind === "arsiv" ? kind : "cekim" });
    } catch (e) {
      fs.rmSync(file, { force: true });
      if ((e as NodeJS.ErrnoException).code === "ENOSPC") throw new UserError("Diskte yer kalmadı; dosya kaydedilemedi.");
      throw e;
    }
    return deskView(projectId);
  }, 201);
}
