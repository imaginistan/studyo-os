/**
 * Röportaj deşifresi: bilgisayarda çalışan faster-whisper (ücretsiz, CPU). Kayıt dışarı gönderilmez.
 * Kurulu değilse iş durmaz; deşifre elle ya da SRT olarak yapıştırılabilir.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { envValue } from "@/lib/llm/settings";
import { ffmpeg } from "@/lib/media/ffmpeg";
import { DATA_DIR, ROOT } from "@/lib/paths";
import type { Cue } from "./types";

const exec = promisify(execFile);
const TIMEOUT = 3 * 60 * 60_000;

export async function transcribe(file: string, lang: string): Promise<Cue[]> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-desifre-"));
  try {
    const wav = path.join(tmp, "ses.wav");
    await ffmpeg(["-i", file, "-vn", "-ac", "1", "-ar", "16000", wav]);
    const python = envValue("STUDYO_PYTHON") || (process.platform === "win32" ? "python" : "python3");
    const { stdout } = await exec(
      python,
      [path.join(ROOT, "scripts", "desifre.py"), wav, envValue("STUDYO_WHISPER_MODEL") || "small", path.join(DATA_DIR, "modeller", "whisper"), lang],
      { timeout: TIMEOUT, killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024 },
    );
    return JSON.parse(stdout) as Cue[];
  } catch (e) {
    const err = e as { code?: string | number; stderr?: string; killed?: boolean; message?: string };
    if (err.code === "ENOENT" || err.stderr?.includes("faster-whisper-yok"))
      throw new Error("Yerel deşifre için Python ve faster-whisper gerekli: python3 -m pip install faster-whisper. İstersen deşifreyi elle yapıştır.");
    if (err.killed) throw new Error("Deşifre 3 saatte bitmedi ve durduruldu. Kaydı parçalara böl ya da daha küçük bir model seç.");
    // Model ilk kullanımda bir kez indirilir (small ≈ 500 MB); sonrası çevrimdışı çalışır
    if (/huggingface|hf\.co|ConnectionError|LocalEntryNotFound|MaxRetry|resolve host/i.test(err.stderr ?? ""))
      throw new Error("Deşifre modeli indirilemedi. İlk kullanımda bir kez internet gerekir; bağlantını kontrol edip yeniden dene ya da deşifreyi elle yapıştır.");
    throw new Error(`Deşifre yapılamadı: ${(err.stderr || err.message || "bilinmeyen hata").trim().split("\n").at(-1)!.slice(0, 250)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
