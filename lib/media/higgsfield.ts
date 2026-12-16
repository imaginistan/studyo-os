/**
 * Higgsfield — onaylı Hero sağlayıcısı (fal.ai'nin yanında).
 *
 * İki ayrı kapı var, ikisi de aynı kurallarla (önce Onay Merkezi) çalışır:
 *  1) Geliştirici API'si (api.higgsfield.ai): HIGGSFIELD_API_KEY = console/open.higgsfield.ai'den alınan
 *     "KEY_ID:KEY_SECRET" (kopyalandığı gibi). Ayrı, ön ödemeli dolar bakiyesinden düşer.
 *  2) Higgsfield CLI (`higgsfield`): kurucunun kendi aboneliğine `higgsfield auth login` ile bağlanır,
 *     abonelik kredisinden düşer, anahtar gerekmez. Kurulum ve giriş kurucu tarafından yapılır.
 * Anahtar varsa API, yoksa CLI kullanılır.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { envValue } from "@/lib/llm/settings";

const API = "https://api.higgsfield.ai";

/** Görsel: Soul V2 (Higgsfield'ın sinematik modeli), 720p, 16:9. Liste fiyatı ≈0,0032 $/görsel. */
export const HIGGS_IMAGE_MODEL = "higgsfield-ai/soul/v2/standard";
export const HIGGS_IMAGE_USD = 0.0032;
/** Klip: Kling 3.0 Turbo, 720p, 5 sn. Liste fiyatı 0,0839 $/sn → 5 sn ≈0,42 $. */
export const HIGGS_CLIP_I2V = "kling-video/v3.0-turbo/image-to-video";
export const HIGGS_CLIP_T2V = "kling-video/v3.0-turbo/text-to-video";
export const HIGGS_CLIP_SECONDS = 5;
export const HIGGS_CLIP_USD_PER_SEC = 0.0839;

export type HiggsVia = "api" | "cli";

export interface HiggsStatus {
  apiKey: boolean;
  cli: boolean;
  via: HiggsVia | null;
}

const g = globalThis as unknown as { __studyoHiggsCli?: { at: number; ok: boolean } };

function cliBin(): string {
  return envValue("HIGGSFIELD_CLI") || "higgsfield";
}

function run(args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cliBin(), args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const msg = `${stderr || ""}\n${stdout || ""}`.trim() || err.message;
        reject(Object.assign(new Error(msg.slice(0, 400)), { code: (err as NodeJS.ErrnoException).code }));
      } else resolve(stdout);
    });
  });
}

async function cliInstalled(force = false): Promise<boolean> {
  if (!force && g.__studyoHiggsCli && Date.now() - g.__studyoHiggsCli.at < 60_000) return g.__studyoHiggsCli.ok;
  let ok = false;
  try {
    await run(["version"], 8000);
    ok = true;
  } catch {
    ok = false;
  }
  g.__studyoHiggsCli = { at: Date.now(), ok };
  return ok;
}

export async function higgsStatus(force = false): Promise<HiggsStatus> {
  const apiKey = Boolean(envValue("HIGGSFIELD_API_KEY"));
  const cli = await cliInstalled(force);
  return { apiKey, cli, via: apiKey ? "api" : cli ? "cli" : null };
}

/* ---------------- geliştirici API'si ---------------- */

function authHeader(): Record<string, string> {
  const key = envValue("HIGGSFIELD_API_KEY").replace(/^Key\s+/i, "");
  if (!key) throw new Error("Higgsfield API anahtarı yok. Ayarlar → Medya Motorları'ndan gir.");
  return { Authorization: `Key ${key}` };
}

function friendly(status: number, text: string): Error {
  if (status === 401) return new Error("Higgsfield anahtarı reddedildi. Anahtarı open.higgsfield.ai'den kopyaladığın gibi (tamamını) yapıştır.");
  if (status === 403 || /balance|insufficient|credit/i.test(text)) return new Error("Higgsfield API bakiyesi yetersiz. API bakiyesi abonelik kredisinden ayrıdır; open.higgsfield.ai'den yükleyebilir ya da CLI yolunu kullanabilirsin.");
  if (status === 404 || status === 423) return new Error("Bu Higgsfield modeli hesabında açık değil.");
  if (status === 429) return new Error("Higgsfield şu an yoğun (istek sınırı). Biraz sonra tekrar dene.");
  return new Error(`Higgsfield ${status}: ${text.slice(0, 140)}`);
}

