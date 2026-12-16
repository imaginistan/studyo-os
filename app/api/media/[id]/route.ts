import fs from "node:fs";
import { readImage } from "@/lib/media/images";
import { mediaFile } from "@/lib/media/store";

export const dynamic = "force-dynamic";

/** Görsel, ses, müzik ve video dosyalarını sunar. Ses/video için bölümlü (Range) okuma desteklenir. ?altyazi=1 → .srt */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const img = readImage(id);
  if (img)
    return new Response(new Uint8Array(img.bytes), {
      headers: { "Content-Type": img.type, "Cache-Control": "private, max-age=31536000, immutable" },
    });
  const f = mediaFile(id, url.searchParams.get("altyazi") ? "srt" : "main");
  if (!f) return new Response("Dosya bulunamadı", { status: 404 });
  const size = fs.statSync(f.path).size;
  const headers: Record<string, string> = { "Content-Type": f.type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  if (url.searchParams.get("indir")) headers["Content-Disposition"] = `attachment; filename="${id}${f.path.slice(f.path.lastIndexOf("."))}"`;
  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : Math.max(0, size - parseInt(range[2] || "0", 10));
    const end = range[1] && range[2] ? Math.min(parseInt(range[2], 10), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const chunk = Buffer.alloc(end - start + 1);
    const fd = fs.openSync(f.path, "r");
    try {
      fs.readSync(fd, chunk, 0, chunk.length, start);
    } finally {
      fs.closeSync(fd);
    }
    return new Response(new Uint8Array(chunk), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(chunk.length) } });
  }
  return new Response(new Uint8Array(fs.readFileSync(f.path)), { headers: { ...headers, "Content-Length": String(size) } });
}
