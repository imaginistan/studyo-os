/**
 * Etkileşimli Okuma ve İzleme Odası — sunucusuz, tek dosyalık .html kit.
 * Metin, storyboard kareleri (sıkıştırılmış JPEG, base64) ve Edge-TTS seslendirmeleri (mono MP3, base64)
 * dosyanın içine gömülür; internet gerekmez. Okuyucu paragraflara not yazar ve
 * "Geri Bildirim Notlarını İndir (.json)" ile Stüdyo OS'a geri yollar.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { UserError } from "@/lib/studio/service";
import { works } from "@/lib/studio/orchestrator";
import { ffmpeg, hasFfmpeg } from "@/lib/media/ffmpeg";
import { listMedia, mediaFilePath } from "@/lib/media/store";
import { imageFile, type ProjectMaterial } from "./content";
import { result, slug, workDir, type ExportOpts, type ExportResult } from "./common";
import { C, esc, fontFacesEmbedded, md } from "./templates";

import { READER_FORMAT } from "@/lib/studio/reader-notes";
import { PLATFORM_LABEL, getSupport, type SupportConfig } from "@/lib/studio/support";
import { CREATORS_LINE, SITE, SITE_URL } from "@/lib/credits";

/** Okuma Odası arayüz metinleri (dosyanın içine gömülür; internetsiz çalışır) */
const UI = {
  tr: {
    htmlLang: "tr", room: "Okuma Odası", reader: "Okuyucu", readerPh: "adın (isteğe bağlı)", notes: "not", download: "Geri Bildirim Notlarını İndir (.json)",
    downloadTitle: "Notlarını Stüdyo OS'a geri gönder",
    intro: "Bu bir okuma ve izleme odası. Herhangi bir paragrafın yanındaki <b>✎</b> işaretine dokunup notunu yaz; bitince sağ üstten notlarını indirip stüdyoya gönder. Notların bu tarayıcıda saklanır, internet gerekmez.",
    sealed: "mühürlü", draft: "taslak", soundRoom: "Ses odası", voiceovers: "Seslendirmeler", frames: "Kareler", sec: "sn",
    made: "Stüdyo OS ile üretildi", creators: "başyaratıcılar", close: "Kapat", prev: "Önceki", next: "Sonraki",
    types: { film: "Film", animation: "Animasyon", magazine: "Dergi", other: "Eser" }, modes: { AUTEUR: "Auteur", YAYIN: "Yayın" },
    noteTitle: "Bu paragrafa not yaz", notePh: "Notun… (ör. Bu replik fazla açıklayıcı)", del: "Sil", save: "Kaydet", saved: "kaydedildi", noteSaved: "Not kaydedildi",
    noNotes: "Henüz not yok: bir paragrafın yanındaki ✎ işaretine dokun.", downloaded: "not indirildi. Dosyayı stüdyoya geri gönder.", locale: "tr-TR",
    supportKicker: "Doğrudan destek · %0 komisyon", supportDefault: "Bu esere doğrudan destek ol",
    supportFine: "Bu bağlantılar doğrudan sanatçıya gider. Stüdyo OS aracılık etmez, para tutmaz, komisyon almaz.",
    goal: "Üretim hedefi", raised: "toplandı", of: "/", transfer: "Havale", holder: "Alıcı", copy: "Kopyala", copied: "IBAN kopyalandı",
  },
  en: {
    htmlLang: "en", room: "Reading Room", reader: "Reader", readerPh: "your name (optional)", notes: "notes", download: "Download feedback notes (.json)",
    downloadTitle: "Send your notes back to Stüdyo OS",
    intro: "This is a reading and viewing room. Tap the <b>✎</b> mark next to any paragraph to write a note; when you are done, download your notes from the top right and send them back to the studio. Notes are kept in this browser; no internet needed.",
    sealed: "sealed", draft: "draft", soundRoom: "Sound room", voiceovers: "Voice-overs", frames: "Frames", sec: "s",
    made: "Made with Stüdyo OS", creators: "lead creators", close: "Close", prev: "Previous", next: "Next",
    types: { film: "Film", animation: "Animation", magazine: "Magazine", other: "Work" }, modes: { AUTEUR: "Auteur", YAYIN: "Broadcast" },
    noteTitle: "Write a note on this paragraph", notePh: "Your note… (e.g. This line explains too much)", del: "Delete", save: "Save", saved: "saved", noteSaved: "Note saved",
    noNotes: "No notes yet: tap the ✎ mark next to a paragraph.", downloaded: "notes downloaded. Send the file back to the studio.", locale: "en-GB",
    supportKicker: "Direct support · 0% commission", supportDefault: "Support this work directly",
    supportFine: "These links go straight to the artist. Stüdyo OS is not an intermediary, holds no money and takes no commission.",
    goal: "Production goal", raised: "raised", of: "of", transfer: "Bank transfer", holder: "Account holder", copy: "Copy", copied: "IBAN copied",
  },
} as const;
type Ui = (typeof UI)["tr"] | (typeof UI)["en"];

