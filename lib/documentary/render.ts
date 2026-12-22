/**
 * Belgesel kurgusu (FFmpeg, CPU): bölüm bölüm işlenir, sonra birleştirilir; film uzunluğu belleğe bağlı değildir.
 * Röportajda kaydın kendi sesi kalır; anlatım (Edge-TTS) üstüne binince kısılır. Yapay görüntü ekranda etiketlenir.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { durationOf, escFilter, ffmpeg, ffmpegBin, hasFfmpeg, titleFont } from "@/lib/media/ffmpeg";
import { findImage, imagePath } from "@/lib/media/images";
import { MEDIA_DIRS, findMedia, mediaFilePath, newMediaId, saveMeta, type MediaMeta } from "@/lib/media/store";
import { narrate } from "@/lib/media/tts";
import { materialPath } from "./store";
import type { ColorRecipe, Cue, DeskState, QcItem } from "./types";

const exec = promisify(execFile);
const [W, H, FPS] = [1280, 720, 30];
const AI_LABEL = "Yapay görüntü · canlandırma";

function srtTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor((ms % 3_600_000) / 60_000))}:${p(Math.floor((ms % 60_000) / 1000))},${p(ms % 1000, 3)}`;
}

/** drawtext kendiliğinden satır kırmaz; uzun yazı ekrandan taşmasın. */
function wrap(text: string, width: number): string {
  const lines: string[] = [""];
  for (const w of text.split(/\s+/)) {
    if (lines.at(-1) && `${lines.at(-1)} ${w}`.length > width) lines.push(w);
    else lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim();
  }
  return lines.join("\n");
}

function colorFilter(c: ColorRecipe | null): string[] {
  if (!c) return [];
  return [`eq=contrast=${c.contrast}:saturation=${c.saturation}:brightness=${c.brightness}`, `colorbalance=rm=${c.warmth}:bm=${-c.warmth}`];
}

async function hasAudio(file: string): Promise<boolean> {
  const { stderr } = await exec(ffmpegBin(), ["-hide_banner", "-i", file], { timeout: 20_000 }).catch((e) => ({ stderr: String(e.stderr ?? "") }));
  return /Stream #.*Audio:/.test(stderr);
}

