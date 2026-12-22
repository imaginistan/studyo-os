/**
 * Dergi yayıncısı ve gazeteci çıktıları: dijital dergi PDF, web/bülten paketi, alıntı kartları,
 * doğrulanmış dosya raporu (PDF + Markdown), e-posta bülteni, Edge-TTS mini podcast (.mp3).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { UserError } from "@/lib/studio/service";
import { ffmpeg, hasFfmpeg } from "@/lib/media/ffmpeg";
import { narrate } from "@/lib/media/tts";
import { htmlToPng, findBrowser } from "./pdf";
import { createZip, zipDirectory } from "./zip";
import { aiJson, chronology, digest, firstHeading, firstSentences, pick, quotes, sources, stripMd, type ProjectMaterial, type TextItem } from "./content";
import { C, colophon, doc, esc, fontFaces, md } from "./templates";
import { cached, printPdf, result, slug, today, useImage, workDir, type ExportOpts, type ExportResult } from "./common";

const SIGN = "Stüdyo OS ile üretildi";

/* ---------------- dergi malzemesi ---------------- */

interface Article {
  title: string;
  kicker: string;
  standfirst: string;
  body: string;
  img: string | null;
  quote: string | null;
  author: string;
}

function articles(mat: ProjectMaterial, dir: string): Article[] {
  let items = pick(mat, ["magazine_editor_in_chief", "essay_editor", "philosopher_critic"], ["magazine"]);
  if (items.length < 2) items = [...items, ...pick(mat, [], ["writers", "council"])].filter((t, i, a) => a.indexOf(t) === i);
  if (!items.length) items = mat.texts;
  const imgs = [...mat.images];
  return items.slice(0, 8).map((t, i) => {
    const body = t.content.replace(/^#{1,3}\s+.+\n/, "");
    return {
      title: firstHeading(t.content) ?? t.title,
      kicker: t.agentName,
      standfirst: firstSentences(body, 2, 260),
      body,
      img: useImage(dir, imgs[i + 1] ?? null),
      quote: quotes(body, 1)[0] ?? null,
      author: t.agentName,
    };
  });
}

const needText = (what: string) =>
  new UserError(`${what} için metin yok: önce ilgili ajanlarla bir yazı ya da rapor üret (onaylanması şart değil, taslaklar da kullanılır).`);

/** Alıntı kutusunu yazının ortasına (3. paragraftan sonra) yerleştirir */
function withPull(html: string, quote: string | null): string {
  if (!quote) return html;
  const box = `<aside class="pull">“${esc(quote)}”</aside>`;
  let n = 0;
  const out = html.replace(/<\/p>/g, (m) => (++n === 3 ? `${m}${box}` : m));
  return n >= 3 ? out : html + box;
}

/* ============ Dijital Dergi PDF ============ */

export async function exportMagazine(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!mat.texts.length) throw needText("Dergi sayısı");
  const dir = workDir(mat, "dergi");
  const arts = articles(mat, dir);
  const cover = useImage(dir, mat.images[0] ?? null);
  const issueDate = new Date().toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
  const bleed = `
  <section class="bleed cover">
    ${cover ? `<img class="bg" src="${cover}"/>` : ""}
    <div class="mast"><div class="name">${esc(mat.project.title)}</div><div class="issue">${esc(issueDate)} · Bağımsız kültür dergisi</div></div>
    <div class="lines">${arts
      .slice(0, 4)
      .map((a, i) => `<div class="${i === 0 ? "lead" : ""}"><b>${esc(a.title)}</b>${i === 0 ? `<span>${esc(a.standfirst.slice(0, 140))}</span>` : ""}</div>`)
      .join("")}</div>
  </section>`;
  const body = `
  <section class="page toc">
    <div class="kicker">Bu sayıda</div><h1>İçindekiler</h1><div class="rule"></div>
    <ol>${arts.map((a, i) => `<li><span class="n">${String(i + 1).padStart(2, "0")}</span><div><h3>${esc(a.title)}</h3><p>${esc(a.standfirst.slice(0, 150))}</p><em>${esc(a.author)}</em></div></li>`).join("")}</ol>
  </section>
  ${arts
    .map(
      (a) => `<article class="page art">
    <div class="kicker">${esc(a.kicker)}</div>
    <h1>${esc(a.title)}</h1>
    <p class="stand">${esc(a.standfirst)}</p>
    <div class="byline">Yazan: ${esc(a.author)}</div>
    ${a.img ? `<figure><img src="${a.img}"/></figure>` : ""}
    <div class="body">${withPull(md(a.body), a.quote)}</div>
  </article>`,
    )
    .join("")}
  ${colophon({ title: mat.project.title, kind: "Dijital dergi", project: mat.project.title, signature: o.signature, rows: [["Sayı", issueDate], ["Yazı", String(arts.length)]] })}`;
  const css = `
  .cover{background:${C.ink};color:${C.paper}}
  .cover .bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.92}
  .cover::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,22,18,.55) 0%,rgba(28,22,18,0) 30%,rgba(28,22,18,0) 55%,rgba(28,22,18,.85) 100%)}
  .mast{position:absolute;z-index:1;top:14mm;left:16mm;right:16mm;border-bottom:2px solid ${C.paper};padding-bottom:3mm}
  .mast .name{font:600 52pt/1 "Fraunces",serif;letter-spacing:-.02em}
  .mast .issue{font-size:9pt;letter-spacing:.24em;text-transform:uppercase;margin-top:2mm;color:${C.ochre}}
  .lines{position:absolute;z-index:1;left:16mm;right:16mm;bottom:16mm;display:grid;gap:3mm}
  .lines b{display:block;font:560 14pt/1.2 "Fraunces",serif}
  .lines .lead b{font-size:24pt;max-width:75%}
  .lines span{display:block;font-size:10pt;max-width:70%;margin-top:1mm;opacity:.9}
  .toc ol{list-style:none;padding:0;margin:0}
  .toc li{display:grid;grid-template-columns:16mm 1fr;gap:4mm;padding:2.6mm 0;border-bottom:1px solid ${C.line}}
  .toc .n{font:600 20pt "Fraunces",serif;color:${C.rust}}
  .toc h3{margin:0 0 1mm}.toc p{margin:0;font-size:9.5pt;color:${C.muted}}.toc em{font-size:8.5pt;color:${C.ochre}}
  .art h1{font-size:30pt;margin-bottom:3mm}
  .stand{font:italic 13pt/1.45 "Fraunces",serif;color:${C.muted};margin-bottom:2mm}
  .byline{font-size:8pt;letter-spacing:.16em;text-transform:uppercase;color:${C.rust};border-top:1.5px solid ${C.ink};padding-top:2mm;margin-bottom:5mm}
  .art figure{margin:0 0 5mm}.art figure img{width:100%;max-height:105mm;object-fit:cover}
  .body{column-count:2;column-gap:7mm;font-size:10pt;text-align:justify;hyphens:auto}
  .body h2,.body h3,.body h4{column-span:none;break-after:avoid}
  .body > p:first-of-type::first-letter{float:left;font:600 38pt/.85 "Fraunces",serif;color:${C.rust};padding:1mm 2mm 0 0}
  .body table{font-size:8pt}
  .pull{column-span:all;margin:4mm 14mm 5mm;padding:4mm 0;border-top:2px solid ${C.rust};border-bottom:2px solid ${C.rust};font:italic 15pt/1.35 "Fraunces",serif;text-align:center;break-inside:avoid}`;
  const [file, note] = await printPdf(dir, "dergi", doc({ title: mat.project.title, size: "A4", margin: "16mm 16mm 18mm", css, bleed, body }));
  return result(dir, file, note);
}

