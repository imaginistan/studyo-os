/**
 * FFmpeg yardımcıları (kurgu, seslendirme birleştirme, süre ölçümü).
 * FFmpeg sistemde kurulu olmalıdır; yoksa anlaşılır bir hata döner. FFMPEG_PATH ile başka yol verilebilir.
 */
import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { envValue } from "@/lib/llm/settings";

const exec = promisify(execFile);

export function ffmpegBin(): string {
  return envValue("FFMPEG_PATH") || "ffmpeg";
}

function ffprobeBin(): string {
  const f = ffmpegBin();
  return f === "ffmpeg" ? "ffprobe" : f.replace(/ffmpeg(\.exe)?$/i, (_m, e) => `ffprobe${e ?? ""}`);
}

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await exec(ffmpegBin(), ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export async function ffmpeg(args: string[], timeoutMs = 15 * 60_000): Promise<void> {
  try {
    await exec(ffmpegBin(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { timeout: timeoutMs, killSignal: "SIGKILL", maxBuffer: 32 * 1024 * 1024 });
  } catch (e) {
    const err = e as { code?: string; stderr?: string; message?: string; killed?: boolean; signal?: string };
    if (err.killed || err.signal) throw new Error(`FFmpeg ${Math.round(timeoutMs / 60_000)} dakikada bitmedi ve durduruldu. Yeniden denemek genellikle yeter.`);
    if (err.code === "ENOENT") throw new Error("FFmpeg bu bilgisayarda kurulu değil. Linux: sudo apt install ffmpeg · Windows: winget install ffmpeg · macOS: brew install ffmpeg");
    throw new Error(`FFmpeg hatası: ${(err.stderr || String(err.message ?? "").replace(/^Command failed:.*$/m, "") || "bilinmeyen hata").trim().split("\n").slice(-3).join(" ").slice(0, 300)}`);
  }
}

export async function durationOf(file: string): Promise<number> {
  try {
    const { stdout } = await exec(ffprobeBin(), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { timeout: 20_000 });
    const d = parseFloat(stdout.trim());
    return Number.isFinite(d) ? d : 0;
  } catch {
    return 0;
  }
}

/** Türkçe harfleri (ğ, ş, İ…) içeren bir TTF yazı tipi bulur; bulamazsa null (yazı katmanı atlanır). */
export function titleFont(): string | null {
  const candidates = [
    envValue("STUDYO_FONT"),
    "public/fonts/Fraunces.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
    "/usr/share/fonts/TTF/DejaVuSerif.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
    "C:\\Windows\\Fonts\\georgiab.ttf",
    "C:\\Windows\\Fonts\\georgia.ttf",
    "/System/Library/Fonts/Supplemental/Georgia Bold.ttf",
    "/Library/Fonts/Georgia.ttf",
  ].filter(Boolean) as string[];
  return candidates.find((f) => fs.existsSync(/*turbopackIgnore: true*/ f)) ?? null;
}

/** FFmpeg filtre argümanı içinde yol/metin kaçışı */
export function escFilter(s: string): string {
  return s.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/,/g, "\\,").replace(/%/g, "\\%");
}
