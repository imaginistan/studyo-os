import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { materialFile } from "@/lib/documentary/desk";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".flac": "audio/flac",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
};

/** Yüklenen malzemeyi oynatır (bölümlü okuma; dosya belleğe alınmaz). */
export async function GET(req: Request, ctx: { params: Promise<{ projectId: string; id: string }> }) {
  const { projectId, id } = await ctx.params;
  const file = materialFile(projectId, id);
  if (!file) return new Response("Dosya bulunamadı", { status: 404 });
  const size = fs.statSync(file).size;
  const headers: Record<string, string> = { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" };
  const r = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  let start = 0;
  let end = size - 1;
  if (r && (r[1] || r[2])) {
    start = r[1] ? parseInt(r[1], 10) : Math.max(0, size - parseInt(r[2], 10));
    end = r[1] && r[2] ? Math.min(parseInt(r[2], 10), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream, { status: headers["Content-Range"] ? 206 : 200, headers });
}
