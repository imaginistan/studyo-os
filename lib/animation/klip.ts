/**
 * Kod Sahnesi → Eserler'e düşen video klip.
 *
 * Klip, üretken video kliplerle aynı depoya (data/exports/videolar) "kod" motoruyla kaydedilir; bu yüzden
 * Eserler → "Animatik / Film oluştur" kurgusuna hiçbir değişiklik olmadan girer. Betiğin kendisi de klibin
 * kimliğiyle data/exports/sahneler/<id>.json olarak saklanır: elle düzenlenip yeniden render edilebilir, Zevk Motoru'na girdi olur.
 */
import fs from "node:fs";
import path from "node:path";
import { paths } from "@/lib/paths";
import { findImage, imagePath } from "@/lib/media/images";
import { MEDIA_DIRS, newMediaId, saveMeta, type MediaMeta } from "@/lib/media/store";
import { hasFfmpeg } from "@/lib/media/ffmpeg";
import { parseScene } from "./sahne";
import { renderScene, type RenderQuality } from "./render";

export const SCENE_DIR = path.join(paths.exports, "sahneler");
export const CODE_ENGINE = "kod";
export const CODE_MODEL = "Kod Sahnesi (SVG + resvg + FFmpeg, CPU)";

/** Sahnedeki görsel katmanı yalnızca Eserler'deki bir görselin kimliğini kullanabilir (dosya yolu değil). */
function resolveImage(src: string): string | null {
  const meta = findImage(src.replace(/^gorsel:/, ""));
  if (!meta) return null;
  const p = imagePath(meta);
  return fs.existsSync(p) ? p : null;
}

export async function generateCodeClip(input: {
  /** ```sahne bloğunun JSON metni */
  script: string;
  projectId?: string | null;
  agentId?: string | null;
  sourceMessageId?: string | null;
  quality?: RenderQuality;
}): Promise<MediaMeta> {
  if (!(await hasFfmpeg())) throw new Error("Kod sahnesi için FFmpeg gerekli. Linux: sudo apt install ffmpeg · Windows: winget install ffmpeg · macOS: brew install ffmpeg");
  const scene = parseScene(input.script);
  const id = newMediaId();
  fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
  const file = path.join(MEDIA_DIRS.video, `${id}.mp4`);
  const r = await renderScene(scene, { outFile: file, quality: input.quality ?? "final", resolveImage });
  // videolar/ klasöründeki her .json bir medya kaydı sayıldığı için betik ayrı klasörde durur
  fs.mkdirSync(SCENE_DIR, { recursive: true });
  fs.writeFileSync(path.join(SCENE_DIR, `${id}.json`), JSON.stringify(scene, null, 2));
  return saveMeta({
    id,
    kind: "video",
    file: `${id}.mp4`,
    title: `Kod sahnesi — ${scene.title}`,
    prompt: scene.note ? `${scene.title}. ${scene.note}`.slice(0, 900) : scene.title,
    engine: CODE_ENGINE,
    model: CODE_MODEL,
    projectId: input.projectId ?? null,
    agentId: input.agentId ?? null,
    sourceMessageId: input.sourceMessageId ?? null,
    durationSec: Math.round(r.durationSec * 10) / 10,
    createdAt: new Date().toISOString(),
  });
}