/* ============ Web / Bülten paketi (ZIP) ============ */

function newsletterHtml(title: string, intro: string, blocks: { title: string; text: string; img?: string | null; link?: string }[], signature: boolean, footer = ""): string {
  // E-posta istemcileri için: tablo düzeni, satır içi stiller, web yazı tipi yok
  const td = `font-family:Georgia,'Times New Roman',serif;color:${C.ink}`;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;background:${C.paper2}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper2}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${C.paper};border:1px solid ${C.line}">
<tr><td style="padding:28px 32px 8px;${td}"><div style="font:600 11px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;color:${C.rust}">${esc(today())}</div>
<h1 style="margin:8px 0 10px;font-size:30px;line-height:1.15;font-weight:normal">${esc(title)}</h1>
<p style="margin:0;font-size:16px;line-height:1.55;color:${C.muted}">${esc(intro)}</p></td></tr>
${blocks
  .map(
    (b) => `<tr><td style="padding:18px 32px 6px;${td}">${b.img ? `<img src="${b.img}" width="536" style="width:100%;max-width:536px;display:block;margin-bottom:12px" alt=""/>` : ""}
<h2 style="margin:0 0 6px;font-size:20px;font-weight:normal;border-top:2px solid ${C.ink};padding-top:10px">${esc(b.title)}</h2>
<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:${C.ink}">${esc(b.text)}</p>${b.link ? `<a href="${b.link}" style="font-family:Arial,sans-serif;font-size:13px;color:${C.rust}">Devamını oku →</a>` : ""}</td></tr>`,
  )
  .join("")}
