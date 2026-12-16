/**
 * Yönetmen ve yapımcı çıktıları: Fountain senaryo, storyboard PDF, seslendirmeli animatik (.mp4),
 * pitch deck / lookbook PDF, sahne ve mekan dökümü (.csv).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { UserError } from "@/lib/studio/service";
import { ffmpeg, hasFfmpeg, titleFont, escFilter } from "@/lib/media/ffmpeg";
import { narrate } from "@/lib/media/tts";
import type { ImageMeta } from "@/lib/media/images";
import { createZip } from "./zip";
import {
  aiJson,
  digest,
  eighthsLabel,
  firstSentences,
  imageFile,
  parseScenes,
  pick,
  screenplayText,
  stripMd,
  toFountain,
  type ProjectMaterial,
  type SceneRow,
} from "./content";
import { C, colophon, doc, esc, md } from "./templates";
import { cached, csvCell, printPdf, result, today, useImage, workDir, type ExportOpts, type ExportResult } from "./common";

const NO_SCRIPT =
  "Bu projede henüz bir senaryo yok. Baş Senarist'ten sahne başlıklı (İÇ./DIŞ.) bir senaryo iste ya da kurgu masasında bir çekim planı hazırlat; sonra yeniden dene.";

/** Senaryo yoksa çekim planından Fountain üretmek için */
function planAsScript(mat: ProjectMaterial): string | null {
  const p = mat.plan?.plan;
  if (!p) return null;
  return p.scenes
    .map((s, i) => `.SAHNE ${i + 1} - ${s.title.toLocaleUpperCase("tr-TR")}\n\n${s.shot || s.title}\n${s.cast.length ? `\n(${s.cast.join(", ")})\n` : ""}`)
    .join("\n");
}

/* ============ Fountain ============ */

export async function exportFountain(mat: ProjectMaterial): Promise<ExportResult> {
  const sp = screenplayText(mat);
  const raw = sp?.text ?? planAsScript(mat);
  if (!raw) throw new UserError(NO_SCRIPT);
  const dir = workDir(mat, "fountain");
  const name = `${path.basename(dir).replace(/-fountain-.*$/, "")}.fountain`;
  fs.writeFileSync(path.join(dir, name), toFountain(mat.project.title, raw, sp?.source.agentName ? `${sp.source.agentName} · Stüdyo OS` : "Stüdyo OS"));
  return result(
    dir,
    name,
    sp ? undefined : "Senaryo bulunamadı; dosya çekim planının sahnelerinden kuruldu. Highland, Fade In, Slugline ya da WriterSolo ile açabilirsin.",
  );
}

/* ============ Storyboard PDF ============ */

interface Frame {
  img: string | null;
  title: string;
  shot: string;
  light: string;
  dur: string;
  extra: string;
}

function lightNote(prompt: string): string {
  const s = prompt.split(/(?<=[.;])\s+|,\s+/).filter((x) => /light|lit\b|glow|shadow|dawn|dusk|night|sun|lamp|candle|neon|ışık|gölge|gün batımı|şafak|gece/i.test(x));
  return s.slice(0, 2).join(", ").slice(0, 200);
}

function storyboardFrames(mat: ProjectMaterial, dir: string): Frame[] {
  const p = mat.plan?.plan;
  if (p) {
    return p.scenes.map((s, i) => ({
      img: useImage(dir, mat.planImages[i]),
      title: s.title,
      shot: s.shot,
      light: lightNote(s.imagePrompt) || lightNote(p.style),
      dur: `${s.durSec} sn`,
      extra: [s.cast.length ? `Oyuncular: ${s.cast.join(", ")}` : "", s.motion ? `Kamera: ${s.motion}` : "", s.sfx ? `Ses: ${s.sfx}` : ""].filter(Boolean).join(" · "),
    }));
  }
  return mat.images.slice(0, 24).map((im, i) => ({
    img: useImage(dir, im),
    title: `Kare ${i + 1}`,
    shot: firstSentences(im.prompt, 1, 160),
    light: lightNote(im.prompt),
    dur: "",
    extra: `${im.model}`,
  }));
}

