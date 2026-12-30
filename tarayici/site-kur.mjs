/**
 * Derlenmiş atölyeyi tanıtım sitesinin klasörüne yerleştirir ve siteyi atölyeyle açar:
 *   /            → atölye (3D sahne + Baş Yönetmen sohbeti)
 *   /tr/         → atölye, Türkçe
 *   /tanitim     → eski Türkçe açılış sayfası (indirme bölümü burada)
 *   /about       → eski İngilizce açılış sayfası
 *   /app         → atölye (eski bağlantılar çalışmaya devam eder)
 * Çalıştır: npm run tarayici && node tarayici/site-kur.mjs <site klasörü>
 * İkinci kez çalıştırmak zararsızdır.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { cp, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = process.argv[2] && path.resolve(process.argv[2]);
if (!site) throw new Error("Kullanım: node tarayici/site-kur.mjs <site klasörü>");
const yol = (...p) => path.join(site, ...p);
const varMi = (p) => stat(p).then(() => true, () => false);
const KOK = "https://studyo-os.org";

// 1) Eski açılış sayfaları ikincil adreslerine taşınır
const DIL_BAGLARI = [
  [`hreflang="en" href="${KOK}/"`, `hreflang="en" href="${KOK}/about"`],
  [`hreflang="x-default" href="${KOK}/"`, `hreflang="x-default" href="${KOK}/about"`],
  [`hreflang="tr" href="${KOK}/tr/"`, `hreflang="tr" href="${KOK}/tanitim"`],
  ['href="/app?lang=', 'href="/?lang='],
];
async function tasi(eski, yeni, eskiAdres, yeniAdres, degisimler) {
  if (await varMi(yol(yeni))) return;
  let s = await readFile(yol(eski), "utf8");
  const tum = [
    [`rel="canonical" href="${KOK}${eskiAdres}"`, `rel="canonical" href="${KOK}${yeniAdres}"`],
    [`property="og:url" content="${KOK}${eskiAdres}"`, `property="og:url" content="${KOK}${yeniAdres}"`],
    ...DIL_BAGLARI,
    ...degisimler,
  ];
  for (const [a, b] of tum) {
    if (!s.includes(a)) throw new Error(`${eski}: beklenen bağlantı yok: ${a}`);
    s = s.replaceAll(a, b);
  }
  await writeFile(yol(yeni), s);
  await rm(yol(eski));
}
await tasi("tr/index.html", "tanitim.html", "/tr/", "/tanitim", [
  ['class="marka" href="/tr/"', 'class="marka" href="/?lang=tr"'],
  ['href="/" hreflang="en"', 'href="/about" hreflang="en"'],
  ['href="/#demos"', 'href="/about#demos"'],
]);
await tasi("index.html", "about.html", "/", "/about", [
  ['class="marka" href="/"', 'class="marka" href="/?lang=en"'],
  ['href="/tr/#', 'href="/tanitim#'],
  ['href="/tr/"', 'href="/tanitim"'],
]);

// 2) Atölye hem /app'e hem köke kurulur (portreler gibi sitede duran dosyalara dokunulmaz)
await cp(path.join(path.dirname(fileURLToPath(import.meta.url)), "cikti", "app"), yol("app"), { recursive: true });
// Kök adres eskiden İngilizce açılıyordu: arama ve paylaşım önizlemesi İngilizce kalır, arayüz dili ziyaretçiye göre seçilir
let kok = await readFile(yol("app", "index.html"), "utf8");
for (const [desen, yeni] of [
  [/<html lang="tr">/, '<html lang="en">'],
  [/<title>[^<]*<\/title>/, "<title>Stüdyo OS · Imagination takes power</title>"],
  [/(<meta name="description" content=")[^"]*/, "$1Step into Stüdyo OS, a free, open-source (AGPLv3) creative studio for independent filmmakers, animators, journalists and small magazines. The atelier opens in your browser."],
  [/(<meta property="og:title" content=")[^"]*/, "$1Stüdyo OS · Imagination takes power"],
  [/(<meta property="og:description" content=")[^"]*/, "$1A free, open-source creative studio for film, animation and independent publishing. The atelier opens in your browser."],
]) {
  if (!desen.test(kok)) throw new Error(`app/index.html: beklenen etiket yok: ${desen}`);
  kok = kok.replace(desen, yeni);
}
await writeFile(yol("index.html"), kok);

// 3) Yönlendirme ve site haritası
const v = JSON.parse(await readFile(yol("vercel.json"), "utf8"));
// Vercel "/tr" kaynağını "/tr/" ile eşlemez; ikisi de ayrı ayrı yazılır
const TURKCE_ATOLYE = ["/tr", "/tr/", "/uygulama", "/tr/uygulama"];
v.redirects = [
  ...TURKCE_ATOLYE.map((source) => ({ source, destination: "/?lang=tr", permanent: false })),
  ...(v.redirects ?? []).filter((r) => !TURKCE_ATOLYE.includes(r.source)),
];
await writeFile(yol("vercel.json"), JSON.stringify(v, null, 1) + "\n");

const diller = `<xhtml:link rel="alternate" hreflang="en" href="${KOK}/about"/><xhtml:link rel="alternate" hreflang="tr" href="${KOK}/tanitim"/>`;
const harita = await readFile(yol("sitemap.xml"), "utf8");
const demolar = harita.match(/<url><loc>[^<]*\/demos\/[^<]*<\/loc><\/url>/g) ?? [];
await writeFile(
  yol("sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[`<url><loc>${KOK}/</loc></url>`, `<url><loc>${KOK}/about</loc>${diller}</url>`, `<url><loc>${KOK}/tanitim</loc>${diller}</url>`, ...demolar].join("\n")}
</urlset>
`,
);
console.log(`Site hazır: ${site}`);
