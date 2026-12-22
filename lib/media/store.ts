/**
 * Ses, müzik ve video dosyalarının taşınabilir deposu.
 * data/exports/{sesler,muzik,videolar}/<id>.<uzantı> + <id>.json
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { paths } from "@/lib/paths";

export type MediaKind = "voice" | "music" | "video";

export const MEDIA_DIRS: Record<MediaKind, string> = {
  voice: path.join(paths.exports, "sesler"),
  music: path.join(paths.exports, "muzik"),
  video: path.join(paths.exports, "videolar"),
};

export interface MediaMeta {
  id: string;
  kind: MediaKind;
  file: string;
  title: string;
  prompt: string;
  engine: string;
  /** Higgsfield: "cli" = abonelik kredisi, "api" = dolar bakiyesi */
  via?: string;
  model: string;
  projectId: string | null;
  agentId: string | null;
  sourceMessageId: string | null;
  durationSec: number | null;
  /** Seslendirmede satır satır zamanlama (altyazı için) */
  cues?: { speaker: string; text: string; start: number; end: number }[];
  /** Eşlik eden altyazı dosyası (aynı klasörde) */
  subtitles?: string;
  /** Görselden üretilen klipte kaynak görsel (kurguda görselin yerine klip girer) */
  imageId?: string;
  /** Belgesel: son onayı verilmemiş denetim kopyası (vitrine ve dışa aktarmaya girmez) */
  draft?: boolean;
  createdAt: string;
}

const MIME: Record<string, string> = { mp3: "audio/mpeg", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm", srt: "text/plain; charset=utf-8" };

export function newMediaId(): string {
  return randomUUID();
}

export function mediaFilePath(kind: MediaKind, file: string): string {
  return path.join(MEDIA_DIRS[kind], path.basename(file));
}

export function saveMeta(meta: MediaMeta): MediaMeta {
  fs.mkdirSync(MEDIA_DIRS[meta.kind], { recursive: true });
  fs.writeFileSync(path.join(MEDIA_DIRS[meta.kind], `${meta.id}.json`), JSON.stringify(meta, null, 2));
  return meta;
}

export function listMedia(projectId?: string | null, kind?: MediaKind): MediaMeta[] {
  const kinds = kind ? [kind] : (Object.keys(MEDIA_DIRS) as MediaKind[]);
  const out: MediaMeta[] = [];
  for (const k of kinds) {
    let files: string[] = [];
    try {
      files = fs.readdirSync(MEDIA_DIRS[k]).filter((f) => f.endsWith(".json"));
    } catch {
      continue;
    }
    for (const f of files) {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(MEDIA_DIRS[k], f), "utf8")) as MediaMeta;
        if (!projectId || m.projectId === projectId) out.push(m);
      } catch {
        /* bozuk kayıt */
      }
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function findMedia(id: string): MediaMeta | null {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  for (const k of Object.keys(MEDIA_DIRS) as MediaKind[]) {
    const p = path.join(MEDIA_DIRS[k], `${id}.json`);
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, "utf8")) as MediaMeta;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Güvenli okuma: yalnızca kayıtlı medyanın kendi dosyası ya da altyazısı. */
export function mediaFile(id: string, which: "main" | "srt" = "main"): { path: string; type: string } | null {
  const m = findMedia(id);
  if (!m) return null;
  const name = which === "srt" ? m.subtitles : m.file;
  if (!name) return null;
  const p = mediaFilePath(m.kind, name);
  if (!fs.existsSync(p)) return null;
  return { path: p, type: MIME[path.extname(p).slice(1).toLowerCase()] ?? "application/octet-stream" };
}
