import { handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { isLocalRequest } from "@/lib/studio/gate";
import { exportKit, installKit, previewKit } from "@/lib/export/kit";

export const dynamic = "force-dynamic";

/** Atölye Kitini Dışa Aktar (.studyo indir) */
export function GET() {
  const kit = exportKit();
  return new Response(new Uint8Array(kit.data), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${kit.file}"`,
      "x-studyo-kit": `${kit.counts.agents} ajan, ${kit.counts.skills} skill`,
      "cache-control": "no-store",
    },
  });
}

/**
 * Atölye Kiti Yükle: gövde = .studyo dosyasının baytları.
 * ?onizle=1 → yalnızca ne değişeceğini söyler; yoksa kurar (önce otomatik yedek alır).
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (!isLocalRequest(req)) throw new UserError("Atölye kiti yalnızca stüdyonun çalıştığı bilgisayardan yüklenebilir.", 403);
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) throw new UserError("Kit dosyası boş.");
    return new URL(req.url).searchParams.get("onizle") === "1" ? { plan: previewKit(buf) } : { result: installKit(buf) };
  });
}
