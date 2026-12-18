/**
 * Sinema motoru: HTML/JS (Three.js, Canvas, CSS) ile yazılmış sahneyi başsız Chrome'da kare kare çizip .mp4 yapar.
 *
 * Neden: en iyi görüntü için gerçek 3D (perspektif, ışık, gölge), alan derinliği, parıltı (bloom), shader tabanlı
 * mürekkep ve kâğıt dokusu, gerçek tipografi ve CSS efektleri. GPU gerekmez: GPU yoksa Chrome'un yazılım WebGL'i
 * (SwiftShader) kullanılır; yavaştır ama görüntü aynıdır. Ücretli hiçbir şey çağrılmaz.
 *
 * Sahne sözleşmesi (ajan ya da insan yazar):
 *   <script type="module">
 *     import * as THREE from "three";
 *     import { sinema, anahtar, aralik } from "atolye";
 *     Sahne.kur({ sure: 12, fps: 24, en: 1920, boy: 1080, ciz(t) { ... yalnızca t'ye bağlı çiz ... } });
 *   </script>
 * Kare zamanı sanaldır: performance.now, Date.now, requestAnimationFrame ve Math.random sahne saatine bağlanır,
 * böylece her render aynı filmi verir ve kareler paralel çizilebilir.
 *
 * Yalıtım (.invalid hiçbir zaman çözülmeyen ayrılmış bir alan adıdır): sayfa yalnızca https://sahne.invalid/ altındaki çalışma zamanı dosyalarını (Three.js, atolye.js,
 * yazı tipleri, izin verilen görseller) görebilir; başka her ağ isteği ve dosya erişimi engellenir.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Browser, Page } from "playwright-core";
import { ffmpegBin } from "@/lib/media/ffmpeg";
import { audioArgs } from "./render";
import type { Scene } from "./sahne";

const ORIGIN = "https://sahne.invalid";
const ROOT = process.cwd();
const RUNTIME_DIR = path.join(ROOT, "lib", "animation", "calisma-zamani");
const FONT_DIR = path.join(ROOT, "lib", "animation", "fonts");
const THREE_DIR = path.join(ROOT, "node_modules", "three");

/* ---------------- Chrome'u bul ---------------- */

