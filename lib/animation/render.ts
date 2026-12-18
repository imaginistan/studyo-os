/**
 * Kod Sahnesi render'ı: sahne betiği → kare kare SVG → resvg (tarayıcısız, CPU) → FFmpeg → .mp4
 *
 * GPU, tarayıcı ya da ücretli API gerekmez. resvg küçük bir yerel kütüphanedir (MPL-2.0); FFmpeg zaten
 * animatik hattında kullanılıyor. Kareler diske yazılmaz, ham piksel olarak doğrudan FFmpeg'e akar.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { Resvg, type ResvgRenderOptions } from "@resvg/resvg-js";
import { ffmpegBin } from "@/lib/media/ffmpeg";
import { canvasSize, frameSvg, imageSources, usesGrain, type Scene } from "./sahne";

export type RenderQuality = "taslak" | "final" | "yuksek";
const QUALITY_SCALE: Record<RenderQuality, number> = { taslak: 0.5, final: 1, yuksek: 1.5 };

/** Türkçe harfleri taşıyan yazı tipleri: önce projeyle gelenler, sonra sistemdekiler. */
function fontFiles(): string[] {
  const dirs = [path.join(process.cwd(), "lib", "animation", "fonts"), path.join(process.cwd(), "public", "fonts"), process.env.STUDYO_FONT_DIR].filter(Boolean) as string[];
  const bundled = dirs.flatMap((d) => {
    try {
      return fs.readdirSync(/*turbopackIgnore: true*/ d).filter((f) => /\.(ttf|otf)$/i.test(f)).map((f) => path.join(d, f));
    } catch {
      return [];
    }
  });
  const system = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    "/usr/share/fonts/TTF/DejaVuSerif.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "C:\\Windows\\Fonts\\georgia.ttf",
    "C:\\Windows\\Fonts\\arial.ttf",
    "/System/Library/Fonts/Supplemental/Georgia.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
  ].filter((f) => fs.existsSync(/*turbopackIgnore: true*/ f));
  return [...bundled, ...system];
}

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif" };

function dataUri(file: string): string | null {
  try {
    const ext = path.extname(file).slice(1).toLowerCase();
    if (!MIME[ext] || ext === "webp" || ext === "avif") return null; // resvg yalnızca PNG/JPEG okur
    return `data:${MIME[ext]};base64,${fs.readFileSync(/*turbopackIgnore: true*/ file).toString("base64")}`;
  } catch {
    return null;
  }
}

