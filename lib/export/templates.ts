/**
 * Profesyonel çıktıların ortak HTML/CSS iskeleti: sıcak keten kâğıt, mürekkep, pas kırmızısı ve okr.
 * Yazı tipleri projenin içindeki Fraunces / Source Sans 3 dosyalarından gelir (internet gerekmez).
 * Her PDF'in son sayfası künyedir; "Stüdyo OS ile üretildi" imzası isteğe bağlıdır (varsayılan açık).
 */
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { ROOT } from "@/lib/paths";

export const C = { paper: "#f4ecdf", paper2: "#ebe0cd", ink: "#2a2420", muted: "#6f6256", rust: "#a8432c", ochre: "#c08a2e", sage: "#7d8a63", line: "#d7c8b0" };

function font(pkg: string, file: string): string | null {
  const p = path.join(/*turbopackIgnore: true*/ ROOT, "node_modules", "@fontsource-variable", pkg, "files", file);
  return fs.existsSync(/*turbopackIgnore: true*/ p) ? pathToFileURL(p).href : null;
}

const RANGE = {
  latin:
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext":
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF",
};

export function fontFaces(): string {
  const faces: [string, string, string, string][] = [
    ["Fraunces", "fraunces", "fraunces-latin-ext-full-normal.woff2", "normal"],
    ["Fraunces", "fraunces", "fraunces-latin-full-normal.woff2", "normal"],
    ["Fraunces", "fraunces", "fraunces-latin-ext-full-italic.woff2", "italic"],
    ["Fraunces", "fraunces", "fraunces-latin-full-italic.woff2", "italic"],
    ["Source Sans 3", "source-sans-3", "source-sans-3-latin-ext-wght-normal.woff2", "normal"],
    ["Source Sans 3", "source-sans-3", "source-sans-3-latin-wght-normal.woff2", "normal"],
    ["Source Sans 3", "source-sans-3", "source-sans-3-latin-ext-wght-italic.woff2", "italic"],
    ["Source Sans 3", "source-sans-3", "source-sans-3-latin-wght-italic.woff2", "italic"],
    ["Caveat", "caveat", "caveat-latin-ext-wght-normal.woff2", "normal"],
    ["Caveat", "caveat", "caveat-latin-wght-normal.woff2", "normal"],
  ];
  return faces
    .map(([fam, pkg, file, style]) => {
      const url = font(pkg, file);
      const range = file.includes("latin-ext") ? RANGE["latin-ext"] : RANGE.latin;
      return url ? `@font-face{font-family:"${fam}";src:url("${url}") format("woff2");font-style:${style};font-weight:100 900;font-display:block;unicode-range:${range};}` : "";
    })
    .join("\n");
}

/** Tek dosyalık HTML için: yazı tipleri base64 olarak gömülür (internet ve klasör gerekmez; ~300 KB). */
export function fontFacesEmbedded(): string {
  const faces: [string, string, string, string][] = [
    ["Fraunces", "fraunces", "fraunces-latin-ext-wght-normal.woff2", "normal"],
    ["Fraunces", "fraunces", "fraunces-latin-wght-normal.woff2", "normal"],
    ["Fraunces", "fraunces", "fraunces-latin-ext-wght-italic.woff2", "italic"],
    ["Fraunces", "fraunces", "fraunces-latin-wght-italic.woff2", "italic"],
    ["Source Sans 3", "source-sans-3", "source-sans-3-latin-ext-wght-normal.woff2", "normal"],
    ["Source Sans 3", "source-sans-3", "source-sans-3-latin-wght-normal.woff2", "normal"],
    ["Caveat", "caveat", "caveat-latin-ext-wght-normal.woff2", "normal"],
    ["Caveat", "caveat", "caveat-latin-wght-normal.woff2", "normal"],
  ];
  return faces
    .map(([fam, pkg, file, style]) => {
      const p = path.join(/*turbopackIgnore: true*/ ROOT, "node_modules", "@fontsource-variable", pkg, "files", file);
      if (!fs.existsSync(/*turbopackIgnore: true*/ p)) return "";
      const b64 = fs.readFileSync(/*turbopackIgnore: true*/ p).toString("base64");
      const range = file.includes("latin-ext") ? RANGE["latin-ext"] : RANGE.latin;
      return `@font-face{font-family:"${fam}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-style:${style};font-weight:100 900;font-display:swap;unicode-range:${range};}`;
    })
    .join("\n");
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(s: string): string {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
}

/** Ajan metinleri için küçük, güvenli Markdown → HTML çevirici */
export function md(src: string): string {
  const lines = src.replace(/\r/g, "").replace(/```[\s\S]*?```/g, (b) => b.replace(/^```.*$/gm, "")).split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let para: string[] = [];
  let table: string[][] = [];
  const flushP = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushL = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const flushT = () => {
    if (!table.length) return;
    const [head, ...rows] = table;
    out.push(
      `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`,
    );
    table = [];
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(l)) {
      flushP();
      flushL();
      if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
      table.push(l.trim().slice(1, -1).split("|").map((c) => c.trim()));
      continue;
    }
    flushT();
    const h = l.match(/^(#{1,4})\s+(.+)$/);
    if (h) {
      flushP();
      flushL();
      const lv = Math.min(4, h[1].length + 1);
      out.push(`<h${lv}>${inline(h[2])}</h${lv}>`);
      continue;
    }
    const li = l.match(/^\s*([-*•]|\d+[.)])\s+(.+)$/);
    if (li) {
      flushP();
      const kind = /\d/.test(li[1]) ? "ol" : "ul";
      if (list !== kind) {
        flushL();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline(li[2])}</li>`);
      continue;
    }
    if (/^>\s?/.test(l)) {
      flushP();
      flushL();
      out.push(`<blockquote>${inline(l.replace(/^>\s?/, ""))}</blockquote>`);
      continue;
    }
    if (/^---+$/.test(l.trim())) {
      flushP();
      flushL();
      out.push("<hr/>");
      continue;
    }
    if (!l.trim()) {
      flushP();
      flushL();
      continue;
    }
    flushL();
    para.push(l.trim());
  }
  flushP();
  flushL();
  flushT();
  return out.join("\n");
}

