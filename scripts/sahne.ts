/**
 * Kod Sahnesi komut satırı: bir sahne betiğini (JSON) .mp4'e ya da tek kareyi .png'ye çevirir.
 *
 *   npx tsx scripts/sahne.ts lib/animation/ornekler/kanin-izinde-acilis.json            → data/exports/videolar/kod-sahne-<ad>.mp4
 *   npx tsx scripts/sahne.ts betik.json cikti.mp4 --taslak                               (yarı çözünürlük, hızlı)
 *   npx tsx scripts/sahne.ts betik.json kare.png --kare 9.5                              (tek kare)
 *   npx tsx scripts/sahne.ts lib/animation/ornekler/kanin-izinde-acilis.html                (Sinema motoru: başsız Chrome + Three.js)
 *   seçenekler: --taslak (yarı çözünürlük) · --isci 4 (paralel sayfa) · --kadar 5 (ilk 5 sn)
 */
import fs from "node:fs";
import path from "node:path";
import { parseScene } from "@/lib/animation/sahne";
import { renderScene, renderStill, type RenderQuality } from "@/lib/animation/render";
import { renderHtmlScene, renderHtmlStill } from "@/lib/animation/tarayici";
import { paths } from "@/lib/paths";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const valueOf = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--kare", "--isci", "--kadar"].includes(args[i - 1])));
const input = positional[0];
if (!input) {
  console.error("Kullanım: npx tsx scripts/sahne.ts <betik.json> [çıktı.mp4|kare.png] [--taslak|--yuksek] [--kare <saniye>]");
  process.exit(1);
}
const baseDir = path.dirname(path.resolve(input));
const raw = fs.readFileSync(input, "utf8");
const html = /\.html?$/i.test(input) || raw.trimStart().startsWith("<");
const quality: RenderQuality = flag("--taslak") ? "taslak" : flag("--yuksek") ? "yuksek" : "final";
const resolveImage = (src: string) => {
  const p = path.resolve(baseDir, src);
  return p.startsWith(baseDir + path.sep) && fs.existsSync(p) ? p : null;
};

const kare = valueOf("--kare");
const stem = path.basename(input).replace(/\.(json|html?)$/i, "");
if (html) {
  // Sinema motoru (başsız Chrome + Three.js)
  void (async () => {
    if (kare !== undefined) {
      const out = positional[1] ?? path.join(paths.exports, `kod-sahne-${stem}-${kare}.png`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, await renderHtmlStill(raw, Number(kare)));
      console.log(`Kare hazır: ${out}`);
      return;
    }
    const out = positional[1] ?? path.join(paths.exports, "videolar", `kod-sahne-${stem}.mp4`);
    const r = await renderHtmlScene(raw, {
      outFile: out,
      draft: flag("--taslak"),
      workers: valueOf("--isci") ? Number(valueOf("--isci")) : undefined,
      untilSec: valueOf("--kadar") ? Number(valueOf("--kadar")) : undefined,
      onProgress: (d, t) => process.stdout.write(`\r${d}/${t} kare`),
    });
    console.log(`\n${r.file} hazır: ${r.width}×${r.height}, ${r.durationSec.toFixed(1)} sn, ${r.frames} kare, ${(r.ms / 1000).toFixed(1)} sn'de.`);
    if (r.warnings.length) console.warn(`Sahne uyarıları: ${r.warnings.join(" · ")}`);
  })().catch((e) => {
    console.error(`\n${(e as Error).message}`);
    process.exit(1);
  });
} else runJson();

function runJson() {
const scene = parseScene(raw);
if (kare !== undefined) {
  const out = positional[1] ?? path.join(paths.exports, `kod-sahne-${stem}-${kare}.png`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, renderStill(scene, Number(kare), { quality, resolveImage }));
  console.log(`Kare hazır: ${out}`);
} else void (async () => {
  const out = positional[1] ?? path.join(paths.exports, "videolar", `kod-sahne-${stem}.mp4`);
  const r = await renderScene(scene, {
    outFile: out,
    quality,
    resolveImage,
    onProgress: (d, t) => process.stdout.write(`\r${scene.title}: ${d}/${t} kare`),
  });
  console.log(`\n${r.file} hazır: ${r.width}×${r.height}, ${r.durationSec.toFixed(1)} sn, ${r.frames} kare, ${(r.ms / 1000).toFixed(1)} sn'de.`);
})().catch((e) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
}
