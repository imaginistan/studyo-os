/**
 * Video hattı.
 *  - Üretken video klip: Hugging Face LTX-Video (ücretsiz, 2-4 sn) ya da onaylı Hero API
 *    (Higgsfield Kling 3.0 Turbo ya da fal.ai H3 Max Turbo).
 *    Bir görsel verilirse klip o görselden başlar (görselden videoya).
 *  - Kurgu (animatik/film): projedeki görseller + klipler → Ken Burns kamera hareketi, geçişler, başlık ve
 *    kapanış kartı, Türkçe seslendirme, müzik (sesin altında kendiliğinden kısılır) ve altyazı → .mp4
 *
 * Ajanlar video klip için şu bloğu yazar:
 *   ```video
 *   slow dolly in, old watchmaker at his bench, warm tungsten light, dust in the air
 *   ```
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { envValue } from "@/lib/llm/settings";
import { durationOf, escFilter, ffmpeg, hasFfmpeg, titleFont } from "@/lib/media/ffmpeg";
import { callSpace, download, firstFileUrl, friendlyHfError, hfToken } from "@/lib/media/hf";
import { imagePath, listImages } from "@/lib/media/images";
import { heroProvider } from "@/lib/media/hero";
import { higgsClip } from "@/lib/media/higgsfield";
import { MEDIA_DIRS, listMedia, mediaFilePath, newMediaId, saveMeta, type MediaMeta } from "@/lib/media/store";

/** fal.ai: tek uç noktada hem metinden hem görselden video. Wan 2.2 turbo 4 Ocak 2027'de kaldırılıyor. */
export const FAL_VIDEO_MODEL = "minimax/h3-max-turbo/image-to-video";
const FAL_CLIP_SECONDS = 5;
const W = 1280;
const H = 720;
const FPS = 30;

export function extractVideoBlocks(text: string): string[] {
  return [...text.matchAll(/```\s*video\s*\n([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter((b) => b.length > 8).slice(0, 2);
}

/* ---------------- üretken klip ---------------- */

async function clipViaHf(prompt: string, image?: string | null): Promise<{ bytes: Buffer; model: string }> {
  const seconds = hfToken() ? 4 : 2;
  try {
    let file: unknown = null;
    if (image) {
      const { handle_file } = await import("@gradio/client");
      file = handle_file(new Blob([fs.readFileSync(image)], { type: "image/png" }));
    }
    const data = await callSpace(
      "Lightricks/ltx-video-distilled",
      image ? "/image_to_video" : "/text_to_video",
      {
        prompt,
        negative_prompt: "worst quality, inconsistent motion, blurry, jittery, distorted, watermark, text",
        input_image_filepath: file,
        input_video_filepath: null,
        height_ui: 512,
        width_ui: 896,
        mode: image ? "image-to-video" : "text-to-video",
        duration_ui: seconds,
        ui_frames_to_use: 9,
        seed_ui: 42,
        randomize_seed: true,
        ui_guidance_scale: 1,
        improve_texture_flag: true,
      },
      420_000,
    );
    const url = firstFileUrl(data);
    if (!url) throw new Error("boş yanıt");
    return { bytes: await download(url), model: "Lightricks/LTX-Video distilled (Hugging Face)" };
  } catch (e) {
    throw friendlyHfError(e, "LTX video");
  }
}

async function clipViaFal(prompt: string, image?: string | null): Promise<{ bytes: Buffer; model: string }> {
  const key = envValue("FAL_KEY");
  if (!key) throw new Error("fal.ai anahtarı yok. Ayarlar → Medya Motorları'ndan gir.");
  const body: Record<string, unknown> = { prompt, duration: FAL_CLIP_SECONDS, resolution: "768P", prompt_expansion_mode: "balanced", enable_safety_checker: true };
  if (image) {
    const ext = path.extname(image).slice(1).toLowerCase();
    body.image_url = `data:image/${ext === "jpg" ? "jpeg" : ext || "png"};base64,${fs.readFileSync(image).toString("base64")}`;
  }
  const res = await fetch(`https://fal.run/${FAL_VIDEO_MODEL}`, {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(600_000),
  });
  if (!res.ok) {
    const t = (await res.text()).slice(0, 200);
    if (res.status === 402 || /balance|credit/i.test(t)) throw new Error("fal.ai hesabında bakiye yok.");
    if (res.status === 401 || res.status === 403) throw new Error("fal.ai anahtarı reddedildi.");
    throw new Error(`fal.ai ${res.status}: ${t.slice(0, 120)}`);
  }
  const url = firstFileUrl(await res.json());
  if (!url) throw new Error("fal.ai video döndürmedi.");
  return { bytes: await download(url, 300_000), model: `${FAL_VIDEO_MODEL} (fal.ai)` };
}