<tr><td style="padding:22px 32px 28px;font-family:Arial,sans-serif;font-size:11px;color:${C.muted};border-top:1px solid ${C.line}">${footer}${signature ? `<div style="margin-top:6px;font-style:italic">● ${SIGN}</div>` : ""}</td></tr>
</table></td></tr></table></body></html>`;
}

export async function exportWeb(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!mat.texts.length) throw needText("Web/bülten paketi");
  const dir = workDir(mat, "web");
  const pkg = path.join(dir, slug(mat.project.title));
  fs.mkdirSync(pkg, { recursive: true });
  const arts = articles(mat, pkg);
  const cover = useImage(pkg, mat.images[0] ?? null);
  fs.mkdirSync(path.join(pkg, "yazilar"), { recursive: true });
  const files = arts.map((a, i) => {
    const name = `${String(i + 1).padStart(2, "0")}-${slug(a.title)}`;
    const front = `---\nbaslik: "${a.title.replace(/"/g, "'")}"\nyazar: "${a.author}"\ntarih: ${new Date().toISOString().slice(0, 10)}\n${a.img ? `gorsel: ../${a.img}\n` : ""}---\n\n`;
    fs.writeFileSync(path.join(pkg, "yazilar", `${name}.md`), `${front}# ${a.title}\n\n*${a.standfirst}*\n\n${a.body.trim()}\n`);
    return name;
  });
  const css = `${fontFaces().replace(/url\("file:[^"]+\/files\//g, 'url("fonts/')}
  *{box-sizing:border-box}body{margin:0;background:${C.paper};color:${C.ink};font:17px/1.65 "Source Sans 3",system-ui,sans-serif}
  h1,h2,h3{font-family:"Fraunces",Georgia,serif;font-weight:560;line-height:1.15;letter-spacing:-.01em}
  header{max-width:980px;margin:0 auto;padding:32px 20px 0;border-bottom:2px solid ${C.ink}}
  header .name{font:600 44px/1 "Fraunces",Georgia,serif}header .d{font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:${C.rust};padding:10px 0}
  .hero{max-width:980px;margin:24px auto;padding:0 20px}.hero img{width:100%;max-height:520px;object-fit:cover;display:block}
  main{max-width:980px;margin:0 auto;padding:0 20px 40px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:28px}
  article.card{border-top:2px solid ${C.ink};padding-top:12px}article.card img{width:100%;aspect-ratio:3/2;object-fit:cover}
  .k{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:${C.rust}}a{color:inherit}
  .full{max-width:680px;margin:0 auto;padding:30px 20px 60px}.full .stand{font:italic 21px/1.45 "Fraunces",Georgia,serif;color:${C.muted}}
  blockquote{border-left:3px solid ${C.ochre};margin:1em 0;padding-left:1em;font-style:italic;color:${C.muted}}
  table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid ${C.line};padding:6px;text-align:left}
  footer{max-width:980px;margin:0 auto;padding:18px 20px 40px;border-top:1px solid ${C.line};font-size:13px;color:${C.muted}}`;
  fs.writeFileSync(path.join(pkg, "stil.css"), css);
  // yazı tiplerini pakete kopyala (çevrimdışı çalışsın)
  const fontDir = path.join(pkg, "fonts");
  fs.mkdirSync(fontDir, { recursive: true });
  for (const m of fontFaces().matchAll(/url\("(file:[^"]+)"\)/g)) {
    try {
      const p = new URL(m[1]).pathname;
      fs.copyFileSync(decodeURIComponent(p), path.join(fontDir, path.basename(p)));
    } catch {}
  }
  const page = (title: string, inner: string) =>
    `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="stil.css"></head><body>${inner}<footer>${esc(mat.project.title)} · ${esc(today())}${o.signature ? ` · <em>${SIGN}</em>` : ""}</footer></body></html>`;
  const header = `<header><div class="name">${esc(mat.project.title)}</div><div class="d">${esc(today())} · Web baskısı</div></header>`;
  fs.writeFileSync(
    path.join(pkg, "index.html"),
    page(
      mat.project.title,
      `${header}${cover ? `<div class="hero"><img src="${cover}" alt=""></div>` : ""}<main>${arts
        .map(
          (a, i) =>
            `<article class="card">${a.img ? `<img src="${a.img}" alt="">` : ""}<div class="k">${esc(a.kicker)}</div><h2><a href="${files[i]}.html">${esc(a.title)}</a></h2><p>${esc(a.standfirst)}</p></article>`,
        )
        .join("")}</main>`,
    ),
  );
  arts.forEach((a, i) =>
    fs.writeFileSync(
      path.join(pkg, `${files[i]}.html`),
      page(a.title, `${header}<div class="full"><div class="k">${esc(a.kicker)}</div><h1>${esc(a.title)}</h1><p class="stand">${esc(a.standfirst)}</p>${a.img ? `<img src="${a.img}" style="width:100%" alt="">` : ""}${md(a.body)}<p><a href="index.html">← Tüm yazılar</a></p></div>`),
    ),
  );
  const nl = newsletterHtml(
    mat.project.title,
    arts[0]?.standfirst ?? "",
    arts.map((a, i) => ({ title: a.title, text: a.standfirst, img: i === 0 ? a.img : null, link: `${files[i]}.html` })),
    o.signature,
    "Bu bülteni web sitende yayımlarken bağlantıları kendi alan adınla değiştir.",
  );
  fs.writeFileSync(path.join(pkg, "bulten.html"), nl);
  fs.writeFileSync(
    path.join(pkg, "bulten.md"),
    [`# ${mat.project.title}`, "", `*${today()}*`, "", ...arts.flatMap((a, i) => [`## ${a.title}`, "", a.standfirst, "", `[Devamını oku](yazilar/${files[i]}.md)`, ""]), o.signature ? `---\n*${SIGN}*` : ""].join("\n"),
  );
  fs.writeFileSync(
    path.join(pkg, "BENİOKU.md"),
    `# ${mat.project.title} — web ve bülten paketi\n\n- **index.html**: web baskısı (çevrimdışı açılır, yazı tipleri pakette)\n- **bulten.html**: e-posta bülteni (Mailchimp, Substack, Buttondown vb. için tablo düzeni, satır içi stil)\n- **bulten.md**: Markdown bülten\n- **yazilar/**: Hugo, Jekyll, Astro, Ghost ya da WordPress içe aktarma için ön bilgili Markdown yazılar\n- **gorseller/**: kullanılan görseller\n`,
  );
  const zipName = `${slug(mat.project.title)}-web-bulten.zip`;
  fs.writeFileSync(path.join(dir, zipName), zipDirectory(pkg));
  return result(dir, zipName);
}