export async function renderDocumentary(input: { projectId: string; title: string; state: DeskState }): Promise<{ media: MediaMeta; qc: QcItem[] }> {
  if (!(await hasFfmpeg())) throw new Error("FFmpeg kurulu değil; film kurulamıyor.");
  const s = input.state;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-belgesel-"));
  try {
    const font = titleFont();
    const fontArg = font ? `fontfile='${escFilter(font)}':` : "";
    let texts = 0;
    const draw = (text: string, rest: string) => {
      const f = path.join(tmp, `yazi-${texts++}.txt`);
      fs.writeFileSync(f, text);
      return `drawtext=${fontArg}textfile='${escFilter(f)}':expansion=none:${rest}`;
    };

    // 1) Anlatım: servis kapalıysa film sessiz anlatımla kurulur, teknik rapor bunu hata olarak gösterir
    const spoken = s.segments.map((g, i) => ({ i, text: g.narration.trim() })).filter((x) => x.text);
    const voice = new Map<number, { file: string; duration: number }>();
    let voiceError = "";
    if (spoken.length) {
      try {
        const files = await narrate(spoken.map((x) => x.text), path.join(tmp, "anlatim"));
        files.forEach((f, k) => voice.set(spoken[k].i, f));
      } catch (e) {
        voiceError = (e as Error).message;
      }
    }

    // 2) Bölümler: hepsi aynı biçimde görüntü + PCM ses
    const parts: { v: string; a: string }[] = [];
    const cues: Cue[] = [];
    let total = 0;
    for (const [i, g] of s.segments.entries()) {
      const vo = voice.get(i);
      const m = g.kind === "malzeme" ? s.materials.find((x) => x.id === g.ref) : undefined;
      const img = g.kind === "gorsel" ? findImage(g.ref) : null;
      if (g.kind === "malzeme" && !m) throw new Error(`Bölüm ${i + 1}: malzeme bulunamadı.`);
      if (g.kind === "gorsel" && !img) throw new Error(`Bölüm ${i + 1}: görsel bulunamadı.`);
      const src = m ? materialPath(input.projectId, m.file) : null;
      if (src && !fs.existsSync(src)) throw new Error(`Bölüm ${i + 1}: "${m!.title}" dosyası diskte yok.`);

      let d = Math.max(g.durSec, vo ? vo.duration + 0.6 : 0);
      // Kayıttan uzun bölüm donuk kareyle uzatılmaz; yalnızca anlatım gerektiriyorsa son kare bekler
      if (m && m.media !== "image" && m.durationSec) d = Math.max(Math.min(d, m.durationSec - g.in), vo ? vo.duration + 0.6 : 1);
      const frames = Math.max(FPS, Math.round(d * FPS));
      d = frames / FPS;

      const vf: string[] = [];
      const args: string[] = [];
      const still = m?.media === "image" ? src : img ? imagePath(img) : null;
      if (still) {
        const z = i % 2 ? `max(1.08-0.08*on/${frames},1)` : `min(1+0.08*on/${frames},1.08)`;
        args.push("-loop", "1", "-i", still);
        vf.push(`scale=${W * 2}:${H * 2}:force_original_aspect_ratio=decrease,pad=${W * 2}:${H * 2}:(ow-iw)/2:(oh-ih)/2:color=0x15110d`, `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS}`);
      } else if (m?.media === "video") {
        args.push("-ss", String(g.in), "-i", src!);
        vf.push(`scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x15110d,setsar=1,fps=${FPS}`, `tpad=stop_mode=clone:stop_duration=${d}`);
      } else {
        args.push("-f", "lavfi", "-i", `color=c=0x1c1611:s=${W}x${H}:r=${FPS}`);
      }
      if (still || m) vf.push(...colorFilter(s.color));
      if (font) {
        const card = !still && m?.media !== "video";
        if (g.caption.trim())
          vf.push(
            card
              ? draw(wrap(g.caption.trim(), 38), `fontcolor=0xF6E7C8:fontsize=44:line_spacing=14:x=(w-text_w)/2:y=(h-text_h)/2`)
              : draw(wrap(g.caption.trim(), 60), `fontcolor=0xF6E7C8:fontsize=30:line_spacing=8:box=1:boxcolor=0x15110d@0.62:boxborderw=14:x=64:y=h-text_h-72`),
          );
        else if (m?.person.trim()) vf.push(draw(m.person.trim(), `fontcolor=0xF6E7C8:fontsize=30:box=1:boxcolor=0x15110d@0.62:boxborderw=14:x=64:y=h-text_h-72:enable='lt(t,5)'`));
        if (img || m?.aiGenerated) vf.push(draw(AI_LABEL, `fontcolor=white@0.9:fontsize=20:box=1:boxcolor=black@0.55:boxborderw=8:x=32:y=32`));
      } else if (img || m?.aiGenerated) throw new Error("Yapay görüntü etiketi için yazı tipi bulunamadı. STUDYO_FONT ile bir TTF dosyası göster.");
      if (i === 0) vf.push("fade=t=in:d=0.6");
      if (i === s.segments.length - 1) vf.push(`fade=t=out:st=${(d - 0.6).toFixed(2)}:d=0.6`);
      vf.push("format=yuv420p");
      const v = path.join(tmp, `b${i}.mp4`);
      await ffmpeg([...args, "-an", "-vf", vf.join(","), "-frames:v", String(frames), "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", v]);

      const a = path.join(tmp, `b${i}.wav`);
      const aArgs: string[] = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
      const af: string[] = [];
      const mix = ["[0:a]"];
      if (src && m!.media !== "image" && (await hasAudio(src))) {
        aArgs.push("-ss", String(g.in), "-t", d.toFixed(3), "-i", src);
        af.push(`[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vo ? 0.18 : 1},afade=t=in:d=0.08,afade=t=out:st=${Math.max(0, d - 0.12).toFixed(2)}:d=0.12[k]`);
        mix.push("[k]");
      }
      if (vo) {
        aArgs.push("-i", vo.file);
        af.push(`[${mix.length}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=200|200[vo]`);
        mix.push("[vo]");
      }
      af.push(`${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=first[o]`);
      await ffmpeg([...aArgs, "-filter_complex", af.join(";"), "-map", "[o]", "-t", d.toFixed(3), "-c:a", "pcm_s16le", a]);
      parts.push({ v, a });

      // Altyazı: anlatım varsa anlatım, yoksa röportajın bu aralığa düşen sözleri
      if (g.narration.trim()) cues.push({ start: total + 0.2, end: total + (vo ? 0.2 + vo.duration : d), text: g.narration.trim() });
      else if (m)
        for (const c of m.transcript)
          if (c.end > g.in && c.start < g.in + d) cues.push({ start: total + Math.max(0, c.start - g.in), end: total + Math.min(d, c.end - g.in), text: c.text });
      total += d;
    }

    // 3) Birleştir, müziği sözün altına çek, yayın ses yüksekliğine getir
    const list = (key: "v" | "a") => {
      const f = path.join(tmp, `liste-${key}.txt`);
      fs.writeFileSync(f, parts.map((p) => `file '${p[key].replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
      return ["-f", "concat", "-safe", "0", "-i", f];
    };
    const T = total.toFixed(3);
    const music = s.musicId ? findMedia(s.musicId) : null;
    const voiceBus = path.join(tmp, "soz.wav");
    await ffmpeg([...list("a"), "-c", "copy", voiceBus]);
    const loud = "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000";
    const af = music
      ? `[2:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.4,afade=t=in:d=2,afade=t=out:st=${Math.max(0, total - 3).toFixed(2)}:d=3[m];[1:a]asplit=2[s1][s2];[m][s2]sidechaincompress=threshold=0.03:ratio=8:attack=30:release=600[d];[s1][d]amix=inputs=2:normalize=0:duration=first,${loud}[o]`
      : `[1:a]${loud}[o]`;
    fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
    const id = newMediaId();
    const file = path.join(MEDIA_DIRS.video, `${id}.mp4`);
    await ffmpeg(
      [
        ...list("v"), "-i", voiceBus,
        ...(music ? ["-stream_loop", "-1", "-t", T, "-i", mediaFilePath("music", music.file)] : []),
        "-filter_complex", af, "-map", "0:v", "-map", "[o]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", T, "-movflags", "+faststart", file,
      ],
      60 * 60_000,
    );
    let subtitles: string | undefined;
    if (cues.length) {
      subtitles = `${id}.srt`;
      fs.writeFileSync(path.join(MEDIA_DIRS.video, subtitles), cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n"), "utf8");
    }
    const qc = await technicalReport(file, total, cues, { spoken: spoken.length, voiced: voice.size, error: voiceError });
    const media = saveMeta({
      id, kind: "video", file: path.basename(file), title: `${input.title} · denetim kopyası`, prompt: `${s.segments.length} bölümlük belgesel kurgusu`,
      engine: "ffmpeg", model: "Belgesel Masası (FFmpeg)", projectId: input.projectId, agentId: "editor", sourceMessageId: null,
      durationSec: Math.round(total * 10) / 10, ...(subtitles ? { subtitles } : {}), draft: true, createdAt: new Date().toISOString(),
    });
    return { media, qc };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Biten dosya ölçülür: süre, ses yüksekliği ve tepe, siyah ekran, uzun sessizlik, altyazı, bozuk harf, eksik anlatım. */
export async function technicalReport(file: string, expected: number, cues: Cue[], narration: { spoken: number; voiced: number; error: string }): Promise<QcItem[]> {
  const { stderr } = await exec(
    ffmpegBin(),
    ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=n=-50dB:d=4,ebur128=peak=true", "-vf", "blackdetect=d=1.5:pix_th=0.06", "-f", "null", "-"],
    { timeout: 60 * 60_000, killSignal: "SIGKILL", maxBuffer: 256 * 1024 * 1024 },
  );
  const out: QcItem[] = [];
  const duration = await durationOf(file);
  out.push({ code: "sure", level: Math.abs(duration - expected) <= 1 ? "tamam" : "hata", value: `${duration.toFixed(1)} / ${expected.toFixed(1)} sn` });

  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  const lufs = parseFloat(/I:\s*(-?[\d.]+|-inf) LUFS/.exec(summary)?.[1] ?? "NaN");
  const peak = parseFloat(/Peak:\s*(-?[\d.]+|-inf) dBFS/.exec(summary)?.[1] ?? "NaN");
  if (!Number.isFinite(lufs) || lufs <= -60) out.push({ code: "ses_yok", level: "hata", value: "" });
  else {
    out.push({ code: "ses_yuksekligi", level: Math.abs(lufs + 16) <= 2 ? "tamam" : "uyari", value: `${lufs} LUFS` });
    out.push({ code: "ses_tepe", level: peak <= -1 ? "tamam" : peak <= 0 ? "uyari" : "hata", value: `${peak} dBTP` });
  }
  const spans = (re: RegExp) => [...stderr.matchAll(re)].map((m) => `${Math.floor(+m[1] / 60)}:${String(Math.floor(+m[1] % 60)).padStart(2, "0")}`);
  const black = spans(/black_start:([\d.]+)/g);
  out.push({ code: "siyah", level: black.length ? "uyari" : "tamam", value: black.slice(0, 8).join(", ") });
  const silent = spans(/silence_start: ([\d.]+)/g);
  out.push({ code: "sessizlik", level: silent.length ? "uyari" : "tamam", value: silent.slice(0, 8).join(", ") });

  const badCue = cues.some((c) => c.end <= c.start || !c.text.trim() || c.end > expected + 1);
  out.push({ code: "altyazi", level: badCue ? "hata" : cues.length ? "tamam" : "uyari", value: String(cues.length) });
  // Yanlış kodlanmış Türkçe harf: "Ã¼", "ÅŸ", "Ä±" gibi ikililer ya da � işareti
  const broken = cues.filter((c) => /\uFFFD|Ã[\u0080-\u00BF]|Å[\u0178\u0080-\u00BF]|Ä[\u0080-\u00BF\u0178±°]/.test(c.text)).length;
  out.push({ code: "karakter", level: broken ? "hata" : "tamam", value: broken ? String(broken) : "" });
  if (narration.spoken) out.push({ code: "anlatim", level: narration.voiced < narration.spoken ? "hata" : "tamam", value: narration.error || `${narration.voiced}/${narration.spoken}` });
  return out;
}