export async function generateClip(input: {
  prompt: string;
  hero?: boolean;
  projectId?: string | null;
  agentId?: string | null;
  sourceMessageId?: string | null;
  /** Klibin başlayacağı görselin yolu (görselden videoya) */
  imageFile?: string | null;
  imageId?: string | null;
}): Promise<MediaMeta> {
  const prompt = input.prompt.trim().slice(0, 900);
  const hero = input.hero ? await heroProvider() : null;
  if (input.hero && !hero?.id) throw new Error("Hero sağlayıcısı bağlı değil (Higgsfield ya da fal.ai). Ayarlar → Medya Motorları'ndan bağla.");
  const engine = hero?.id ?? "hf";
  const out: { bytes: Buffer; model: string; via?: string } =
    engine === "higgsfield" ? await higgsClip(prompt, input.imageFile) : engine === "fal" ? await clipViaFal(prompt, input.imageFile) : await clipViaHf(prompt, input.imageFile);
  const id = newMediaId();
  fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
  const file = path.join(MEDIA_DIRS.video, `${id}.mp4`);
  fs.writeFileSync(file, out.bytes);
  return saveMeta({
    id,
    kind: "video",
    file: `${id}.mp4`,
    title: `${input.imageFile ? "Görselden klip" : "Klip"} — ${prompt.slice(0, 60)}`,
    prompt,
    engine,
    ...(out.via ? { via: out.via } : {}),
    model: out.model,
    projectId: input.projectId ?? null,
    agentId: input.agentId ?? null,
    sourceMessageId: input.sourceMessageId ?? null,
    ...(input.imageId ? { imageId: input.imageId } : {}),
    durationSec: Math.round((await durationOf(file)) * 10) / 10,
    createdAt: new Date().toISOString(),
  });
}

/* ---------------- kurgu ---------------- */

function srtTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor((ms % 3_600_000) / 60_000))}:${p(Math.floor((ms % 60_000) / 1000))},${p(ms % 1000, 3)}`;
}

/** drawtext için metin dosyası (kaçış derdi olmasın diye textfile kullanılır) */
function textFile(dir: string, name: string, text: string): string {
  const p = path.join(dir, name);
  fs.writeFileSync(p, text);
  return p;
}

const KB = [
  // yakınlaş (merkez), uzaklaş, soldan sağa kay, yukarı süzül
  (n: number) => `z='min(1+0.15*on/${n},1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`,
  (n: number) => `z='max(1.15-0.15*on/${n},1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`,
  (n: number) => `z='1.12':x='(iw-iw/zoom)*on/${n}':y='ih/2-(ih/zoom/2)'`,
  (n: number) => `z='1.12':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/${n})'`,
];
const TRANSITIONS = ["fade", "dissolve", "fadeblack", "smoothleft", "circleopen", "fade"];

export interface FilmResult extends MediaMeta {
  report: string[];
}