/** Film greni: birkaç gürültü dokusu bir kez üretilir, karelerde sırayla döner. */
function grainTextures(W: number, H: number, opts: ResvgRenderOptions): string[] {
  const w = Math.round(W / 2);
  const h = Math.round(H / 2);
  return [3, 17, 29, 41].map((seed) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed}"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>`;
    const png = new Resvg(svg, { ...opts, fitTo: { mode: "original" } }).render().asPng();
    return `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  });
}

/** Sahnenin sade sesi (zemin gürültüsü, kalp atışı) için FFmpeg girdileri; tarayıcı motoru da kullanır. */
export function audioArgs(scene: Pick<Scene, "durSec" | "fadeIn" | "fadeOut" | "sound">, firstInput = 1): { inputs: string[]; filter: string | null } {
  const s = scene.sound;
  if (!s || (s.bed === "none" && !s.heartbeat)) return { inputs: [], filter: null };
  const d = scene.durSec.toFixed(2);
  const inputs: string[] = [];
  const labels: string[] = [];
  let k = firstInput;
  if (s.bed !== "none") {
    inputs.push("-f", "lavfi", "-i", `anoisesrc=color=${s.bed}:amplitude=${s.bedLevel.toFixed(3)}:sample_rate=44100:duration=${d}`);
    labels.push(`[${k}:a]lowpass=f=1200[a${k}]`);
    k++;
  }
  if (s.heartbeat) {
    const p = (60 / s.heartbeat).toFixed(4);
    const f = s.heartbeatFrom.toFixed(2);
    // "lub-dub": iki alçak frekanslı darbe, üstel sönümle
    const expr = `if(gte(t\\,${f})\\,0.9*sin(2*PI*52*t)*exp(-16*mod(t-${f}\\,${p}))+0.6*sin(2*PI*44*t)*exp(-16*max(0\\,mod(t-${f}\\,${p})-0.28))*gte(mod(t-${f}\\,${p})\\,0.28)\\,0)`;
    inputs.push("-f", "lavfi", "-i", `aevalsrc=exprs=${expr}:s=44100:d=${d}`);
    labels.push(`[${k}:a]lowpass=f=160,volume=1.6[a${k}]`);
    k++;
  }
  const mixIn = labels.map((_, i) => `[a${i + firstInput}]`).join("");
  const fadeOut = Math.max(0, scene.durSec - Math.max(0.5, scene.fadeOut)).toFixed(2);
  const filter = `${labels.join(";")};${mixIn}amix=inputs=${labels.length}:normalize=0,afade=t=in:d=${Math.max(0.3, scene.fadeIn).toFixed(2)},afade=t=out:st=${fadeOut}:d=${Math.max(0.5, scene.fadeOut).toFixed(2)}[aout]`;
  return { inputs, filter };
}

export interface RenderResult {
  file: string;
  frames: number;
  width: number;
  height: number;
  durationSec: number;
  ms: number;
}

export async function renderScene(
  scene: Scene,
  o: {
    outFile: string;
    quality?: RenderQuality;
    /** Görsel katmanı kaynağını dosya yoluna çevirir; null → katman atlanır */
    resolveImage?: (src: string) => string | null;
    onProgress?: (done: number, total: number) => void;
    /** Yalnızca bu saniyeye kadar (önizleme) */
    untilSec?: number;
  },
): Promise<RenderResult> {
  const started = Date.now();
  const { W, H } = canvasSize(scene.aspect);
  const scale = QUALITY_SCALE[o.quality ?? "final"];
  const outW = Math.round((W * scale) / 2) * 2;
  const outH = Math.round((H * scale) / 2) * 2;
  const files = fontFiles();
  const opts: ResvgRenderOptions = {
    fitTo: { mode: "width", value: outW },
    font: { fontFiles: files, loadSystemFonts: files.length === 0, defaultFontFamily: "DejaVu Serif" },
    shapeRendering: 2,
    textRendering: 1,
    imageRendering: 0,
  };

  const hrefCache = new Map<string, string | null>();
  for (const src of imageSources(scene.layers)) {
    const file = o.resolveImage?.(src) ?? null;
    hrefCache.set(src, file ? dataUri(file) : null);
  }
  const grain = usesGrain(scene.layers) ? grainTextures(W, H, opts) : [];

  const dur = Math.min(scene.durSec, o.untilSec ?? scene.durSec);
  const total = Math.max(1, Math.round(dur * scene.fps));
  fs.mkdirSync(path.dirname(o.outFile), { recursive: true });

  const audio = audioArgs(scene);
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${outW}x${outH}`,
    "-r",
    String(scene.fps),
    "-i",
    "pipe:0",
    ...audio.inputs,
    ...(audio.filter ? ["-filter_complex", audio.filter, "-map", "0:v", "-map", "[aout]", "-c:a", "aac", "-b:a", "160k"] : []),
    "-c:v",
    "libx264",
    "-preset",
    o.quality === "taslak" ? "veryfast" : "medium",
    "-crf",
    o.quality === "taslak" ? "23" : "18",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-t",
    dur.toFixed(3),
    o.outFile,
  ];
  const proc = spawn(ffmpegBin(), args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (b) => (stderr = (stderr + String(b)).slice(-2000)));
  const done = new Promise<void>((resolve, reject) => {
    proc.on("error", (e: NodeJS.ErrnoException) =>
      reject(new Error(e.code === "ENOENT" ? "FFmpeg bu bilgisayarda kurulu değil. Linux: sudo apt install ffmpeg · Windows: winget install ffmpeg · macOS: brew install ffmpeg" : e.message)),
    );
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg hatası: ${stderr.trim().split("\n").slice(-2).join(" ").slice(0, 300) || `çıkış kodu ${code}`}`))));
  });
  const write = (buf: Buffer) =>
    new Promise<void>((resolve, reject) => {
      if (proc.stdin.destroyed) return reject(new Error(`FFmpeg erken kapandı. ${stderr.slice(-200)}`));
      proc.stdin.write(buf, (err) => (err ? reject(err) : resolve()));
    });

  try {
    for (let f = 0; f < total; f++) {
      const t = f / scene.fps;
      const svg = frameSvg(scene, t, { W, H, frame: f, grain, imageHref: (src) => hrefCache.get(src) ?? null });
      const img = new Resvg(svg, opts).render();
      if (img.width !== outW || img.height !== outH) throw new Error(`Kare boyutu beklenmedik: ${img.width}×${img.height}`);
      await write(Buffer.from(img.pixels));
      if (o.onProgress && (f % scene.fps === 0 || f === total - 1)) o.onProgress(f + 1, total);
    }
    proc.stdin.end();
    await done;
  } catch (e) {
    proc.kill("SIGKILL");
    await done.catch(() => {});
    throw e;
  }
  return { file: o.outFile, frames: total, width: outW, height: outH, durationSec: total / scene.fps, ms: Date.now() - started };
}

/** Tek kare PNG (önizleme, storyboard karesi) */
export function renderStill(scene: Scene, t: number, o: { quality?: RenderQuality; resolveImage?: (src: string) => string | null } = {}): Buffer {
  const { W, H } = canvasSize(scene.aspect);
  const outW = Math.round((W * QUALITY_SCALE[o.quality ?? "final"]) / 2) * 2;
  const files = fontFiles();
  const opts: ResvgRenderOptions = { fitTo: { mode: "width", value: outW }, font: { fontFiles: files, loadSystemFonts: files.length === 0, defaultFontFamily: "DejaVu Serif" } };
  const href = new Map(imageSources(scene.layers).map((s) => [s, (() => { const f = o.resolveImage?.(s); return f ? dataUri(f) : null; })()]));
  const grain = usesGrain(scene.layers) ? grainTextures(W, H, opts) : [];
  return Buffer.from(new Resvg(frameSvg(scene, t, { W, H, frame: Math.round(t * scene.fps), grain, imageHref: (s) => href.get(s) ?? null }), opts).render().asPng());
}
