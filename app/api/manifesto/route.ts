/** Kurucu Manifesto: uygulama içi okuma penceresi için düz metin. ?dil=en → config/manifesto.en.md (yoksa Türkçe). */
import fs from "node:fs";
import { NextResponse } from "next/server";
import { paths } from "@/lib/paths";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const dil = new URL(req.url).searchParams.get("dil");
  const localized = isLocale(dil) && dil !== DEFAULT_LOCALE ? paths.manifesto.replace(/\.md$/, `.${dil}.md`) : null;
  for (const file of [localized, paths.manifesto]) {
    if (!file) continue;
    try {
      return NextResponse.json({ text: fs.readFileSync(file, "utf8") });
    } catch {
      /* sıradakini dene */
    }
  }
  return NextResponse.json(
    { error: dil === "en" ? "Manifesto file not found (config/manifesto.md)." : "Manifesto dosyası bulunamadı (config/manifesto.md)." },
    { status: 404 },
  );
}