export async function assembleFilm(input: { projectId: string; projectName: string; agentId?: string | null }): Promise<FilmResult> {
  if (!(await hasFfmpeg())) throw new Error("FFmpeg bu bilgisayarda kurulu değil; kurgu yapılamıyor. Linux: sudo apt install ffmpeg · Windows: winget install ffmpeg");
  const images = listImages(input.projectId).slice(0, 24).reverse(); // eskiden yeniye
  const all = listMedia(input.projectId);
  const clips = all.filter((m) => m.kind === "video" && m.engine !== "ffmpeg").slice(0, 8).reverse();
  const animated = new Set(clips.map((c) => c.imageId).filter(Boolean));
  const voices = all.filter((m) => m.kind === "voice").slice(0, 6).reverse();
  const music = all.find((m) => m.kind === "music");
  type Seg = { kind: "image"; file: string; at: string } | { kind: "clip"; file: string; at: string; dur: number };
  const visuals: Seg[] = [
    // Klibe dönüştürülmüş görsel, kurguda yerini kendi klibine bırakır (aynı kare iki kez görünmez).
    ...images.filter((i) => !animated.has(i.id)).map((i) => ({ kind: "image" as const, file: imagePath(i), at: i.createdAt })),
    ...clips.map((c) => ({
      kind: "clip" as const,
      file: mediaFilePath("video", c.file),
      at: (c.imageId && images.find((i) => i.id === c.imageId)?.createdAt) || c.createdAt,
      dur: c.durationSec ?? 2,
    })),
  ]
    .filter((s) => fs.existsSync(s.file))
    .sort((a, b) => a.at.localeCompare(b.at));
  if (!visuals.length) throw new Error("Kurgu için önce en az bir görsel ya da video klip üret (Eserler'den ya da ajanların istem kutularından).");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-kurgu-"));
  const report: string[] = [];
  try {
    const font = titleFont();
    const fontArg = font ? `fontfile='${escFilter(font)}':` : "";
    const XD = 0.8; // geçiş süresi
    const TITLE = 3.5;
    const END = 3;

    // 1) Ses: seslendirmeler art arda + altyazı zamanları
    let voiceFile: string | null = null;
    let voiceDur = 0;
    const cues: { text: string; start: number; end: number }[] = [];
    if (voices.length) {
      const list = voices.map((v) => mediaFilePath("voice", v.file)).filter((f) => fs.existsSync(f));
      voiceFile = path.join(tmp, "ses.wav");
      await ffmpeg([...list.flatMap((f) => ["-i", f]), "-filter_complex", `${list.map((_, i) => `[${i}:a]aresample=44100,apad=pad_dur=0.8[a${i}]`).join(";")};${list.map((_, i) => `[a${i}]`).join("")}concat=n=${list.length}:v=0:a=1[o]`, "-map", "[o]", voiceFile]);
      let offset = 0;
      for (const v of voices) {
        for (const c of v.cues ?? []) cues.push({ text: c.speaker === "ANLATICI" ? c.text : `${c.speaker}: ${c.text}`, start: offset + c.start, end: offset + c.end });
        offset += (v.durationSec ?? 0) + 0.8;
      }
      voiceDur = await durationOf(voiceFile);
      report.push(`${voices.length} seslendirme (${Math.round(voiceDur)} sn)`);
    }

    // 2) Görüntü süreleri: sesi kapsayacak kadar, kare başına 3.5–10 sn
    const imageCount = visuals.filter((v) => v.kind === "image").length;
    const clipTotal = visuals.reduce((s, v) => s + (v.kind === "clip" ? v.dur : 0), 0);
    const want = Math.max(voiceDur + 1.5, visuals.length * 4);
    const perImage = imageCount ? Math.min(10, Math.max(3.5, (want - clipTotal + XD * visuals.length) / imageCount)) : 0;

    // 3) Her segmenti 1280x720@30 olarak ayrı işle
    const segs: { file: string; dur: number }[] = [];
    const card = async (name: string, dur: number, big: string, small: string) => {
      const f = path.join(tmp, `${name}.mp4`);
      const bigF = textFile(tmp, `${name}-b.txt`, big);
      const smallF = textFile(tmp, `${name}-s.txt`, small);
      const draw = font
        ? `,drawtext=${fontArg}textfile='${escFilter(bigF)}':fontcolor=0xF6DC9C:fontsize=64:x=(w-text_w)/2:y=(h-text_h)/2-24:alpha='min(t/0.8,1)',drawtext=${fontArg}textfile='${escFilter(smallF)}':fontcolor=0xC9973F:fontsize=26:x=(w-text_w)/2:y=(h/2)+52:alpha='min(t/1.2,1)'`
        : "";
      await ffmpeg(["-f", "lavfi", "-i", `color=c=0x2A190E:s=${W}x${H}:r=${FPS}:d=${dur}`, "-vf", `vignette=PI/4${draw},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", f]);
      segs.push({ file: f, dur });
    };
    await card("baslik", TITLE, input.projectName.slice(0, 48), "Stüdyo OS · animatik");

    let n = 0;
    for (const v of visuals) {
      n++;
      const f = path.join(tmp, `seg${n}.mp4`);
      const label = textFile(tmp, `etiket${n}.txt`, `SAHNE ${n}`);
      const tag = font ? `,drawtext=${fontArg}textfile='${escFilter(label)}':fontcolor=0xF6DC9C@0.85:fontsize=22:x=48:y=40:alpha='if(lt(t,0.6),t/0.6,if(lt(t,2.6),1,max(0,1-(t-2.6)/0.8)))'` : "";
      if (v.kind === "image") {
        const frames = Math.round(perImage * FPS);
        const move = KB[(n - 1) % KB.length](frames);
        await ffmpeg([
          "-loop", "1", "-i", v.file, "-t", String(perImage),
          "-vf", `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=${move}:d=${frames}:s=${W}x${H}:fps=${FPS}${tag},format=yuv420p`,
          "-frames:v", String(frames), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", f,
        ]);
        segs.push({ file: f, dur: perImage });
      } else {
        await ffmpeg(["-i", v.file, "-an", "-vf", `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x2A190E,fps=${FPS}${tag},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", f]);
        segs.push({ file: f, dur: Math.max(1.2, await durationOf(f)) });
      }
    }
    await card("kapanis", END, "HAYAL GÜCÜ İKTİDARA", `${input.projectName.slice(0, 40)} · Stüdyo OS`);
    report.push(`${imageCount} görsel (Ken Burns, ~${perImage.toFixed(1)} sn), ${clips.length} video klip, başlık ve kapanış kartı`);

    // 4) Geçişlerle birleştir
    let chain = "";
    let last = "[0:v]";
    let acc = segs[0].dur;
    for (let i = 1; i < segs.length; i++) {
      const off = Math.max(0.1, acc - XD);
      const out = i === segs.length - 1 ? "[vx]" : `[v${i}]`;
      chain += `${last}[${i}:v]xfade=transition=${TRANSITIONS[(i - 1) % TRANSITIONS.length]}:duration=${XD}:offset=${off.toFixed(3)}${out};`;
      last = out;
      acc = off + segs[i].dur;
    }
    const total = acc;
    const visual = path.join(tmp, "gorsel.mp4");
    await ffmpeg([...segs.flatMap((s) => ["-i", s.file]), "-filter_complex", chain.slice(0, -1), "-map", "[vx]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", visual]);

    // 5) Altyazı (seslendirme başlık kartından sonra başlar)
    const srtName = `${newMediaId()}.srt`;
    const id = newMediaId();
    fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
    const outFile = path.join(MEDIA_DIRS.video, `${id}.mp4`);
    const voiceStart = TITLE - XD + 0.4;
    let subFilter = "";
    if (cues.length) {
      const srt = cues.map((c, i) => `${i + 1}\n${srtTime(voiceStart + c.start)} --> ${srtTime(voiceStart + c.end)}\n${c.text}\n`).join("\n");
      fs.writeFileSync(path.join(MEDIA_DIRS.video, srtName), srt);
      const tmpSrt = path.join(tmp, "altyazi.srt");
      fs.writeFileSync(tmpSrt, srt);
      subFilter = `subtitles='${escFilter(tmpSrt)}':force_style='FontName=DejaVu Serif,FontSize=20,PrimaryColour=&H00E8F4FA,OutlineColour=&H00101418,BorderStyle=1,Outline=1.4,Shadow=0,MarginV=34'`;
      report.push(`${cues.length} satır altyazı`);
    }

    // 6) Ses miksajı: seslendirme + müzik (sesin altında kısılır) + giriş/çıkış yumuşatma
    const args: string[] = ["-i", visual];
    const filters: string[] = [];
    let aOut = "";
    let idx = 1;
    let vIdx = -1;
    let mIdx = -1;
    if (voiceFile) {
      args.push("-i", voiceFile);
      vIdx = idx++;
    }
    const musicFile = music ? mediaFilePath("music", music.file) : null;
    if (musicFile && fs.existsSync(musicFile)) {
      args.push("-stream_loop", "-1", "-i", musicFile);
      mIdx = idx++;
      report.push(`müzik: ${music!.title}${music!.engine === "ffmpeg" ? " (yedek ambiyans)" : ""}`);
    }
    const ms = Math.round(voiceStart * 1000);
    if (vIdx > 0) filters.push(`[${vIdx}:a]adelay=${ms}|${ms},apad,atrim=0:${total.toFixed(2)},asplit=2[vo][sc]`);
    if (mIdx > 0) {
      filters.push(`[${mIdx}:a]atrim=0:${total.toFixed(2)},volume=${vIdx > 0 ? 0.55 : 0.9},afade=t=in:d=2,afade=t=out:st=${Math.max(0, total - 3).toFixed(2)}:d=3[mu]`);
      if (vIdx > 0) {
        filters.push(`[mu][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck]`);
        filters.push(`[vo][duck]amix=inputs=2:normalize=0:duration=first[aout]`);
      } else filters.push(`[mu]anull[aout]`);
      aOut = "[aout]";
    } else if (vIdx > 0) {
      filters.push(`[vo]anull[aout]`);
      filters.push(`[sc]anullsink`);
      aOut = "[aout]";
    }
    if (subFilter) filters.push(`[0:v]${subFilter}[vout]`);
    const final = [...args];
    if (filters.length) final.push("-filter_complex", filters.join(";"));
    final.push("-map", subFilter ? "[vout]" : "0:v");
    if (aOut) final.push("-map", aOut, "-c:a", "aac", "-b:a", "192k");
    final.push("-c:v", subFilter ? "libx264" : "copy");
    if (subFilter) final.push("-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p");
    final.push("-t", total.toFixed(2), "-movflags", "+faststart", outFile);
    await ffmpeg(final);

    const meta = saveMeta({
      id,
      kind: "video",
      file: `${id}.mp4`,
      subtitles: cues.length ? srtName : undefined,
      title: `Animatik — ${input.projectName}`,
      prompt: report.join(" · "),
      engine: "ffmpeg",
      model: "FFmpeg kurgu (Ken Burns + geçiş + yazı + ses + müzik + altyazı)",
      projectId: input.projectId,
      agentId: input.agentId ?? "editor",
      sourceMessageId: null,
      durationSec: Math.round((await durationOf(outFile)) * 10) / 10,
      createdAt: new Date().toISOString(),
    });
    return { ...meta, report };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
