/**
 * Örnek projeleri sunucusuz Okuma Odası dosyaları olarak dışa aktarır (studyo-os.org/demos/ için).
 * Kullanım: npx tsx scripts/export-demos.ts <hedef-klasör>
 */
import fs from "node:fs";
import path from "node:path";
import { SAMPLES, renderSampleHtml } from "@/lib/studio/samples";

const out = path.resolve(process.argv[2] ?? "data/exports/demolar");
fs.mkdirSync(out, { recursive: true });
for (const s of SAMPLES)
  for (const lang of ["en", "tr"] as const) {
    const { name, html } = renderSampleHtml(s.id, lang);
    fs.writeFileSync(path.join(out, name), html);
    console.log(`${name}  ${Math.round(Buffer.byteLength(html) / 1024)} KB`);
  }