/* ============ Sosyal medya alıntı kartları ============ */

export async function exportQuotes(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!mat.texts.length) throw needText("Alıntı kartları");
  const items = pick(mat, [], ["magazine", "writers"]).concat(mat.texts).filter((t, i, a) => a.indexOf(t) === i);
  const qs: { q: string; by: string }[] = [];
  for (const t of items) {
    for (const q of quotes(t.content, 2)) if (!qs.some((x) => x.q === q)) qs.push({ q, by: t.agentName });
    if (qs.length >= 6) break;
  }
  if (!qs.length) throw new UserError("Kartlık alıntı bulunamadı: metinlerde 60-200 karakterlik, kendi başına anlamlı cümleler gerekir.");
  const dir = workDir(mat, "alinti");
  const out = path.join(dir, "kartlar");
  fs.mkdirSync(out, { recursive: true });
  const bgs = mat.images.slice(0, qs.length);
  const palettes = [
    { bg: C.paper, fg: C.ink, acc: C.rust },
    { bg: C.ink, fg: C.paper, acc: C.ochre },
    { bg: "#a8432c", fg: "#fbf3e6", acc: "#f2c27a" },
  ];
  const made: string[] = [];
  const browser = !!findBrowser();
  for (let i = 0; i < qs.length; i++) {
    const pal = palettes[i % palettes.length];
    const img = i % 2 === 1 ? useImage(dir, bgs[i] ?? null) : null;
    const size = qs[i].q.length > 150 ? 54 : qs[i].q.length > 100 ? 62 : 72;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontFaces()}
    html,body{margin:0;width:1080px;height:1080px;overflow:hidden}
    body{background:${pal.bg};color:${img ? "#fbf3e6" : pal.fg};position:relative;font-family:"Fraunces",Georgia,serif}
    .bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    .veil{position:absolute;inset:0;background:linear-gradient(180deg,rgba(25,20,16,.35),rgba(25,20,16,.82))}
    .in{position:absolute;inset:90px 96px;display:flex;flex-direction:column;justify-content:center}
    .mark{font-size:220px;line-height:.6;color:${pal.acc};height:110px}
    .q{font-size:${size}px;line-height:1.18;font-weight:520;letter-spacing:-.01em}
    .by{margin-top:44px;font:600 24px "Source Sans 3",Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:${pal.acc}}
    .ft{position:absolute;left:96px;right:96px;bottom:60px;display:flex;justify-content:space-between;font:500 20px "Source Sans 3",Arial,sans-serif;opacity:.8}
    </style></head><body>${img ? `<img class="bg" src="${path.join("..", img)}"><div class="veil"></div>` : ""}
    <div class="in"><div class="mark">“</div><div class="q">${esc(qs[i].q)}</div><div class="by">${esc(mat.project.title)}</div></div>
    <div class="ft"><span>${esc(qs[i].by)}</span><span>${o.signature ? SIGN : ""}</span></div></body></html>`;
    const hf = path.join(out, `kart-${i + 1}.html`);
    fs.writeFileSync(hf, html);
    if (browser && (await htmlToPng(hf, path.join(out, `kart-${i + 1}.png`), 1080, 1080))) {
      fs.rmSync(hf);
      made.push(`kart-${i + 1}.png`);
    } else made.push(`kart-${i + 1}.html`);
  }
  fs.writeFileSync(
    path.join(out, "paylasim-metinleri.txt"),
    qs.map((x, i) => `Kart ${i + 1}\n“${x.q}”\n— ${mat.project.title}\n#${slug(mat.project.title).replace(/-/g, "")} #bağımsızyayın #kültür\n`).join("\n"),
  );
  const zipName = `${slug(mat.project.title)}-alinti-kartlari.zip`;
  fs.writeFileSync(path.join(dir, zipName), zipDirectory(out, "alinti-kartlari"));
  const pngs = made.filter((m) => m.endsWith(".png")).length;
  return result(
    dir,
    zipName,
    pngs === made.length
      ? `${pngs} kare (1080×1080) Instagram/LinkedIn kartı ve paylaşım metinleri.`
      : "Tarayıcı bulunamadığı için kartlar HTML olarak verildi; tarayıcıda açıp ekran görüntüsü alabilirsin.",
  );
}