export const BASE_CSS = `
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:${C.paper};color:${C.ink};font-family:"Source Sans 3","Segoe UI",Arial,sans-serif;font-size:10.5pt;line-height:1.55}
h1,h2,h3,h4,.serif{font-family:"Fraunces",Georgia,"Times New Roman",serif;font-weight:560;letter-spacing:-.01em;line-height:1.15;margin:0 0 .5em}
h1{font-size:30pt}h2{font-size:19pt}h3{font-size:13.5pt}h4{font-size:11.5pt}
p{margin:0 0 .7em}
a{color:${C.rust}}
code{font-size:.92em;background:${C.paper2};padding:0 .25em;border-radius:2px}
blockquote{margin:.8em 0;padding:.2em 0 .2em 1em;border-left:3px solid ${C.ochre};font-family:"Fraunces",Georgia,serif;font-style:italic;color:${C.muted}}
table{width:100%;border-collapse:collapse;margin:.6em 0 1em;font-size:9pt}
th{font-weight:650;text-align:left;border-bottom:1.5px solid ${C.ink};padding:4px 6px}
td{border-bottom:1px solid ${C.line};padding:4px 6px;vertical-align:top}
hr{border:0;border-top:1px solid ${C.line};margin:1em 0}
ul,ol{margin:.2em 0 .8em;padding-left:1.2em}
li{margin:.15em 0}
.page{page-break-after:always;break-after:page;position:relative}
.page:last-child{page-break-after:auto;break-after:auto}
.kicker{font-size:8pt;letter-spacing:.22em;text-transform:uppercase;color:${C.rust};font-weight:650;margin-bottom:.6em}
.muted{color:${C.muted}}
.rule{height:2px;background:${C.ink};margin:.4em 0 1em}
.thin{height:1px;background:${C.line};margin:.8em 0}
img{max-width:100%;display:block}
.colophon{display:flex;flex-direction:column;justify-content:flex-end}
.colophon dl{display:grid;grid-template-columns:34mm 1fr;gap:3px 10px;font-size:9pt;margin:0 0 10mm}
.colophon dt{color:${C.muted}}
.imza{display:flex;align-items:center;gap:8px;font-family:"Fraunces",Georgia,serif;font-style:italic;color:${C.muted};font-size:9.5pt;border-top:1px solid ${C.line};padding-top:8px}
.imza i{display:inline-block;width:9px;height:9px;border-radius:50%;background:${C.rust}}
`;

export interface DocOpts {
  title: string;
  /** "A4" dikey, "A4 landscape", ya da 16:9 sunum sayfası */
  size: "A4" | "A4 landscape" | "slide";
  /** Akan sayfaların iç boşluğu (kâğıt rengi kenarlara kadar uzansın diye @page kenar boşluğu 0'dır) */
  margin?: string;
  css?: string;
  /** Kenar boşluksuz tam sayfa bölüm (ör. dergi kapağı); akışın önüne konur */
  bleed?: string;
  body: string;
}

export function doc(o: DocOpts): string {
  const size = o.size === "slide" ? "297mm 167mm" : o.size;
  const pad = o.size === "slide" ? "0" : (o.margin ?? "18mm 17mm 18mm 17mm");
  const [pt, , pb] = pad.split(/\s+/).concat(pad, pad);
  const pageH = o.size === "A4" ? 297 : o.size === "A4 landscape" ? 210 : 167;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>
${fontFaces()}
@page{size:${size};margin:0}
${BASE_CSS}
html{background:${C.paper}}
.flow{padding:${pad};box-decoration-break:clone;-webkit-box-decoration-break:clone}
.colophon{break-before:page;min-height:calc(${pageH}mm - ${pt} - ${pb} - 1mm)}
.bleed{width:100%;height:${pageH}mm;overflow:hidden;break-after:page;position:relative}
${o.css ?? ""}
</style></head><body>${o.bleed ?? ""}${o.size === "slide" ? o.body : `<div class="flow">${o.body}</div>`}</body></html>`;
}

export function colophon(o: { title: string; kind: string; project: string; signature: boolean; rows?: [string, string][] }): string {
  const date = new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  const rows: [string, string][] = [["Eser", o.title], ["Tür", o.kind], ["Proje", o.project], ["Tarih", date], ...(o.rows ?? [])];
  return `<section class="page colophon"><div>
  <div class="kicker">Künye</div>
  <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd style="margin:0">${esc(v)}</dd>`).join("")}</dl>
  ${o.signature ? `<div class="imza"><i></i>Stüdyo OS ile üretildi · bağımsız film, animasyon &amp; kültür evi · başyaratıcılar Esat Kaya &amp; Ahmet Argiş</div>` : ""}
  </div></section>`;
}
