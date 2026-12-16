import { z } from "zod";
import { NextResponse } from "next/server";
import { body, handle } from "@/lib/studio/http";
import { installSample, renderSampleHtml, sampleList } from "@/lib/studio/samples";

export const dynamic = "force-dynamic";

const Lang = z.enum(["tr", "en"]).catch("tr");

/** GET ?lang=tr|en → örnek listesi; GET ?id=…&lang=…&html=1 → sunucusuz Okuma Odası dosyasını indir */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const lang = Lang.parse(q.get("lang"));
  if (q.get("html") && q.get("id")) {
    try {
      const { name, html } = renderSampleHtml(q.get("id")!, lang);
      return new NextResponse(html, {
        headers: { "content-type": "text/html; charset=utf-8", "content-disposition": `attachment; filename="${name}"` },
      });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 404 });
    }
  }
  return handle(() => ({ samples: sampleList(lang) }));
}

/** POST { id, lang } → örneği uygulamaya kur */
export async function POST(req: Request) {
  return handle(async () => {
    const b = z.object({ id: z.string().min(1).max(40), lang: Lang }).parse(await body(req));
    return installSample(b.id, b.lang);
  }, 201);
}