/* ---------------- gazetecilik malzemesi ---------------- */

const BriefSchema = z.object({
  headline: z.string().min(5).max(160),
  summary: z.string().min(40).max(1800),
  findings: z.array(z.string().max(400)).max(8).default([]),
  open: z.array(z.string().max(300)).max(6).default([]),
  podcast: z.array(z.string().max(500)).min(2).max(10),
});
type Brief = z.infer<typeof BriefSchema>;

function research(mat: ProjectMaterial): TextItem[] {
  const items = pick(mat, ["researcher", "magazine_editor_in_chief", "essay_editor", "continuity_supervisor"], ["magazine"]);
  return (items.length ? items : mat.texts).filter((t, i, a) => a.indexOf(t) === i);
}

type Verified = { text: string; status: "Doğrulandı" | "Kısmen" | "Doğrulanmadı" | "İncelenmeli" };

function verify(s: string): Verified {
  const l = s.toLocaleLowerCase("tr");
  const status: Verified["status"] = /doğrulanamad|doğrulanmad|yanlış|teyit edilemed|çürütül|uydurma/.test(l)
    ? "Doğrulanmadı"
    : /kısmen|tartışmalı|çelişkili/.test(l)
      ? "Kısmen"
      : /doğrulandı|teyit edildi|✓|✅|birincil kaynak|resmî kayıt|resmi kayıt/.test(l)
        ? "Doğrulandı"
        : "İncelenmeli";
  return { text: s, status };
}

