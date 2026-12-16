import fs from "node:fs";
import path from "node:path";
import { exportFile } from "@/lib/export/pro";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".csv": "text/csv; charset=utf-8",
  ".fountain": "text/plain; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
};

/** Pro çıktıyı indirir (?f=<klasör>/<dosya>; &goster=1 tarayıcıda açar) */
export function GET(req: Request) {
  const u = new URL(req.url);
  const abs = exportFile(u.searchParams.get("f") ?? "");
  if (!abs) return new Response("Dosya bulunamadı.", { status: 404 });
  const ext = path.extname(abs).toLowerCase();
  const name = path.basename(abs);
  const inline = u.searchParams.get("goster") === "1" && [".pdf", ".mp4", ".mp3", ".png"].includes(ext);
  return new Response(fs.readFileSync(abs), {
    headers: {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    },
  });
}