/** Dayanışma bloğu: yalnızca sanatçının kendi bağlantıları; dosyada hiçbir izleyici/ödeme kodu yoktur. */
function supportHtml(cfg: SupportConfig, u: Ui): string {
  if (!cfg.enabled) return "";
  const links = cfg.links.filter((l) => /^https:\/\/[^\s"'<>]+$/.test(l.url));
  if (!links.length && !cfg.iban && !cfg.goal) return "";
  const pct = cfg.target && cfg.target > 0 && cfg.raised !== undefined ? Math.max(0, Math.min(100, Math.round((cfg.raised / cfg.target) * 100))) : null;
  const money = (n: number) => `${n.toLocaleString(u.locale)} ${esc(cfg.currency)}`;
  return `<section class="destek" id="destek">
    <div class="kicker">${esc(u.supportKicker)}</div>
    <h2>${esc(cfg.heading || u.supportDefault)}</h2>
    ${cfg.goal ? `<p class="hedef"><span>${esc(u.goal)}</span>${esc(cfg.goal)}</p>` : ""}
    ${pct !== null ? `<div class="ilerleme" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><p class="ilerleme-yazi">${money(cfg.raised ?? 0)} ${esc(u.raised)} · ${esc(u.of)} ${money(cfg.target ?? 0)} (${pct}%)</p>` : ""}
    ${links.length ? `<div class="destek-baglanti">${links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label || PLATFORM_LABEL[l.platform])} ↗</a>`).join("")}</div>` : ""}
    ${cfg.iban ? `<div class="iban"><span>${esc(u.transfer)}</span><code id="iban">${esc(cfg.iban.toUpperCase().replace(/\s+/g, " "))}</code>${cfg.holder ? `<small>${esc(u.holder)}: ${esc(cfg.holder)}</small>` : ""}<button type="button" id="iban-kopya">${esc(u.copy)}</button></div>` : ""}
    ${cfg.note ? `<p class="destek-not">${esc(cfg.note)}</p>` : ""}
    <p class="ince">${esc(u.supportFine)}</p>
  </section>`;
}

/** Mesajlaşma uygulamalarında rahat paylaşılsın: toplam gömülü medya için üst sınır */
const MEDIA_BUDGET = 14 * 1024 * 1024;
const MAX_FRAMES = 16;
const MAX_AUDIO = 8;

export interface Section {
  id: string;
  taskId: string | null;
  title: string;
  agent: string;
  agentId: string | null;
  sealed: boolean;
  html: string;
  audio: { title: string; src: string; dur: number | null }[];
}
export interface Frame {
  src: string;
  title: string;
  caption: string;
}

/* ---------------- metin → HTML ---------------- */

/** Senaryo (fountain) bloklarını okunur sahne düzenine çevirir; ses/görsel istem bloklarını atar. */
export function bodyHtml(src: string): string {
  const parts: string[] = [];
  const re = /```(\w*)\n?([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push(md(src.slice(last, m.index)));
    const lang = m[1].toLowerCase();
    if (lang === "fountain" || lang === "senaryo") parts.push(fountainHtml(m[2]));
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push(md(src.slice(last)));
  return parts.join("\n");
}

function fountainHtml(raw: string): string {
  const blocks = raw.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out: string[] = [];
  for (const b of blocks) {
    const lines = b.split("\n");
    const first = lines[0].trim();
    if (/^\.?(İÇ|DIŞ|IÇ|INT|EXT|İÇ\/DIŞ)[.\s]/i.test(first) || (first.startsWith(".") && !first.startsWith(".."))) {
      out.push(`<p class="sc-h">${esc(first.replace(/^\./, ""))}</p>`);
      if (lines.length > 1) out.push(`<p class="sc-a">${esc(lines.slice(1).join(" "))}</p>`);
    } else if (lines.length > 1 && /^[A-ZÇĞİÖŞÜ0-9 .'’()-]{2,40}$/.test(first) && first === first.toLocaleUpperCase("tr-TR")) {
      const [who, ...rest] = lines;
      const paren = rest.length && /^\(.*\)$/.test(rest[0].trim()) ? rest.shift()! : "";
      out.push(`<p class="sc-d"><span class="who">${esc(who.trim())}</span>${paren ? `<span class="par">${esc(paren.trim())}</span>` : ""}${esc(rest.join(" ").trim())}</p>`);
    } else out.push(`<p class="sc-a">${esc(lines.join(" "))}</p>`);
  }
  return `<div class="senaryo">${out.join("\n")}</div>`;
}

/* ---------------- medya sıkıştırma ---------------- */

async function compressImage(src: string, tmp: string, canFf: boolean): Promise<Buffer | null> {
  if (!fs.existsSync(src)) return null;
  if (canFf) {
    const out = path.join(tmp, `${randomUUID()}.jpg`);
    try {
      await ffmpeg(["-i", src, "-vf", "scale='min(960,iw)':-2", "-q:v", "7", "-frames:v", "1", out], 60_000);
      return fs.readFileSync(out);
    } catch {}
  }
  const b = fs.readFileSync(src);
  return b.length < 450 * 1024 ? b : null;
}

async function compressAudio(src: string, tmp: string, canFf: boolean): Promise<Buffer | null> {
  if (!fs.existsSync(src)) return null;
  if (canFf) {
    const out = path.join(tmp, `${randomUUID()}.mp3`);
    try {
      await ffmpeg(["-i", src, "-vn", "-ac", "1", "-ar", "24000", "-b:a", "40k", out], 120_000);
      return fs.readFileSync(out);
    } catch {}
  }
  const b = fs.readFileSync(src);
  return b.length < 1.5 * 1024 * 1024 ? b : null;
}

const mimeOf = (f: string) => (/\.png$/i.test(f) ? "image/png" : /\.webp$/i.test(f) ? "image/webp" : "image/jpeg");

/* ---------------- dışa aktarma ---------------- */

export async function exportReadingRoom(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  const d = getDb();
  const sealed = works(mat.project.id).reverse(); // eskiden yeniye: okuma sırası
  const agents = new Map(d.select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).all().map((a) => [a.id, a.name]));
  let base: Omit<Section, "html" | "audio" | "id">[] & { content: string; messageId: string | null }[] = sealed.map((w) => ({
    taskId: w.taskId,
    title: w.title,
    agent: w.agent,
    agentId: w.agentId,
    sealed: true,
    content: w.content,
    messageId: w.messageId,
  }));
  if (!base.length)
    base = mat.texts.slice(-8).map((t) => ({ taskId: null, title: t.title, agent: t.agentName, agentId: t.agentId || null, sealed: false, content: t.content, messageId: null }));
  if (!base.length) throw new UserError("Okuma Odası için en az bir metin gerekli: bir ajana sahne, sinopsis ya da yazı yazdır (tercihen mühürle).");

  const dir = workDir(mat, "okuma");
  const tmp = path.join(dir, ".gecici");
  fs.mkdirSync(tmp, { recursive: true });
  const canFf = await hasFfmpeg();
  let budget = MEDIA_BUDGET;
  let skipped = 0;
  const b64 = (buf: Buffer, mime: string) => {
    if (buf.length > budget) {
      skipped++;
      return null;
    }
    budget -= buf.length;
    return `data:${mime};base64,${buf.toString("base64")}`;
  };

  try {
    // Seslendirmeleri ilgili bölüme bağla (mesaj → görev)
    const voices = listMedia(mat.project.id, "voice").slice(0, 40);
    const msgIds = voices.map((v) => v.sourceMessageId).filter(Boolean) as string[];
    const msgTask = new Map<string, string | null>();
    if (msgIds.length)
      for (const m of d.select({ id: schema.messages.id, att: schema.messages.attachmentsJson }).from(schema.messages).where(inArray(schema.messages.id, msgIds)).all())
        msgTask.set(m.id, ((m.att ?? {}) as { taskId?: string | null }).taskId ?? null);

    const sections: Section[] = [];
    let audioCount = 0;
    for (let i = 0; i < base.length; i++) {
      const b = base[i];
      const audio: Section["audio"] = [];
      const mine = voices.filter((v) => (b.taskId && msgTask.get(v.sourceMessageId ?? "") === b.taskId) || (b.messageId && v.sourceMessageId === b.messageId));
      for (const v of mine.slice(0, 2)) {
        if (audioCount >= MAX_AUDIO) break;
        const buf = await compressAudio(mediaFilePath("voice", v.file), tmp, canFf);
        const src = buf && b64(buf, "audio/mpeg");
        if (src) {
          audio.push({ title: v.title || "Seslendirme", src, dur: v.durationSec });
          audioCount++;
        }
      }
      sections.push({ id: `s${i + 1}`, taskId: b.taskId, title: b.title, agent: b.agent || agents.get(b.agentId ?? "") || "Stüdyo", agentId: b.agentId, sealed: b.sealed, html: bodyHtml(b.content), audio });
    }
    // Bölüme bağlanamayan seslendirmeler en sona "Ses odası" olarak
    const used = new Set(sections.flatMap((s) => s.audio.map((a) => a.src)));
    const loose: Section["audio"] = [];
    if (!used.size)
      for (const v of voices.slice(0, MAX_AUDIO)) {
        const buf = await compressAudio(mediaFilePath("voice", v.file), tmp, canFf);
        const src = buf && b64(buf, "audio/mpeg");
        if (src) loose.push({ title: v.title || "Seslendirme", src, dur: v.durationSec });
      }

    // Storyboard: son çekim planının kareleri; yoksa projenin görselleri
    const frames: Frame[] = [];
    const planned = mat.plan?.plan.scenes ?? [];
    const imgs = mat.planImages.some(Boolean)
      ? mat.planImages.map((im, i) => ({ im, title: planned[i]?.title ?? `Kare ${i + 1}`, caption: planned[i]?.shot ?? "" }))
      : mat.images.slice(0, MAX_FRAMES).map((im, i) => ({ im, title: `Kare ${i + 1}`, caption: im.prompt.slice(0, 160) }));
    for (const f of imgs.slice(0, MAX_FRAMES)) {
      if (!f.im) continue;
      const file = imageFile(f.im);
      const buf = await compressImage(file, tmp, canFf);
      const src = buf && b64(buf, canFf ? "image/jpeg" : mimeOf(file));
      if (src) frames.push({ src, title: f.title, caption: f.caption });
    }

    const exportId = randomUUID();
    const html = page({ mat, sections, loose, frames, exportId, signature: o.signature, lang: o.lang ?? "tr", support: getSupport(mat.project.id) });
    const name = `${slug(mat.project.title)}-okuma-odasi.html`;
    fs.writeFileSync(path.join(dir, name), html);
    const kb = Math.round(Buffer.byteLength(html) / 1024);
    const parts = [
      `${sections.length} bölüm`,
      frames.length ? `${frames.length} kare` : "",
      audioCount + loose.length ? `${audioCount + loose.length} seslendirme` : "",
    ].filter(Boolean);
    const note = `${parts.join(" · ")} · ${kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`}. Dosyayı WhatsApp, Telegram ya da e-postayla gönder; okuyucu tarayıcıda açıp notlarını .json olarak geri yollar.${
      skipped ? ` Dosya hafif kalsın diye ${skipped} medya dışarıda bırakıldı.` : ""
    }${!canFf ? " FFmpeg bulunamadığı için görseller sıkıştırılamadı; büyük olanlar atlandı." : ""}`;
    return result(dir, name, note);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ---------------- sayfa ---------------- */

export function page(x: { mat: Pick<ProjectMaterial, "project">; sections: Section[]; loose: Section["audio"]; frames: Frame[]; exportId: string; signature: boolean; lang?: "tr" | "en"; support?: SupportConfig }): string {
  const p = x.mat.project;
  const u: Ui = UI[x.lang ?? "tr"];
  const meta = {
    tur: READER_FORMAT,
    surum: 1,
    eser: { exportId: x.exportId, projectId: p.id, projectTitle: p.title, olusturma: new Date().toISOString() },
    bolumler: x.sections.map((s) => ({ id: s.id, taskId: s.taskId, baslik: s.title, ajan: s.agent, ajanId: s.agentId })),
  };
  const toc = x.sections.map((s) => `<a href="#${s.id}">${esc(s.title)}</a>`).join("");
  const audio = (a: Section["audio"]) =>
    a
      .map(
        (t) =>
          `<figure class="ses"><figcaption><span class="mic">◉</span> ${esc(t.title)}${t.dur ? ` <small>${Math.round(t.dur)} ${u.sec}</small>` : ""}</figcaption><audio controls preload="none" src="${t.src}"></audio></figure>`,
      )
      .join("");
  const storyboard = x.frames.length
    ? `<section class="kareler" id="storyboard"><div class="kicker">Storyboard</div><h2>${u.frames}</h2>
      <div class="serit">${x.frames
        .map(
          (f, i) =>
            `<button class="kare" data-i="${i}" aria-label="${esc(f.title)}"><img loading="lazy" src="${f.src}" alt="${esc(f.title)}"><span>${String(i + 1).padStart(2, "0")} · ${esc(f.title)}</span></button>`,
        )
        .join("")}</div></section>`
    : "";
  return `<!DOCTYPE html><html lang="${u.htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)} · ${u.room}</title>
<meta name="generator" content="Stüdyo OS">
<style>${fontFacesEmbedded()}${ROOM_CSS}</style></head>
<body>
<div class="ust">
  <span class="marka">Stüdyo OS <i>· ${u.room}</i></span>
  <label class="okuyucu">${u.reader} <input id="okuyucu" placeholder="${esc(u.readerPh)}" autocomplete="name"></label>
  <span id="sayac" class="sayac">0 ${u.notes}</span>
  <button id="indir" class="indir" title="${esc(u.downloadTitle)}">${u.download}</button>
</div>
<main>
  <header class="kapak">
    <div class="kicker">${p.type === "film" ? u.types.film : p.type === "animation" ? u.types.animation : p.type === "magazine" ? u.types.magazine : u.types.other} · ${p.mode === "AUTEUR" ? u.modes.AUTEUR : u.modes.YAYIN} · ${esc(new Date().toLocaleDateString(u.locale, { day: "numeric", month: "long", year: "numeric" }))}</div>
    <h1>${esc(p.title)}</h1>
    <p class="giris">${u.intro}</p>
    ${x.sections.length > 1 ? `<nav class="icindekiler">${toc}${x.frames.length ? `<a href="#storyboard">Storyboard</a>` : ""}</nav>` : ""}
  </header>
  ${x.sections
    .map(
      (s) => `<section class="bolum" id="${s.id}" data-task="${esc(s.taskId ?? "")}" data-title="${esc(s.title)}" data-agent="${esc(s.agent)}" data-agent-id="${esc(s.agentId ?? "")}">
    <div class="kicker">${esc(s.agent)}${s.sealed ? ` · <span class="muhur">${u.sealed}</span>` : ` · ${u.draft}`}</div>
    <h2>${esc(s.title)}</h2>
    ${audio(s.audio)}
    <div class="metin">${s.html}</div>
  </section>`,
    )
    .join("\n")}
  ${x.loose.length ? `<section class="bolum ses-odasi"><div class="kicker">${u.soundRoom}</div><h2>${u.voiceovers}</h2>${audio(x.loose)}</section>` : ""}
  ${storyboard}
  ${x.support ? supportHtml(x.support, u) : ""}
  <footer class="kunye">${x.signature ? `<span class="muhur-dot"></span><em>${u.made}</em> · ${u.creators} ${esc(CREATORS_LINE)} · <a href="${SITE_URL}">${SITE}</a>` : esc(p.title)}</footer>
</main>
<div id="isik" class="isik" hidden><button class="kapat" aria-label="${u.close}">×</button><button class="onceki" aria-label="${u.prev}">‹</button><figure><img alt=""><figcaption></figcaption></figure><button class="sonraki" aria-label="${u.next}">›</button></div>
<script id="dil" type="application/json">${JSON.stringify({ notes: u.notes, noteTitle: u.noteTitle, notePh: u.notePh, del: u.del, save: u.save, saved: u.saved, noteSaved: u.noteSaved, noNotes: u.noNotes, downloaded: u.downloaded, locale: u.locale, copied: u.copied }).replace(/</g, "\\u003c")}</script>
<script id="eser-bilgisi" type="application/json">${JSON.stringify(meta).replace(/</g, "\\u003c")}</script>
<script id="kare-bilgisi" type="application/json">${JSON.stringify(x.frames.map((f) => ({ t: f.title, c: f.caption }))).replace(/</g, "\\u003c")}</script>
<script>${ROOM_JS}</script>
</body></html>`;
}

const ROOM_CSS = `
:root{--keten:${C.paper};--keten2:${C.paper2};--murekkep:${C.ink};--soluk:${C.muted};--pas:${C.rust};--okr:${C.ochre};--cizgi:${C.line};--ceviz:#3a2a1f}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:70px}
body{margin:0;color:var(--murekkep);font:18px/1.65 "Source Sans 3","Segoe UI",Arial,sans-serif;
  background:var(--ceviz) radial-gradient(130% 90% at 50% -10%,#5a4232 0%,#3a2a1f 55%,#271c15 100%) fixed}
.ust{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:14px;padding:10px 18px;background:rgba(39,28,21,.92);backdrop-filter:blur(6px);color:#efe4d2;border-bottom:1px solid rgba(255,255,255,.08)}
.marka{font-family:"Fraunces",Georgia,serif;font-size:18px;margin-right:auto;white-space:nowrap}
.marka i{opacity:.65;font-style:italic}
.okuyucu{font-size:13px;opacity:.85;display:flex;align-items:center;gap:6px}
.okuyucu input{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);color:#fff;border-radius:6px;padding:4px 8px;width:150px;font:inherit}
.sayac{font-size:13px;opacity:.7;white-space:nowrap}
.indir{background:var(--okr);color:#22180f;border:0;border-radius:7px;padding:7px 12px;font:600 14px "Source Sans 3",Arial,sans-serif;cursor:pointer;white-space:nowrap}
.indir:hover{filter:brightness(1.08)}
main{max-width:860px;margin:28px auto 60px;background:var(--keten) repeating-linear-gradient(0deg,rgba(90,70,50,.025) 0 1px,transparent 1px 3px);
  box-shadow:0 30px 60px rgba(0,0,0,.45),0 0 0 1px rgba(0,0,0,.2);border-radius:3px;padding:64px 84px 40px;position:relative}
.kicker{font:700 12px "Source Sans 3",Arial,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:var(--pas)}
.muhur{color:var(--okr)}
h1,h2,h3,h4{font-family:"Fraunces",Georgia,serif;font-weight:560;letter-spacing:-.01em;line-height:1.12}
h1{font-size:52px;margin:.25em 0 .3em}
h2{font-size:32px;margin:.2em 0 .6em}
h3{font-size:22px}
.giris{color:var(--soluk);font-size:17px;max-width:620px}
.icindekiler{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:18px;padding-top:14px;border-top:1px solid var(--cizgi)}
.icindekiler a{color:var(--murekkep);text-decoration:none;font-family:"Fraunces",Georgia,serif;border-bottom:1px solid var(--okr)}
.bolum{border-top:2px solid var(--murekkep);margin-top:46px;padding-top:18px}
.metin>*,.senaryo>p{position:relative}
.metin p,.metin li,.metin blockquote,.senaryo p{transition:background .2s}
blockquote{margin:1em 0;padding:.2em 0 .2em 1em;border-left:3px solid var(--okr);font-family:"Fraunces",Georgia,serif;font-style:italic;color:var(--soluk)}
table{border-collapse:collapse;width:100%;font-size:15px}td,th{border-bottom:1px solid var(--cizgi);padding:4px 6px;text-align:left}
code{background:var(--keten2);padding:0 .25em;border-radius:2px}
.senaryo{font-family:"Courier Prime","Courier New",monospace;font-size:16.5px;line-height:1.5;background:#fbf6ec;border:1px solid var(--cizgi);padding:22px 30px;margin:1em 0;box-shadow:0 4px 12px rgba(60,40,20,.08)}
.sc-h{font-weight:700;text-transform:uppercase;margin:1.1em 0 .5em}
.sc-h:first-child{margin-top:0}
.sc-a{margin:0 0 .8em}
.sc-d{margin:0 0 .8em 18%;max-width:60%}
.sc-d .who{display:block;margin-left:18%;text-transform:uppercase}
.sc-d .par{display:block;margin-left:9%;font-style:italic}
.ses{margin:0 0 16px;padding:10px 12px;background:var(--keten2);border-radius:8px;border:1px solid var(--cizgi)}
.ses figcaption{font-size:14px;color:var(--soluk);margin-bottom:6px}
.ses .mic{color:var(--pas)}
.ses audio{width:100%}
/* not alma */
.not-ac{position:absolute;left:-44px;top:2px;width:28px;height:28px;border-radius:50%;border:1px solid var(--cizgi);background:var(--keten);color:var(--soluk);
  font-size:15px;line-height:26px;text-align:center;cursor:pointer;opacity:0;transition:opacity .15s}
.metin>*:hover>.not-ac,.senaryo>p:hover>.not-ac,.not-ac:focus,.var>.not-ac{opacity:1}
.var>.not-ac{background:var(--okr);color:#22180f;border-color:var(--okr)}
.var{background:linear-gradient(90deg,rgba(192,138,46,.13),transparent 70%)}
.not-kutu{margin:8px 0 14px;padding:10px 12px 10px;background:#fff6d9;border:1px solid #e3cf95;border-radius:4px;box-shadow:0 3px 8px rgba(80,60,20,.12);transform:rotate(-.25deg);font-family:"Source Sans 3",Arial,sans-serif;font-size:15.5px}
.not-kutu textarea{width:100%;min-height:64px;border:0;background:transparent;resize:vertical;font:22px/1.3 "Caveat",cursive;color:#3b2c12;outline:none}
.not-kutu .alt{display:flex;gap:10px;align-items:center;font-size:12.5px;color:#8a744a}
.not-kutu .alt button{border:0;background:none;color:var(--pas);cursor:pointer;font:inherit;padding:0}
.not-kutu .alt .kaydet{margin-left:auto;background:var(--murekkep);color:var(--keten);border-radius:5px;padding:3px 10px}
/* storyboard */
.kareler{border-top:2px solid var(--murekkep);margin-top:46px;padding-top:18px}
.serit{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.kare{border:0;padding:0;background:#1b1410;cursor:zoom-in;border-radius:3px;overflow:hidden;text-align:left;box-shadow:0 4px 10px rgba(0,0,0,.25)}
.kare img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block}
.kare span{display:block;padding:6px 9px;color:#efe4d2;font:13px "Source Sans 3",Arial,sans-serif}
.isik{position:fixed;inset:0;z-index:50;background:rgba(15,10,8,.94);display:flex;align-items:center;justify-content:center;gap:10px}
.isik[hidden]{display:none}
.isik figure{margin:0;max-width:min(1200px,86vw)}
.isik img{max-width:100%;max-height:78vh;display:block;margin:auto;border-radius:2px}
.isik figcaption{color:#efe4d2;text-align:center;margin-top:10px;font-family:"Fraunces",Georgia,serif}
.isik figcaption small{display:block;opacity:.65;font-family:"Source Sans 3",Arial,sans-serif;font-size:14px}
.isik button{background:none;border:0;color:#efe4d2;font-size:46px;cursor:pointer;padding:10px}
.isik .kapat{position:absolute;top:8px;right:16px;font-size:36px}
.kunye{margin-top:50px;border-top:1px solid var(--cizgi);padding-top:12px;color:var(--soluk);font-family:"Fraunces",Georgia,serif;font-style:italic;font-size:15px;display:flex;align-items:center;gap:8px}
.kunye em{color:var(--murekkep)}
.muhur-dot{width:12px;height:12px;border-radius:50%;background:var(--pas);display:inline-block}
.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--murekkep);color:var(--keten);padding:9px 16px;border-radius:8px;font-size:14px;z-index:60}
.kunye a{color:var(--soluk);margin-left:auto}
.destek{margin-top:46px;padding:22px 26px;border:2px solid var(--murekkep);background:var(--keten2);border-radius:2px;position:relative}
.destek h2{margin-bottom:.4em}
.hedef{font-family:"Fraunces",Georgia,serif;font-size:19px;margin:.2em 0 .8em}
.hedef span{display:block;font:700 11px "Source Sans 3",Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--soluk)}
.ilerleme{height:10px;background:rgba(0,0,0,.08);border-radius:5px;overflow:hidden}
.ilerleme i{display:block;height:100%;background:var(--pas)}
.ilerleme-yazi{font-size:14px;color:var(--soluk);margin:.4em 0 1em}
.destek-baglanti{display:flex;flex-wrap:wrap;gap:8px;margin:.6em 0}
.destek-baglanti a{background:var(--murekkep);color:var(--keten);text-decoration:none;padding:8px 14px;border-radius:6px;font:600 15px "Source Sans 3",Arial,sans-serif}
.destek-baglanti a:hover{background:var(--pas)}
.iban{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:.8em 0;font-size:15px}
.iban span{font-weight:700}
.iban code{font-size:15px;padding:3px 8px;letter-spacing:.04em}
.iban small{color:var(--soluk)}
.iban button{border:1px solid var(--cizgi);background:var(--keten);border-radius:5px;padding:3px 10px;cursor:pointer;font:inherit}
.destek-not{font-style:italic;color:var(--soluk)}
.destek .ince{font-size:13px;color:var(--soluk);margin:.8em 0 0}
@media (max-width:760px){
  body{font-size:17px}
  main{margin:0;padding:34px 22px 30px;border-radius:0}
  h1{font-size:38px}h2{font-size:26px}
  .okuyucu{display:none}
  .not-ac{opacity:.55;left:auto;right:-6px;top:-4px;width:24px;height:24px;line-height:22px;font-size:13px}
  .senaryo{padding:16px}
  .sc-d{margin-left:8%;max-width:84%}
  .indir{font-size:12.5px;padding:6px 9px}
}
@media print{.ust,.not-ac,.isik{display:none!important}body{background:#fff}main{box-shadow:none;margin:0}}
`;

/** Tarayıcı tarafı: paragraf kimlikleri, not kutuları, yerel saklama, JSON indirme, storyboard ışık kutusu. */
const ROOM_JS = `
(function(){
  var info=JSON.parse(document.getElementById('eser-bilgisi').textContent);
  var L=JSON.parse(document.getElementById('dil').textContent);
  var ib=document.getElementById('iban-kopya');if(ib)ib.onclick=function(){var v=document.getElementById('iban').textContent.replace(/\\s+/g,'');if(navigator.clipboard)navigator.clipboard.writeText(v).then(function(){toast(L.copied);});};
  var frames=JSON.parse(document.getElementById('kare-bilgisi').textContent);
  var KEY='studyo-okuma:'+info.eser.exportId;
  var state={okuyucu:'',notlar:{}};
  try{var s=JSON.parse(localStorage.getItem(KEY)||'null');if(s)state=s;}catch(e){}
  var save=function(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){}count();};
  var who=document.getElementById('okuyucu');who.value=state.okuyucu||'';who.oninput=function(){state.okuyucu=who.value;save();};
  var sayac=document.getElementById('sayac');
  function count(){var n=Object.keys(state.notlar).filter(function(k){return state.notlar[k].not.trim();}).length;sayac.textContent=n+' '+L.notes;}
  function toast(t){var d=document.createElement('div');d.className='toast';d.textContent=t;document.body.appendChild(d);setTimeout(function(){d.remove();},2600);}
  var blocks=[];
  document.querySelectorAll('.bolum').forEach(function(sec){
    var j=0;
    sec.querySelectorAll('.metin>p,.metin>blockquote,.metin>ul>li,.metin>ol>li,.metin>h3,.metin>h4,.senaryo>p').forEach(function(el){
      j++;var id=sec.id+'-p'+j;el.dataset.pid=id;blocks.push(el);
      var b=document.createElement('button');b.className='not-ac';b.type='button';b.textContent='✎';b.title=L.noteTitle;
      b.onclick=function(ev){ev.stopPropagation();open(el,sec);};
      el.appendChild(b);
      if(state.notlar[id]&&state.notlar[id].not.trim()){el.classList.add('var');render(el,sec,false);}
    });
  });
  function excerpt(el){var t=el.cloneNode(true);t.querySelectorAll('.not-ac').forEach(function(x){x.remove();});return t.textContent.replace(/\\s+/g,' ').trim().slice(0,240);}
  function render(el,sec,focus){
    var id=el.dataset.pid;var box=el.nextElementSibling;
    if(!box||!box.classList||!box.classList.contains('not-kutu')){
      box=document.createElement('div');box.className='not-kutu';
      box.innerHTML='<textarea></textarea><div class="alt"><span class="z"></span><button class="sil" type="button"></button><button class="kaydet" type="button"></button></div>';box.querySelector('textarea').placeholder=L.notePh;box.querySelector('.sil').textContent=L.del;box.querySelector('.kaydet').textContent=L.save;
      el.parentNode.insertBefore(box,el.nextSibling);
      var ta=box.querySelector('textarea');
      var commit=function(){var v=ta.value;if(!v.trim()){delete state.notlar[id];el.classList.remove('var');}else{state.notlar[id]={not:v,alinti:excerpt(el),bolum:sec.id,zaman:new Date().toISOString()};el.classList.add('var');}save();stamp();};
      var stamp=function(){var n=state.notlar[id];box.querySelector('.z').textContent=n?(L.saved+' · '+new Date(n.zaman).toLocaleTimeString(L.locale,{hour:'2-digit',minute:'2-digit'})):'';};
      ta.value=(state.notlar[id]&&state.notlar[id].not)||'';stamp();
      ta.addEventListener('input',function(){clearTimeout(ta._t);ta._t=setTimeout(commit,500);});
      box.querySelector('.kaydet').onclick=function(){commit();if(!ta.value.trim())box.remove();else toast(L.noteSaved);};
      box.querySelector('.sil').onclick=function(){ta.value='';commit();box.remove();};
    }
    if(focus)box.querySelector('textarea').focus();
  }
  function open(el,sec){render(el,sec,true);}
  count();
  document.getElementById('indir').onclick=function(){
    var notlar=[];
    blocks.forEach(function(el){var id=el.dataset.pid;var n=state.notlar[id];if(!n||!n.not.trim())return;
      var sec=document.getElementById(n.bolum)||el.closest('.bolum');
      notlar.push({id:info.eser.exportId+':'+id,paragraf:id,bolum:{id:sec.id,taskId:sec.dataset.task||null,baslik:sec.dataset.title,ajan:sec.dataset.agent,ajanId:sec.dataset.agentId||null},alinti:n.alinti,not:n.not.trim(),zaman:n.zaman});});
    if(!notlar.length){toast(L.noNotes);return;}
    var out={tur:info.tur,surum:info.surum,eser:info.eser,okuyucu:(state.okuyucu||'').trim()||null,indirildi:new Date().toISOString(),notlar:notlar};
    var blob=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
    var a=document.createElement('a');a.href=URL.createObjectURL(blob);
    var slug=(info.eser.projectTitle||'eser').toLocaleLowerCase('tr-TR').replace(/[^a-z0-9çğıöşü]+/g,'-').replace(/^-|-$/g,'');
    a.download=slug+'-okuyucu-notlari'+(state.okuyucu?'-'+state.okuyucu.toLocaleLowerCase('tr-TR').replace(/[^a-z0-9çğıöşü]+/g,'-'):'')+'.json';
    document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);
    toast(notlar.length+' '+L.downloaded);
  };
  // storyboard ışık kutusu
  var isik=document.getElementById('isik'),cur=0,thumbs=[].slice.call(document.querySelectorAll('.kare'));
  function show(i){if(!thumbs.length)return;cur=(i+thumbs.length)%thumbs.length;var im=thumbs[cur].querySelector('img');isik.querySelector('img').src=im.src;
    var f=frames[cur]||{};isik.querySelector('figcaption').innerHTML='';var t=document.createElement('span');t.textContent=String(cur+1).padStart(2,'0')+' · '+(f.t||'');var c=document.createElement('small');c.textContent=f.c||'';
    isik.querySelector('figcaption').append(t,c);isik.hidden=false;}
  thumbs.forEach(function(t,i){t.onclick=function(){show(i);};});
  isik.querySelector('.kapat').onclick=function(){isik.hidden=true;};
  isik.querySelector('.onceki').onclick=function(){show(cur-1);};
  isik.querySelector('.sonraki').onclick=function(){show(cur+1);};
  isik.onclick=function(e){if(e.target===isik)isik.hidden=true;};
  document.addEventListener('keydown',function(e){if(isik.hidden)return;if(e.key==='Escape')isik.hidden=true;if(e.key==='ArrowLeft')show(cur-1);if(e.key==='ArrowRight')show(cur+1);});
})();
`;