async function brief(mat: ProjectMaterial, o: ExportOpts): Promise<Brief> {
  const items = research(mat);
  const src = digest(items, 14_000);
  if (o.ai && src.length > 200) {
    const c = cached<Brief>(mat.project.id, "brief", src);
    const hit = c.get();
    if (hit) return hit;
    const ai = await aiJson(
      "Sen titiz bir araştırmacı gazetecisin. Verilen araştırma notlarından doğrulanmış bir dosya özeti çıkarırsın. Notlarda olmayan hiçbir bilgiyi ekleme; belirsiz olanı açık soru olarak yaz.",
      `Dosya: ${mat.project.title}\n\nNotlar:\n${src}\n\nŞu JSON'u döndür: {"headline": "haber başlığı", "summary": "2 paragraflık özet", "findings": ["temel bulgu (kaynağıyla)"], "open": ["açık soru / doğrulanmayı bekleyen iddia"], "podcast": ["3-6 dakikalık tek anlatıcılı Türkçe mini podcast metni, her öğe bir paragraf; giriş ve kapanış dahil, sade konuşma dili"]}`,
      (v) => BriefSchema.parse(v),
    );
    if (ai) {
      c.set(ai);
      return ai;
    }
  }
  const main = items[0];
  const all = items.map((t) => t.content).join("\n\n");
  const bullets = stripMd(all)
    .split("\n")
    .map((l) => l.replace(/^\s*[-*•\d.)]+\s*/, "").trim())
    .filter((l) => l.length > 50 && l.length < 300 && !/https?:/.test(l))
    .slice(0, 6);
  const summary = main ? firstSentences(main.content, 5, 1000) : mat.project.title;
  return {
    headline: (main && firstHeading(main.content)) || mat.project.title,
    summary,
    findings: bullets,
    open: [],
    podcast: [
      `Merhaba, ${mat.project.title} dosyasının kısa sesli özetine hoş geldiniz.`,
      summary,
      ...bullets.slice(0, 3),
      "Dosyanın tamamı, kaynakları ve kronolojisiyle birlikte rapor olarak yayımlandı. Dinlediğiniz için teşekkürler.",
    ],
  };
}

/* ============ Doğrulanmış Dosya Raporu (PDF + Markdown) ============ */

