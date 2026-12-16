/** Ajanların cevap dili: arayüzdeki TR | EN seçimi buraya da yazılır. */
import { z } from "zod";
import { readSettings, writeSettings } from "@/lib/llm/settings";
import { body, handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";

const Patch = z.object({ lang: z.enum(["tr", "en"]) });

export async function POST(req: Request) {
  return handle(async () => {
    const { lang } = Patch.parse(await body(req));
    const s = readSettings();
    if (s.replyLang !== lang) writeSettings({ ...s, replyLang: lang });
    return { lang };
  });
}
