/**
 * Yerel HTML/CSS → PDF (ve PNG) dönüştürücü: bilgisayardaki Chrome / Edge / Chromium / Brave'in
 * "headless" yazdırma özelliğini kullanır. Hiçbir ücretli ya da çevrimiçi dönüştürücü servisi yok.
 * Tarayıcı bulunamazsa çağıran taraf HTML dosyasını "Yazdır → PDF olarak kaydet" notuyla bırakır.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const run = promisify(execFile);

let cached: string | null | undefined;

export function findBrowser(): string | null {
  if (cached !== undefined) return cached;
  const env = process.env.STUDYO_CHROME;
  const fixed = [
    env,
    // Windows (Edge her Windows'ta kurulu gelir)
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    // macOS
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  ].filter(Boolean) as string[];
  for (const f of fixed) if (fs.existsSync(/*turbopackIgnore: true*/ f)) return (cached = f);
  if (process.platform !== "win32")
    for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]) {
      try {
        const p = execFileSync("which", [name], { encoding: "utf8", timeout: 3000 }).trim();
        if (p) return (cached = p);
      } catch {}
    }
  return (cached = null);
}

async function headless(args: string[], timeoutMs: number) {
  const bin = findBrowser();
  if (!bin) throw new Error("no-browser");
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-pdf-"));
  try {
    await run(
      bin,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--hide-scrollbars",
        "--allow-file-access-from-files",
        `--user-data-dir=${prof}`,
        ...(process.platform === "linux" && process.getuid?.() === 0 ? ["--no-sandbox"] : []),
        ...args,
      ],
      { timeout: timeoutMs, killSignal: "SIGKILL", windowsHide: true },
    );
  } finally {
    fs.rmSync(prof, { recursive: true, force: true });
  }
}

/** HTML dosyasını PDF'e yazdırır. Başarılıysa true. */
export async function htmlToPdf(htmlFile: string, pdfFile: string): Promise<boolean> {
  if (!findBrowser()) return false;
  try {
    fs.rmSync(pdfFile, { force: true });
    await headless(["--no-pdf-header-footer", "--virtual-time-budget=6000", `--print-to-pdf=${pdfFile}`, pathToFileURL(htmlFile).href], 120_000);
    return fs.existsSync(pdfFile) && fs.statSync(pdfFile).size > 800;
  } catch (e) {
    console.warn("[Stüdyo OS] PDF yazdırılamadı:", (e as Error).message?.slice(0, 200));
    return false;
  }
}

/** HTML dosyasının ekran görüntüsü (ör. 1080×1080 alıntı kartı). */
export async function htmlToPng(htmlFile: string, pngFile: string, width: number, height: number): Promise<boolean> {
  if (!findBrowser()) return false;
  try {
    fs.rmSync(pngFile, { force: true });
    await headless([`--window-size=${width},${height}`, "--virtual-time-budget=4000", `--screenshot=${pngFile}`, pathToFileURL(htmlFile).href], 60_000);
    return fs.existsSync(pngFile);
  } catch (e) {
    console.warn("[Stüdyo OS] Kart görüntüsü alınamadı:", (e as Error).message?.slice(0, 200));
    return false;
  }
}