export async function exportDossier(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  const items = research(mat);
  if (!items.length) throw needText("Dosya raporu");
  const b = await brief(mat, o);
  const all = items.map((t) => t.content).join("\n\n");
  const chrono = chronology(all);
  const srcs = sources(all).map(verify);
  const dir = workDir(mat, "dosya");
  const badge = (s: Verified["status"]) => `<span class="b ${slug(s)}">${s}</span>`;
  const counts = (["Doğrulandı", "Kısmen", "İncelenmeli", "Doğrulanmadı"] as const).map((s) => [s, srcs.filter((x) => x.status === s).length] as const);
  const body = `
  <section class="page cover">
    <div class="kicker">Doğrulanmış dosya raporu · ${esc(today())}</div>
    <h1>${esc(b.headline)}</h1><div class="rule"></div>
    <div class="sum">${md(b.summary)}</div>
    <div class="stats">${counts.map(([s, n]) => `<div><b>${n}</b>${badge(s)}</div>`).join("")}<div><b>${chrono.length}</b><span class="b">Kronoloji kaydı</span></div></div>
  </section>
  ${b.findings.length ? `<section class="sec"><h2>Temel bulgular</h2><ol class="find">${b.findings.map((f) => `<li>${esc(f)}</li>`).join("")}</ol></section>` : ""}
  ${chrono.length ? `<section class="sec"><h2>Kronoloji</h2><table class="chrono"><thead><tr><th style="width:30mm">Tarih</th><th>Olay</th></tr></thead><tbody>${chrono.map((c) => `<tr><td><b>${esc(c.date)}</b></td><td>${esc(c.event)}</td></tr>`).join("")}</tbody></table></section>` : ""}
  <section class="sec"><h2>Kaynak notları</h2>${
    srcs.length
      ? `<table class="src"><thead><tr><th style="width:8mm">#</th><th>Kaynak</th><th style="width:27mm">Durum</th></tr></thead><tbody>${srcs.map((s, i) => `<tr><td>${i + 1}</td><td>${md(s.text).replace(/^<p>|<\/p>$/g, "")}</td><td>${badge(s.status)}</td></tr>`).join("")}</tbody></table>`
      : `<p class="muted">Metinlerde bağlantılı ya da "Kaynak:" ile işaretlenmiş kaynak bulunamadı. Kaynak Doğrulama becerisiyle araştırmacıdan kaynak listesi iste.</p>`
  }
  ${b.open.length ? `<h3>Açık sorular</h3><ul>${b.open.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  <p class="method">Yöntem: Durumlar, araştırma notlarındaki doğrulama ifadelerinden (ör. "doğrulandı", "teyit edilemedi", "kısmen") otomatik çıkarıldı. "İncelenmeli" işaretli kaynakları yayından önce birincil kaynaktan teyit edin.</p></section>
  <section class="page-break appendix"><h2>Ek: Araştırma notları</h2>${items.map((t) => `<div class="note"><div class="kicker">${esc(t.agentName)}${t.sealed ? " · onaylı" : " · taslak"}</div>${md(t.content)}</div>`).join("")}</section>
  ${colophon({ title: b.headline, kind: "Doğrulanmış dosya raporu", project: mat.project.title, signature: o.signature, rows: [["Kaynak", String(srcs.length)]] })}`;
  const css = `
  .cover h1{font-size:28pt;margin-top:10mm}.sum{font-size:11.5pt}
  .stats{display:grid;grid-template-columns:repeat(5,1fr);gap:4mm;margin-top:8mm}
  .stats div{border-top:2px solid ${C.ink};padding-top:2mm}.stats b{display:block;font:600 22pt "Fraunces",serif}
  .b{display:inline-block;font:700 7pt "Source Sans 3";letter-spacing:.08em;text-transform:uppercase;padding:1px 5px;border-radius:2px;background:${C.paper2};color:${C.muted}}
  .b.dogrulandi{background:#dfe6cf;color:#3f5a26}.b.kismen{background:#f4e2bd;color:#7a5413}.b.dogrulanmadi{background:#f1d2c9;color:#8b2c18}.b.incelenmeli{background:#e9e1d3;color:${C.muted}}
  .sec{margin-top:8mm}.find li{margin-bottom:2mm}
  .chrono td:first-child{white-space:nowrap;color:${C.rust}}
  .src td{font-size:8.5pt;word-break:break-word}
  .method{font-size:8.5pt;color:${C.muted};font-style:italic;margin-top:4mm}
  .page-break{break-before:page}.appendix .note{margin-bottom:6mm;font-size:9.5pt}`;
  const [pdf, note] = await printPdf(dir, "dosya-raporu", doc({ title: b.headline, size: "A4", css, body }));
  const mdText = [
    `# ${b.headline}`,
    "",
    `*Doğrulanmış dosya raporu · ${mat.project.title} · ${today()}*`,
    "",
    "## Özet",
    "",
    b.summary,
    "",
    b.findings.length ? `## Temel bulgular\n\n${b.findings.map((f, i) => `${i + 1}. ${f}`).join("\n")}\n` : "",
    chrono.length ? `## Kronoloji\n\n| Tarih | Olay |\n|---|---|\n${chrono.map((c) => `| ${c.date} | ${c.event.replace(/\|/g, "/")} |`).join("\n")}\n` : "",
    `## Kaynak notları\n\n${srcs.length ? `| # | Kaynak | Durum |\n|---|---|---|\n${srcs.map((s, i) => `| ${i + 1} | ${s.text.replace(/\|/g, "/")} | ${s.status} |`).join("\n")}` : "Kaynak bulunamadı."}\n`,
    b.open.length ? `## Açık sorular\n\n${b.open.map((x) => `- ${x}`).join("\n")}\n` : "",
    o.signature ? `---\n*${SIGN}*` : "",
  ]
    .filter(Boolean)
    .join("\n");
  fs.writeFileSync(path.join(dir, "dosya-raporu.md"), mdText);
  const zipName = `${slug(mat.project.title)}-dosya-raporu.zip`;
  fs.writeFileSync(
    path.join(dir, zipName),
    createZip([
      { name: pdf, data: fs.readFileSync(path.join(dir, pdf)) },
      { name: "dosya-raporu.md", data: Buffer.from(mdText) },
    ]),
  );
  return result(dir, zipName, note ?? `PDF ve Markdown birlikte: ${chrono.length} kronoloji kaydı, ${srcs.length} kaynak.`);
}

/* ============ E-posta bülteni özeti ============ */