export async function findChrome(): Promise<string | null> {
  const env = process.env.STUDYO_CHROME || process.env.CHROME_PATH;
  if (env && fs.existsSync(/*turbopackIgnore: true*/ env)) return env;
  const home = os.homedir();
  const candidates = [
    // Playwright ile indirilen (npx playwright-core install chromium)
    ...(() => {
      try {
        const base = process.env.PLAYWRIGHT_BROWSERS_PATH || (process.platform === "win32" ? path.join(home, "AppData", "Local", "ms-playwright") : process.platform === "darwin" ? path.join(home, "Library", "Caches", "ms-playwright") : path.join(home, ".cache", "ms-playwright"));
        return fs
          .readdirSync(/*turbopackIgnore: true*/ base)
          .filter((d) => /^chromium-\d+/.test(d))
          .sort()
          .reverse()
          .flatMap((d) => [
            path.join(base, d, "chrome-linux64", "chrome"),
            path.join(base, d, "chrome-linux", "chrome"),
            path.join(base, d, "chrome-win64", "chrome.exe"),
            path.join(base, d, "chrome-win", "chrome.exe"),
            path.join(base, d, "chrome-mac-arm64", "Chromium.app", "Contents", "MacOS", "Chromium"),
            path.join(base, d, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
          ]);
      } catch {
        return [];
      }
    })(),
    "/opt/pw-browsers/chromium/chrome-linux64/chrome",
    ...(() => {
      try {
        return fs
          .readdirSync("/opt/pw-browsers")
          .filter((d) => /^chromium-\d+/.test(d))
          .map((d) => path.join("/opt/pw-browsers", d, "chrome-linux64", "chrome"));
      } catch {
        return [];
      }
    })(),
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    "/usr/bin/microsoft-edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  return candidates.find((c) => fs.existsSync(/*turbopackIgnore: true*/ c)) ?? null;
}

export const CHROME_MISSING =
  "Sinema motoru için Chrome ya da Chromium gerekli, bu bilgisayarda bulunamadı. Kurmak için proje klasöründe: npx playwright-core install chromium (bir kez, ~150 MB). İstersen sahne tarayıcısız yedek motorla (JSON betik) da çizilebilir.";

/* ---------------- sayfa ---------------- */

const MIME: Record<string, string> = { js: "text/javascript", mjs: "text/javascript", html: "text/html", css: "text/css", ttf: "font/ttf", otf: "font/otf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", json: "application/json" };

/** Sahne sayfasının göreceği dosyalar: yalnızca bu kökler, ../ kaçışı yok. */
function serve(url: URL, assets: Map<string, string>): { body: Buffer; type: string } | null {
  const p = decodeURIComponent(url.pathname);
  const roots: [string, string][] = [
    ["/three/", THREE_DIR],
    ["/atolye/", RUNTIME_DIR],
    ["/fontlar/", FONT_DIR],
  ];
  for (const [prefix, dir] of roots) {
    if (!p.startsWith(prefix)) continue;
    const file = path.resolve(dir, "." + p.slice(prefix.length - 1));
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(/*turbopackIgnore: true*/ file)) return null;
    return { body: fs.readFileSync(/*turbopackIgnore: true*/ file), type: MIME[path.extname(file).slice(1).toLowerCase()] ?? "application/octet-stream" };
  }
  if (p.startsWith("/gorsel/")) {
    const file = assets.get(p.slice("/gorsel/".length));
    if (file && fs.existsSync(/*turbopackIgnore: true*/ file)) return { body: fs.readFileSync(/*turbopackIgnore: true*/ file), type: MIME[path.extname(file).slice(1).toLowerCase()] ?? "image/png" };
  }
  return null;
}

const HEAD = `<meta charset="utf-8">
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/","atolye":"${ORIGIN}/atolye/atolye.js"}}</script>
<script src="${ORIGIN}/atolye/zaman.js"></script>
<link rel="stylesheet" href="${ORIGIN}/atolye/fontlar.css">`;

/** Ajanın yazdığı HTML'i (tam belge ya da parça) çalışma zamanıyla sarar. */
export function wrapHtml(html: string): string {
  const src = html.trim();
  if (/<head[^>]*>/i.test(src)) return src.replace(/<head([^>]*)>/i, (m) => `${m}\n${HEAD}`);
  if (/<html[^>]*>/i.test(src)) return src.replace(/<html([^>]*)>/i, (m) => `${m}<head>${HEAD}</head>`);
  return `<!doctype html><html lang="tr"><head>${HEAD}<style>html,body{margin:0;padding:0;overflow:hidden;background:#000}</style></head><body>\n${src}\n</body></html>`;
}

export interface HtmlSceneInfo {
  sure: number;
  fps: number;
  en: number;
  boy: number;
  baslik?: string;
  not?: string;
  ses?: Scene["sound"];
}

async function openScene(browser: Browser, doc: string, assets: Map<string, string>, errors: string[]): Promise<{ page: Page; info: HtmlSceneInfo }> {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, javaScriptEnabled: true, acceptDownloads: false, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === ORIGIN) {
      if (url.pathname === "/" || url.pathname === "/index.html") return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: doc });
      const hit = serve(url, assets);
      if (hit) return route.fulfill({ status: 200, contentType: hit.type, body: hit.body });
      return route.fulfill({ status: 404, body: "" });
    }
    if (url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    return route.abort("blockedbyclient");
  });
  await page.goto(`${ORIGIN}/index.html`, { waitUntil: "load", timeout: 60_000 });
  // Sahne.kur çağrılana kadar bekle; sayfa hata verdiyse 60 sn beklemeden çık
  const loaded = Date.now();
  for (;;) {
    if (await page.evaluate(() => (window as unknown as { __sahne?: unknown }).__sahne !== undefined)) break;
    const waited = Date.now() - loaded;
    if (waited > 60_000 || (errors.length && waited > 4_000))
      throw new Error(`Sahne kurulmadı: sayfa Sahne.kur({...}) çağırmadı.${errors.length ? ` Hata: ${errors.slice(-2).join(" · ")}` : ""}`);
    await page.waitForTimeout(150);
  }
  const info = (await page.evaluate(() => (window as unknown as { __sahne: HtmlSceneInfo }).__sahne)) as HtmlSceneInfo;
  await page.setViewportSize({ width: info.en, height: info.boy });
  // Sahne hazırlığı (doku, yazı tipi) bitsin
  await page.evaluate(() => (window as unknown as { __hazir: () => Promise<void> }).__hazir());
  return { page, info };
}