export async function exportStoryboard(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!mat.plan && !mat.images.length)
    throw new UserError("Storyboard için kare yok: kurgu masasında bir çekim planı hazırlat ya da Storyboard & Animasyon Yönetmeni'nden birkaç kare üret.");
  const dir = workDir(mat, "storyboard");
  const frames = storyboardFrames(mat, dir);
  const p = mat.plan?.plan;
  const notes = pick(mat, ["gaffer_lighting", "dop", "art_director", "storyboard_animator"], ["visuals"])[0];
  const pages: Frame[][] = [];
  for (let i = 0; i < frames.length; i += 6) pages.push(frames.slice(i, i + 6));
  const body = `
  <section class="page cover">
    <div class="kicker">Storyboard · ${esc(today())}</div>
    <h1>${esc(p?.title || mat.project.title)}</h1>
    <div class="rule"></div>
    <div class="cols">
      <div>
        ${p ? `<h4>Görsel dil</h4><p>${esc(p.style)}</p>` : ""}
        ${p?.characters.length ? `<h4>Karakterler</h4><ul>${p.characters.map((c) => `<li><strong>${esc(c.name)}</strong> — ${esc(c.look.slice(0, 220))}</li>`).join("")}</ul>` : ""}
      </div>
      <div>
        <h4>Künye</h4>
        <p>${frames.length} kare${p ? ` · toplam ≈ ${p.scenes.reduce((a, s) => a + s.durSec, 0)} sn · ${p.aspect}` : ""}</p>
        ${notes ? `<h4>Görüntü yönetmeni notu</h4><div class="note">${md(firstSentences(notes.content, 5, 700))}</div>` : ""}
      </div>
    </div>
  </section>
  ${pages
    .map(
      (pg, pi) => `<section class="page board">
      <div class="head"><span class="serif">${esc(p?.title || mat.project.title)}</span><span>Sayfa ${pi + 1} / ${pages.length}</span></div>
      <div class="grid">${pg
        .map(
          (f, i) => `<figure>
          <div class="frame">${f.img ? `<img src="${f.img}"/>` : `<div class="empty">kare yok</div>`}<b>${pi * 6 + i + 1}</b>${f.dur ? `<em>${esc(f.dur)}</em>` : ""}</div>
          <figcaption><h4>${esc(f.title)}</h4>
          ${f.shot ? `<p>${esc(f.shot)}</p>` : ""}
          ${f.light ? `<p class="light"><span>Işık</span> ${esc(f.light)}</p>` : ""}
          ${f.extra ? `<p class="extra">${esc(f.extra)}</p>` : ""}</figcaption></figure>`,
        )
        .join("")}</div></section>`,
    )
    .join("")}
  ${colophon({ title: p?.title || mat.project.title, kind: "Storyboard", project: mat.project.title, signature: o.signature, rows: [["Kare", String(frames.length)]] })}`;
  const css = `
  .cover h1{font-size:40pt;margin-top:24mm}
  .cover .cols{display:grid;grid-template-columns:1.3fr 1fr;gap:12mm}
  .cover h4{margin-top:4mm;color:${C.rust}}
  .note{font-size:9.5pt}
  .board .head{display:flex;justify-content:space-between;font-size:8.5pt;color:${C.muted};border-bottom:1.5px solid ${C.ink};padding-bottom:2mm;margin-bottom:4mm}
  .board .head .serif{font-size:12pt;color:${C.ink}}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:5mm 6mm}
  figure{margin:0;break-inside:avoid}
  .frame{position:relative;aspect-ratio:16/9;background:${C.paper2};border:1.5px solid ${C.ink};overflow:hidden}
  .frame img{width:100%;height:100%;object-fit:cover}
  .frame b{position:absolute;left:0;top:0;background:${C.ink};color:${C.paper};font:600 9pt "Source Sans 3";padding:1px 6px}
  .frame em{position:absolute;right:0;bottom:0;background:${C.rust};color:#fff;font:600 8pt "Source Sans 3";padding:1px 6px;font-style:normal}
  .empty{display:flex;align-items:center;justify-content:center;height:100%;color:${C.muted};font-style:italic}
  figcaption{font-size:8pt;line-height:1.35;padding-top:2mm}
  figcaption h4{font-size:10pt;margin:0 0 1mm}
  figcaption p{margin:0 0 1mm}
  .light span{font-weight:700;color:${C.ochre};text-transform:uppercase;letter-spacing:.08em;font-size:7pt;margin-right:3px}
  .extra{color:${C.muted}}`;
  const [file, note] = await printPdf(dir, "storyboard", doc({ title: `Storyboard — ${mat.project.title}`, size: "A4 landscape", margin: "12mm 14mm", css, body }));
  return result(dir, file, note);
}