export async function exportNewsletter(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  const items = research(mat);
  if (!items.length) throw needText("Bülten");
  const b = await brief(mat, o);
  const chrono = chronology(items.map((t) => t.content).join("\n\n"));
  const dir = workDir(mat, "bulten");
  const img = useImage(dir, mat.images[0] ?? null);
  const blocks = [
    ...(b.findings.length ? [{ title: "Öne çıkanlar", text: b.findings.slice(0, 5).map((f) => `• ${f}`).join("  "), img }] : []),
    ...(chrono.length ? [{ title: "Kısa kronoloji", text: chrono.slice(-5).map((c) => `${c.date}: ${c.event}`).join("  ·  ") }] : []),
    ...(b.open.length ? [{ title: "Hâlâ yanıt bekleyen sorular", text: b.open.join("  ·  ") }] : []),
  ];
  const html = newsletterHtml(b.headline, firstSentences(b.summary, 3, 520), blocks, o.signature, `${esc(mat.project.title)} dosyasının e-posta özeti.`);
  fs.writeFileSync(path.join(dir, "bulten.html"), html);
  const text = [
    b.headline.toLocaleUpperCase("tr-TR"),
    "",
    stripMd(b.summary),
    "",
    ...(b.findings.length ? ["ÖNE ÇIKANLAR", ...b.findings.map((f) => `- ${f}`), ""] : []),
    ...(chrono.length ? ["KRONOLOJİ", ...chrono.slice(-6).map((c) => `${c.date}: ${c.event}`), ""] : []),
    o.signature ? `— ${SIGN}` : "",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "bulten.txt"), text);
  fs.writeFileSync(path.join(dir, "bulten.md"), `# ${b.headline}\n\n${b.summary}\n\n${b.findings.map((f) => `- ${f}`).join("\n")}\n${o.signature ? `\n---\n*${SIGN}*\n` : ""}`);
  const zipName = `${slug(mat.project.title)}-e-bulten.zip`;
  const entries = ["bulten.html", "bulten.txt", "bulten.md"].map((n) => ({ name: n, data: fs.readFileSync(path.join(dir, n)) }));
  if (img) entries.push({ name: img, data: fs.readFileSync(path.join(dir, img)) });
  fs.writeFileSync(path.join(dir, zipName), createZip(entries));
  return result(dir, zipName, "HTML (e-posta istemcileri için tablo düzeni), düz metin ve Markdown sürümleri.");
}

/* ============ Mini podcast (.mp3) ============ */

export async function exportPodcast(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!research(mat).length) throw needText("Podcast");
  if (!(await hasFfmpeg())) throw new UserError("Podcast için FFmpeg gerekli. Linux: sudo apt install ffmpeg · Windows: winget install ffmpeg · macOS: brew install ffmpeg");
  const b = await brief(mat, o);
  const paras = b.podcast.map((p) => stripMd(p)).filter((p) => p.length > 3);
  if (o.signature) paras.push("Bu bülten Stüdyo OS ile üretildi.");
  // Uzun paragrafları cümle gruplarına böl (Edge-TTS tek istekte çok uzun metni sevmez)
  const chunks = paras.flatMap((p) => {
    const s = p.split(/(?<=[.!?…])\s+/);
    const out: string[] = [];
    let cur = "";
    for (const x of s) {
      if ((cur + " " + x).length > 420 && cur) {
        out.push(cur);
        cur = x;
      } else cur = cur ? `${cur} ${x}` : x;
    }
    if (cur) out.push(cur);
    return out;
  });
  const dir = workDir(mat, "podcast");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-pod-"));
  try {
    let parts;
    try {
      parts = await narrate(chunks, tmp, "kadın");
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    const inputs = parts.flatMap((p) => ["-i", p.file]);
    const filter =
      parts.map((_, i) => `[${i}:a]aresample=44100,apad=pad_dur=${i === 0 ? 0.9 : 0.55}[a${i}]`).join(";") +
      `;${parts.map((_, i) => `[a${i}]`).join("")}concat=n=${parts.length}:v=0:a=1,adelay=400|400,afade=t=in:d=0.3[out]`;
    const name = `${slug(mat.project.title)}-mini-podcast.mp3`;
    await ffmpeg([
      ...inputs,
      "-filter_complex", filter, "-map", "[out]",
      "-metadata", `title=${b.headline}`, "-metadata", `album=${mat.project.title}`, ...(o.signature ? ["-metadata", `comment=${SIGN}`] : []),
      "-c:a", "libmp3lame", "-b:a", "128k", path.join(dir, name),
    ]);
    fs.writeFileSync(path.join(dir, "metin.md"), `# ${b.headline} — mini podcast metni\n\n${paras.join("\n\n")}\n`);
    const total = parts.reduce((a, p) => a + p.duration + 0.55, 0);
    return result(dir, name, `≈${Math.max(1, Math.round(total / 60))} dakikalık tek anlatıcılı Türkçe özet (Edge-TTS · Emel). Metni klasördeki metin.md'de.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