async function frameAt(page: Page, t: number, info: HtmlSceneInfo): Promise<Buffer> {
  await page.evaluate((tt) => (window as unknown as { __ciz: (t: number) => Promise<void> }).__ciz(tt), t);
  return page.screenshot({ type: "png", clip: { x: 0, y: 0, width: info.en, height: info.boy }, animations: "allow", caret: "initial", scale: "css" });
}

export interface HtmlRenderResult {
  file: string;
  frames: number;
  width: number;
  height: number;
  durationSec: number;
  ms: number;
  info: HtmlSceneInfo;
  warnings: string[];
}

export async function renderHtmlScene(
  html: string,
  o: {
    outFile: string;
    /** Sahnenin /gorsel/<ad> ile isteyebileceği dosyalar */
    assets?: Map<string, string>;
    workers?: number;
    /** Yarı çözünürlük (taslak) */
    draft?: boolean;
    untilSec?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<HtmlRenderResult> {
  const started = Date.now();
  const exe = await findChrome();
  if (!exe) throw new Error(CHROME_MISSING);
  const { chromium } = await import("playwright-core");
  const gpu = process.env.STUDYO_GPU === "1";
  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    args: [
      ...(gpu ? ["--enable-gpu-rasterization"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
      "--ignore-gpu-blocklist",
      "--enable-webgl",
      "--font-render-hinting=none",
      "--hide-scrollbars",
      "--mute-audio",
      "--dns-prefetch-disable",
      "--no-pings",
      "--disable-features=NetworkPrediction,OptimizationHints,MediaRouter",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  const errors: string[] = [];
  const assets = o.assets ?? new Map();
  const doc = wrapHtml(html);
  let proc: ReturnType<typeof spawn> | null = null;
  try {
    const first = await openScene(browser, doc, assets, errors);
    const info = first.info;
    if (o.draft) {
      info.en = Math.round(info.en / 4) * 2;
      info.boy = Math.round(info.boy / 4) * 2;
      await first.page.setViewportSize({ width: info.en, height: info.boy });
      await first.page.evaluate(([w, h]) => (window as unknown as { __boyut?: (w: number, h: number) => void }).__boyut?.(w, h), [info.en, info.boy]);
    }
    const dur = Math.min(info.sure, o.untilSec ?? info.sure);
    const total = Math.max(1, Math.round(dur * info.fps));
    const nWorkers = Math.max(1, Math.min(o.workers ?? Math.max(1, Math.min(4, os.cpus().length - 1)), Math.ceil(total / 24)));
    const pages: Page[] = [first.page];
    for (let i = 1; i < nWorkers; i++) {
      const p = await openScene(browser, doc, assets, errors);
      if (o.draft) {
        await p.page.setViewportSize({ width: info.en, height: info.boy });
        await p.page.evaluate(([w, h]) => (window as unknown as { __boyut?: (w: number, h: number) => void }).__boyut?.(w, h), [info.en, info.boy]);
      }
      pages.push(p.page);
    }

    fs.mkdirSync(path.dirname(o.outFile), { recursive: true });
    const sound = { durSec: dur, fadeIn: 0.5, fadeOut: 0.8, sound: info.ses };
    const audio = audioArgs(sound);
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-c:v",
      "png",
      "-framerate",
      String(info.fps),
      "-i",
      "pipe:0",
      ...audio.inputs,
      ...(audio.filter ? ["-filter_complex", audio.filter, "-map", "0:v", "-map", "[aout]", "-c:a", "aac", "-b:a", "192k"] : []),
      "-c:v",
      "libx264",
      "-preset",
      o.draft ? "veryfast" : "medium",
      "-crf",
      o.draft ? "22" : "18",
      "-tune",
      "grain",
      "-maxrate",
      o.draft ? "8M" : "24M",
      "-bufsize",
      o.draft ? "16M" : "48M",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-t",
      dur.toFixed(3),
      o.outFile,
    ];
    const ff = spawn(ffmpegBin(), args, { stdio: ["pipe", "ignore", "pipe"] });
    proc = ff;
    let stderr = "";
    ff.stderr!.on("data", (b) => (stderr = (stderr + String(b)).slice(-2000)));
    const done = new Promise<void>((resolve, reject) => {
      ff.on("error", (e: NodeJS.ErrnoException) => reject(new Error(e.code === "ENOENT" ? "FFmpeg bu bilgisayarda kurulu değil." : e.message)));
      ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg hatası: ${stderr.trim().split("\n").slice(-2).join(" ").slice(0, 300) || `çıkış kodu ${code}`}`))));
    });

    // Kareler sırayla FFmpeg'e akar; işçiler ardışık bloklar çizer, en fazla ~48 kare önden gider.
    const ready = new Map<number, Buffer>();
    let next = 0;
    let waiters: (() => void)[] = [];
    const wake = () => {
      const w = waiters;
      waiters = [];
      w.forEach((f) => f());
    };
    const writer = (async () => {
      while (next < total) {
        const buf = ready.get(next);
        if (!buf) {
          await new Promise<void>((r) => waiters.push(r));
          continue;
        }
        ready.delete(next);
        await new Promise<void>((resolve, reject) => ff.stdin!.write(buf, (e) => (e ? reject(e) : resolve())));
        next++;
        if (o.onProgress && (next % info.fps === 0 || next === total)) o.onProgress(next, total);
        wake();
      }
      ff.stdin!.end();
    })();
    const per = Math.ceil(total / pages.length);
    await Promise.all(
      pages.map(async (page, w) => {
        for (let f = w * per; f < Math.min(total, (w + 1) * per); f++) {
          while (f - next > 48) await new Promise<void>((r) => waiters.push(r));
          ready.set(f, await frameAt(page, f / info.fps, info));
          wake();
        }
      }),
    );
    await writer;
    await done;
    const warnings = [...new Set(errors)].slice(0, 5);
    return { file: o.outFile, frames: total, width: info.en, height: info.boy, durationSec: total / info.fps, ms: Date.now() - started, info, warnings };
  } catch (e) {
    proc?.kill("SIGKILL");
    const msg = (e as Error).message;
    throw new Error(errors.length && !msg.includes(errors[0]) ? `${msg} · Sahne hatası: ${errors.slice(-2).join(" · ")}` : msg);
  } finally {
    await browser.close().catch(() => {});
  }
}

/** Tek kare PNG (önizleme) */
export async function renderHtmlStill(html: string, t: number, assets = new Map<string, string>()): Promise<Buffer> {
  const exe = await findChrome();
  if (!exe) throw new Error(CHROME_MISSING);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--font-render-hinting=none", "--hide-scrollbars"] });
  const errors: string[] = [];
  try {
    const { page, info } = await openScene(browser, wrapHtml(html), assets, errors);
    const png = await frameAt(page, t, info);
    if (errors.length) console.warn("[Sinema motoru]", errors.slice(-3).join(" · "));
    return png;
  } finally {
    await browser.close().catch(() => {});
  }
}