/* ============ Animatik (.mp4) ============ */

export async function exportAnimatic(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!(await hasFfmpeg())) throw new UserError("Animatik için FFmpeg gerekli. Linux: sudo apt install ffmpeg · Windows: winget install ffmpeg · macOS: brew install ffmpeg");
  // Planın kareleri üretilmemişse projenin görselleriyle devam et
  const planOk = mat.planImages.some((im) => im && fs.existsSync(imageFile(im)));
  const p = planOk ? mat.plan?.plan : undefined;
  const imgs: (ImageMeta | null)[] = p ? mat.planImages : mat.images.slice(0, 16);
  const usable = imgs.map((im, i) => ({ im, i })).filter((x) => x.im && fs.existsSync(imageFile(x.im)));
  if (!usable.length) throw new UserError("Animatik için görsel yok: önce çekim planının karelerini ya da birkaç görsel üret.");

  // Seslendirme metni: planın anlatımı → senaryodan sahne özetleri → sahne adları
  const sp = screenplayText(mat);
  const scenes: SceneRow[] = sp ? parseScenes(sp.text) : [];
  const lines: string[] = usable.map(({ i }, k) => {
    if (p) {
      const vo = p.voiceover.filter((v) => {
        const start = p.scenes.slice(0, i).reduce((a, s) => a + s.durSec, 0);
        return v.startSec >= start && v.startSec < start + p.scenes[i].durSec;
      });
      if (vo.length) return vo.map((v) => v.text).join(" ");
      return /[çğıöşü]/i.test(p.scenes[i].shot) ? p.scenes[i].shot : p.scenes[i].title;
    }
    return scenes[k]?.summary || "";
  });

  const dir = workDir(mat, "animatik");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-anim-"));
  let note: string | undefined;
  try {
    let voices: ({ file: string; duration: number } | null)[] = lines.map(() => null);
    const toSay = lines.map((l, i) => ({ l: l.trim(), i })).filter((x) => x.l.length > 2);
    if (toSay.length) {
      try {
        const got = await narrate(toSay.map((x) => x.l), path.join(tmp, "ses"));
        voices = lines.map(() => null);
        toSay.forEach((x, k) => (voices[x.i] = got[k]));
      } catch (e) {
        note = `Seslendirme eklenemedi (${(e as Error).message.slice(0, 120)}); animatik sessiz hazırlandı.`;
      }
    }
    const font = titleFont();
    const fontArg = font ? `:fontfile='${escFilter(font)}'` : "";
    const W = 1280;
    const H = 720;
    const fps = 25;
    const segs: string[] = [];
    const durs: number[] = [];
    // 1) Başlık kartı
    const titleText = escFilter((p?.title || mat.project.title).slice(0, 60));
    const card = (file: string, big: string, small: string, dur: number) =>
      ffmpeg([
        "-f", "lavfi", "-i", `color=c=0x2a2420:s=${W}x${H}:d=${dur}:r=${fps}`,
        "-vf",
        [
          `drawbox=x=${W / 2 - 40}:y=${H / 2 - 70}:w=80:h=3:color=0xa8432c:t=fill`,
          font ? `drawtext=text='${big}'${fontArg}:fontcolor=0xf4ecdf:fontsize=58:x=(w-text_w)/2:y=(h-text_h)/2` : "",
          font && small ? `drawtext=text='${small}'${fontArg}:fontcolor=0xc08a2e:fontsize=24:x=(w-text_w)/2:y=h/2+60` : "",
          `fade=t=in:st=0:d=0.6,fade=t=out:st=${dur - 0.6}:d=0.6`,
        ]
          .filter(Boolean)
          .join(","),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(fps), file,
      ]);
    const titleFile = path.join(tmp, "00-baslik.mp4");
    await card(titleFile, titleText, escFilter("Animatik"), 3);
    segs.push(titleFile);
    durs.push(3);
    // 2) Kareler (yavaş Ken Burns yakınlaşması)
    for (let k = 0; k < usable.length; k++) {
      const base = p ? p.scenes[usable[k].i].durSec : 4;
      const v = voices[k];
      const d = Math.max(base, v ? v.duration + 0.8 : 0, 3);
      const frames = Math.round(d * fps);
      const f = path.join(tmp, `${String(k + 1).padStart(2, "0")}.mp4`);
      await ffmpeg([
        "-loop", "1", "-t", String(d), "-i", imageFile(usable[k].im!),
        "-vf",
        `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='min(zoom+0.0007,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${fps},fade=t=in:st=0:d=0.4,fade=t=out:st=${(d - 0.4).toFixed(2)}:d=0.4`,
        "-frames:v", String(frames), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(fps), f,
      ]);
      segs.push(f);
      durs.push(d);
    }
    // 3) Kapanış kartı (imza)
    const endFile = path.join(tmp, "99-son.mp4");
    await card(endFile, titleText, o.signature ? escFilter("Stüdyo OS ile üretildi") : "", 3.5);
    segs.push(endFile);
    durs.push(3.5);

    const list = path.join(tmp, "liste.txt");
    fs.writeFileSync(list, segs.map((s) => `file '${s.replace(/'/g, "'\\''")}'`).join("\n"));
    const silent = path.join(tmp, "sessiz.mp4");
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", silent]);

    const out = path.join(dir, "animatik.mp4");
    const voiced = voices.map((v, k) => ({ v, k })).filter((x) => x.v);
    if (voiced.length) {
      const starts: number[] = [];
      let t = durs[0];
      for (let k = 0; k < usable.length; k++) {
        starts.push(t + 0.4);
        t += durs[k + 1];
      }
      const inputs = voiced.flatMap((x) => ["-i", x.v!.file]);
      const filter =
        voiced.map((x, j) => `[${j + 1}:a]aresample=44100,adelay=${Math.round(starts[x.k] * 1000)}|${Math.round(starts[x.k] * 1000)}[a${j}]`).join(";") +
        `;${voiced.map((_, j) => `[a${j}]`).join("")}amix=inputs=${voiced.length}:normalize=0,apad[out]`;
      await ffmpeg(["-i", silent, ...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[out]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", out]);
    } else fs.copyFileSync(silent, out);
    if (!font) note = [note, "Türkçe harf destekli yazı tipi bulunamadığı için kartlarda yazı yok."].filter(Boolean).join(" ");
    return result(dir, "animatik.mp4", note);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/* ============ Pitch Deck / Lookbook ============ */

const PitchSchema = z.object({
  logline: z.string().min(10).max(400),
  synopsis: z.string().min(40).max(2400),
  statement: z.string().min(40).max(2000),
  tone: z.array(z.string().max(40)).max(6).default([]),
  characters: z.array(z.object({ name: z.string().min(1).max(40), role: z.string().max(80).default(""), desc: z.string().max(400) })).max(6).default([]),
  why: z.string().max(900).default(""),
  production: z.array(z.string().max(220)).max(6).default([]),
});
type Pitch = z.infer<typeof PitchSchema>;

async function pitchContent(mat: ProjectMaterial, o: ExportOpts): Promise<Pitch> {
  const items = [
    ...pick(mat, ["director", "head_writer", "producer_gatekeeper", "dialogue_doctor"], ["writers", "council", "production"]),
    ...mat.texts,
  ].filter((t, i, a) => a.indexOf(t) === i);
  const src = digest(items, 14_000);
  const plan = mat.plan?.plan;
  if (o.ai && src.length > 200) {
    const c = cached<Pitch>(mat.project.id, "pitch", src + (plan ? JSON.stringify(plan.characters) : ""));
    const hit = c.get();
    if (hit) return hit;
    const ai = await aiJson(
      "Sen bağımsız bir yapım şirketinin yapımcısısın. Verilen stüdyo malzemesinden fon ve ortak yapım sunumu (pitch deck) için metinleri çıkarırsın. Malzemede olmayan bilgi uydurma; eksikse kısa ve dürüst yaz.",
      `Proje: ${mat.project.title} (${mat.project.type})\n${plan?.characters.length ? `Karakterler (plan): ${plan.characters.map((c) => c.name).join(", ")}\n` : ""}\nMalzeme:\n${src}\n\nŞu JSON'u döndür: {"logline": "tek cümle", "synopsis": "2-3 paragraf", "statement": "yönetmen görüşü, birinci tekil şahıs, 1-2 paragraf", "tone": ["3-5 ton/duygu sözcüğü"], "characters": [{"name","role","desc"}], "why": "neden şimdi / neden bu ekip, kısa", "production": ["format, süre, bütçe ölçeği, takvim gibi yapım bilgileri (yalnız malzemede varsa)"]}`,
      (v) => PitchSchema.parse(v),
    );
    if (ai) {
      c.set(ai);
      return ai;
    }
  }
  // Sezgisel yedek
  const writer = pick(mat, ["head_writer"], ["writers"])[0];
  const director = pick(mat, ["director"], ["council"])[0];
  const sp = screenplayText(mat);
  const chars = plan?.characters.length
    ? plan.characters.map((c) => ({ name: c.name, role: "", desc: c.look.slice(0, 260) }))
    : [...new Set((sp ? parseScenes(sp.text) : []).flatMap((s) => s.characters))].slice(0, 6).map((n) => ({ name: n, role: "", desc: "" }));
  const base = writer ?? items[0];
  return {
    logline: base ? firstSentences(base.content, 1, 300) : mat.project.title,
    synopsis: base ? firstSentences(base.content, 8, 1600) : "Özet için Baş Senarist'ten bir sinopsis iste.",
    statement: director ? firstSentences(director.content, 6, 1200) : "Yönetmen görüşü için Baş Yönetmen'e projenin neden önemli olduğunu sor.",
    tone: [],
    characters: chars,
    why: "",
    production: [],
  };
}

export async function exportPitch(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  if (!mat.texts.length && !mat.images.length) throw new UserError("Sunum için malzeme yok: önce ajanlarla projeyi biraz konuş (sinopsis, karakterler, yönetmen görüşü) ya da görsel üret.");
  const pitch = await pitchContent(mat, o);
  const dir = workDir(mat, "pitch");
  const p = mat.plan?.plan;
  const imgs = [...mat.planImages.filter(Boolean), ...mat.images].filter((im, i, a) => im && a.findIndex((x) => x?.id === im.id) === i) as ImageMeta[];
  const rel = imgs.map((im) => useImage(dir, im)).filter(Boolean) as string[];
  const hero = rel[0];
  const charImg = (name: string) => {
    if (!p) return null;
    const idx = p.scenes.findIndex((s) => s.cast.some((c) => c.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr")));
    return idx >= 0 ? useImage(dir, mat.planImages[idx]) : null;
  };
  const slide = (cls: string, inner: string) => `<section class="page slide ${cls}">${inner}</section>`;
  const body = [
    slide(
      "cover",
      `${hero ? `<img class="bg" src="${hero}"/>` : ""}<div class="veil"></div>
      <div class="ct"><div class="kicker light">${esc(mat.project.type || "Film")} · Yapım dosyası</div><h1>${esc(p?.title || mat.project.title)}</h1><p class="log">${esc(pitch.logline)}</p></div>`,
    ),
    slide(
      "two",
      `<div class="pad"><div class="kicker">Sinopsis</div><h2>Hikâye</h2><div class="txt">${md(pitch.synopsis)}</div></div>${rel[1] ? `<img class="side" src="${rel[1]}"/>` : `<div class="side blank"></div>`}`,
    ),
    slide(
      "statement",
      `<div class="pad narrow"><div class="kicker">Yönetmen görüşü</div><blockquote>${md(pitch.statement)}</blockquote>${pitch.tone.length ? `<div class="tones">${pitch.tone.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}</div>`,
    ),
    pitch.characters.length
      ? slide(
          "chars",
          `<div class="pad"><div class="kicker">Karakterler</div><h2>Kimlerle yolculuk ediyoruz</h2><div class="cards">${pitch.characters
            .slice(0, 4)
            .map((c) => {
              const im = charImg(c.name);
              return `<div class="card">${im ? `<img src="${im}"/>` : `<div class="ph">${esc(c.name.slice(0, 1))}</div>`}<h3>${esc(c.name)}</h3>${c.role ? `<div class="role">${esc(c.role)}</div>` : ""}<p>${esc(c.desc)}</p></div>`;
            })
            .join("")}</div></div>`,
        )
      : "",
    rel.length > 1
      ? slide(
          "look",
          `<div class="pad"><div class="kicker">Lookbook</div><h2>Görsel referanslar</h2><div class="mosaic">${rel
            .slice(0, 6)
            .map((r) => `<img src="${r}"/>`)
            .join("")}</div>${p?.style ? `<p class="style">${esc(p.style.slice(0, 260))}</p>` : ""}</div>`,
        )
      : "",
    pitch.why || pitch.production.length
      ? slide(
          "prod",
          `<div class="pad"><div class="kicker">Yapım</div><h2>Neden şimdi, nasıl</h2><div class="cols">${pitch.why ? `<div>${md(pitch.why)}</div>` : ""}${pitch.production.length ? `<ul>${pitch.production.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div></div>`,
        )
      : "",
    `<section class="page slide end"><div class="pad">${colophon({ title: p?.title || mat.project.title, kind: "Pitch deck / Lookbook", project: mat.project.title, signature: o.signature }).replace(/^<section class="page colophon">|<\/section>$/g, "")}</div></section>`,
  ].join("");
  const css = `
  .slide{width:297mm;height:167mm;overflow:hidden;position:relative;background:${C.paper}}
  .pad{padding:14mm 18mm;height:100%;box-sizing:border-box}
  .narrow{padding:18mm 40mm}
  .cover .bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .cover .veil{position:absolute;inset:0;background:linear-gradient(90deg,rgba(30,24,20,.9) 0%,rgba(30,24,20,.55) 55%,rgba(30,24,20,.15) 100%)}
  .cover .ct{position:absolute;left:18mm;bottom:20mm;width:55%;color:${C.paper}}
  .cover h1{font-size:46pt;color:${C.paper};margin-bottom:4mm}
  .kicker.light{color:${C.ochre}}
  .log{font-family:"Fraunces",serif;font-style:italic;font-size:14pt;line-height:1.4}
  .two{display:grid;grid-template-columns:1.15fr 1fr}
  .two .txt{font-size:10.5pt;column-count:1}
  .side{width:100%;height:167mm;object-fit:cover}.side.blank{background:${C.paper2}}
  .statement blockquote{border:0;padding:0;font-size:15pt;line-height:1.45;color:${C.ink}}
  .statement blockquote p{margin-bottom:.6em}
  .tones{display:flex;gap:3mm;flex-wrap:wrap;margin-top:4mm}
  .tones span{border:1px solid ${C.rust};color:${C.rust};border-radius:20px;padding:1mm 4mm;font-size:9pt;letter-spacing:.06em}
  .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:6mm}
  .card img,.card .ph{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:2px;background:${C.paper2}}
  .card .ph{display:flex;align-items:center;justify-content:center;font:600 34pt "Fraunces";color:${C.rust}}
  .card h3{margin:3mm 0 1mm}.card .role{font-size:8pt;text-transform:uppercase;letter-spacing:.12em;color:${C.rust};margin-bottom:1.5mm}
  .card p{font-size:8.8pt;line-height:1.4;color:${C.muted}}
  .mosaic{display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:42mm;gap:3mm}
  .mosaic img{width:100%;height:100%;object-fit:cover}
  .mosaic img:first-child{grid-row:span 2}
  .style{font-size:8.5pt;color:${C.muted};font-style:italic;margin-top:3mm}
  .prod .cols{display:grid;grid-template-columns:1fr 1fr;gap:10mm;font-size:11pt}
  .end dl{display:grid;grid-template-columns:34mm 1fr;gap:3px 10px;font-size:10pt;margin:0 0 10mm}.end dt{color:${C.muted}}
  .end .pad{display:flex;flex-direction:column;justify-content:flex-end}`;
  const [file, note] = await printPdf(dir, "pitch-deck", doc({ title: `Pitch Deck — ${mat.project.title}`, size: "slide", css, body }));
  return result(dir, file, note);
}

/* ============ Sahne & Mekan Dökümü (.csv) ============ */

export async function exportBreakdown(mat: ProjectMaterial): Promise<ExportResult> {
  const sp = screenplayText(mat);
  let rows: SceneRow[] = sp ? parseScenes(sp.text) : [];
  const p = mat.plan?.plan;
  if (!rows.length && p)
    rows = p.scenes.map((s, i) => ({
      no: i + 1,
      heading: s.title,
      intExt: "",
      location: s.title,
      time: "",
      characters: s.cast,
      eighths: Math.max(1, Math.round(s.durSec / 7.5)),
      summary: stripMd(s.shot).slice(0, 160),
    }));
  if (!rows.length) throw new UserError(NO_SCRIPT);
  const dir = workDir(mat, "dokum");
  const BOM = "\uFEFF";
  const head = ["Sahne No", "Sahne Başlığı", "İç/Dış", "Mekan", "Gün/Gece", "Sayfa (1/8)", "Karakterler", "Karakter Sayısı", "Özet"];
  const scenesCsv =
    BOM +
    [head, ...rows.map((r) => [r.no, r.heading, r.intExt, r.location, r.time, eighthsLabel(r.eighths), r.characters.join(" / "), r.characters.length, r.summary])]
      .map((r) => r.map(csvCell).join(","))
      .join("\r\n");
  // Mekan özeti: her mekan kaç sahne, toplam sayfa, karakterler
  const locs = new Map<string, { scenes: number[]; eighths: number; ie: Set<string>; times: Set<string>; chars: Set<string> }>();
  for (const r of rows) {
    const k = r.location || r.heading;
    const l = locs.get(k) ?? { scenes: [], eighths: 0, ie: new Set(), times: new Set(), chars: new Set() };
    l.scenes.push(r.no);
    l.eighths += r.eighths;
    if (r.intExt) l.ie.add(r.intExt);
    if (r.time) l.times.add(r.time);
    r.characters.forEach((c) => l.chars.add(c));
    locs.set(k, l);
  }
  const locCsv =
    BOM +
    [
      ["Mekan", "İç/Dış", "Gün/Gece", "Sahne Sayısı", "Sahneler", "Toplam Sayfa (1/8)", "Karakterler"],
      ...[...locs.entries()]
        .sort((a, b) => b[1].eighths - a[1].eighths)
        .map(([k, l]) => [k, [...l.ie].join(" / "), [...l.times].join(" / "), l.scenes.length, l.scenes.join(" "), eighthsLabel(l.eighths), [...l.chars].join(" / ")]),
    ]
      .map((r) => r.map(csvCell).join(","))
      .join("\r\n");
  const base = path.basename(dir).replace(/-dokum-.*$/, "");
  fs.writeFileSync(path.join(dir, "sahne-dokumu.csv"), scenesCsv);
  fs.writeFileSync(path.join(dir, "mekan-ozeti.csv"), locCsv);
  const zipName = `${base}-sahne-mekan-dokumu.zip`;
  fs.writeFileSync(
    path.join(dir, zipName),
    createZip([
      { name: "sahne-dokumu.csv", data: Buffer.from(scenesCsv) },
      { name: "mekan-ozeti.csv", data: Buffer.from(locCsv) },
    ]),
  );
  return result(
    dir,
    zipName,
    `${rows.length} sahne, ${locs.size} mekan çıkarıldı${sp ? "" : " (senaryo yok, çekim planından)"}. İki CSV: sahne dökümü ve mekan özeti; Excel, Numbers, Google E-Tablolar ve StudioBinder ile açılır.`,
  );
}