async function submit(model: string, input: Record<string, unknown>): Promise<{ request_id: string; status_url?: string }> {
  const res = await fetch(`${API}/${model}`, {
    method: "POST",
    headers: { ...authHeader(), "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) throw friendly(res.status, text);
  const j = JSON.parse(text) as { request_id?: string; status_url?: string };
  if (!j.request_id) throw new Error("Higgsfield isteği kabul etmedi (request_id yok).");
  return { request_id: j.request_id, status_url: j.status_url };
}

interface Done {
  status: string;
  images?: { url?: string }[];
  video?: { url?: string };
  error?: unknown;
}

async function poll(req: { request_id: string; status_url?: string }, maxMs: number): Promise<Done> {
  const url = req.status_url?.startsWith(API) ? req.status_url : `${API}/requests/${req.request_id}/status`;
  const deadline = Date.now() + maxMs;
  let wait = 2000;
  while (Date.now() < deadline) {
    await new Promise((s) => setTimeout(s, wait));
    wait = Math.min(wait + 1000, 6000);
    const r = await fetch(url, { headers: authHeader(), cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!r.ok) {
      if (r.status >= 500 || r.status === 429) continue;
      throw friendly(r.status, await r.text());
    }
    const j = (await r.json()) as Done;
    if (j.status === "completed") return j;
    if (j.status === "nsfw") throw new Error("Higgsfield içerik denetimi istemi ya da sonucu reddetti. İstemi yumuşatıp tekrar dene.");
    if (j.status === "failed") throw new Error(`Higgsfield üretimi başarısız oldu${j.error ? `: ${String(typeof j.error === "string" ? j.error : JSON.stringify(j.error)).slice(0, 140)}` : "."}`);
    if (j.status === "canceled") throw new Error("Higgsfield üretimi iptal edildi.");
  }
  throw new Error("Higgsfield üretimi zamanında bitmedi. Sonuç birazdan Higgsfield hesabında görünebilir.");
}

async function fetchBytes(url: string, timeoutMs = 300_000): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error("Higgsfield çıktısı indirilemedi.");
  return Buffer.from(await r.arrayBuffer());
}

/** Yerel görseli Higgsfield'ın geçici deposuna yükler, herkese açık adresini döndürür. */
async function uploadImage(file: string): Promise<string> {
  const ext = path.extname(file).slice(1).toLowerCase();
  const type = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
  const r = await fetch(`${API}/files/generate-upload-url`, {
    method: "POST",
    headers: { ...authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify({ content_type: type }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await r.text();
  if (!r.ok) throw friendly(r.status, text);
  const u = JSON.parse(text) as { upload_url: string; upload_headers?: Record<string, string>; public_url: string };
  // Ön imzalı depoya kimlik bilgisi gönderilmez; yalnızca dönen başlıklar.
  const put = await fetch(u.upload_url, { method: "PUT", headers: u.upload_headers ?? { "Content-Type": type }, body: new Uint8Array(fs.readFileSync(file)), signal: AbortSignal.timeout(120_000) });
  if (!put.ok) throw new Error("Görsel Higgsfield'a yüklenemedi.");
  return u.public_url;
}

/* ---------------- CLI (abonelik kredisi) ---------------- */

function cliError(e: unknown): Error {
  const err = e as Error & { code?: string };
  if (err.code === "ENOENT") return new Error("Higgsfield CLI bulunamadı. Terminalde `npm install -g @higgsfield/cli` ve ardından `higgsfield auth login` çalıştır.");
  const m = err.message || "";
  if (/not authenticated|session expired|login/i.test(m)) return new Error("Higgsfield CLI oturumu yok ya da süresi doldu. Terminalde `higgsfield auth login` çalıştır.");
  if (/credit|balance|insufficient/i.test(m)) return new Error("Higgsfield abonelik kredin bu üretim için yetmiyor.");
  return new Error(`Higgsfield CLI: ${m.slice(0, 200)}`);
}

/** CLI'nin --json çıktısından ilk medya adresini bulur. */
function firstUrl(out: string, kind: "image" | "video" | "audio"): string | null {
  const urls = [...out.matchAll(/https?:\/\/[^\s"'\\]+/g)].map((m) => m[0]);
  const re = kind === "video" ? /\.(mp4|mov|webm)(\?|$)/i : kind === "audio" ? /\.(mp3|wav|m4a|ogg|aac|flac)(\?|$)/i : /\.(png|jpe?g|webp)(\?|$)/i;
  return urls.find((u) => re.test(u)) ?? null;
}

async function cliCreate(args: string[], kind: "image" | "video" | "audio"): Promise<Buffer> {
  let out: string;
  try {
    out = await run(["generate", "create", ...args, "--wait", "--wait-timeout", kind === "video" ? "15m" : "5m", "--json"], kind === "video" ? 16 * 60_000 : 6 * 60_000);
  } catch (e) {
    throw cliError(e);
  }
  const url = firstUrl(out, kind);
  if (!url) throw new Error("Higgsfield CLI sonuç adresi döndürmedi.");
  return fetchBytes(url);
}

/* ---------------- dışa açık üretim ---------------- */

export async function higgsImage(prompt: string): Promise<{ bytes: Buffer; model: string; via: HiggsVia }> {
  const s = await higgsStatus();
  if (s.via === "api") {
    const req = await submit(HIGGS_IMAGE_MODEL, { prompt, aspect_ratio: "16:9", resolution: "720p", batch_size: 1 });
    const done = await poll(req, 5 * 60_000);
    const url = done.images?.[0]?.url;
    if (!url) throw new Error("Higgsfield görsel döndürmedi.");
    return { bytes: await fetchBytes(url), model: "Soul V2 (Higgsfield API)", via: "api" };
  }
  if (s.via === "cli") {
    const bytes = await cliCreate(["text2image_soul_v2", "--prompt", prompt, "--aspect_ratio", "16:9", "--quality", "1.5k"], "image");
    return { bytes, model: "Soul V2 (Higgsfield, abonelik kredisi)", via: "cli" };
  }
  throw new Error("Higgsfield bağlı değil. Ayarlar → Medya Motorları'ndan API anahtarı gir ya da Higgsfield CLI ile giriş yap.");
}

export async function higgsClip(prompt: string, image?: string | null, seconds = HIGGS_CLIP_SECONDS): Promise<{ bytes: Buffer; model: string; via: HiggsVia }> {
  const s = await higgsStatus();
  const dur = Math.min(15, Math.max(3, Math.round(seconds)));
  if (s.via === "api") {
    const base = { prompt, duration: dur, resolution: "720p" };
    const req = image ? await submit(HIGGS_CLIP_I2V, { ...base, image_url: await uploadImage(image) }) : await submit(HIGGS_CLIP_T2V, { ...base, aspect_ratio: "16:9" });
    const done = await poll(req, 15 * 60_000);
    const url = done.video?.url;
    if (!url) throw new Error("Higgsfield video döndürmedi.");
    return { bytes: await fetchBytes(url), model: "Kling 3.0 Turbo (Higgsfield API)", via: "api" };
  }
  if (s.via === "cli") {
    const args = ["kling3_0_turbo", "--prompt", prompt, "--duration", String(dur), "--resolution", "720p", ...(image ? ["--start-image", image] : ["--aspect_ratio", "16:9"])];
    return { bytes: await cliCreate(args, "video"), model: "Kling 3.0 Turbo (Higgsfield, abonelik kredisi)", via: "cli" };
  }
  throw new Error("Higgsfield bağlı değil. Ayarlar → Medya Motorları'ndan API anahtarı gir ya da Higgsfield CLI ile giriş yap.");
}

/* ---------------- çekim planı için (yalnızca CLI: abonelik kredisi) ---------------- */

/**
 * Karakter/mekân tutarlılığı için referanslı görsel: Nano Banana 2 (önceki sahnelerin karelerini referans alır).
 * Referans yoksa da aynı model kullanılır ki bütün sahneler aynı "el"den çıksın. ≈1,5 kredi.
 */
export async function higgsImageRef(prompt: string, refs: string[] = [], aspect = "16:9"): Promise<{ bytes: Buffer; model: string; via: HiggsVia }> {
  const s = await higgsStatus();
  if (s.via !== "cli") {
    const r = await higgsImage(prompt);
    return r;
  }
  const args = ["nano_banana_flash", "--prompt", prompt, "--aspect_ratio", aspect, "--resolution", "1k", ...refs.slice(0, 4).flatMap((f) => ["--image", f])];
  return { bytes: await cliCreate(args, "image"), model: "Nano Banana 2 (Higgsfield, abonelik kredisi)", via: "cli" };
}

export async function higgsMusic(prompt: string, seconds: number): Promise<Buffer> {
  return cliCreate(["sonilo_music", "--prompt", prompt, "--duration", String(Math.round(seconds))], "audio");
}

export async function higgsSfx(prompt: string, seconds: number): Promise<Buffer> {
  return cliCreate(["mirelo_text_to_audio", "--prompt", prompt, "--duration", String(Math.max(1, Math.round(seconds)))], "audio");
}

/** ElevenLabs (Higgsfield üzerinden) dış ses. voiceId: `higgsfield voices list` kimliği. */
export async function higgsSpeech(text: string, voiceId: string, voiceType: "preset" | "element" = "preset"): Promise<Buffer> {
  return cliCreate(["text2speech_v2", "--prompt", text, "--variant", "elevenlabs", "--voice_type", voiceType, "--voice_id", voiceId], "audio");
}

export async function higgsCliReady(): Promise<boolean> {
  return (await higgsStatus()).via === "cli";
}
