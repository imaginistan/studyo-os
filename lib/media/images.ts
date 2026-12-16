/**
 * Görsel motoru — üç yollu akıllı yönlendirme (Ayarlar → Medya Motorları):
 *  (a) Ücretsiz bulut açık kaynak: Hugging Face Spaces (FLUX.2 klein → FLUX.1 schnell), en sonda
 *      anahtarsız Pollinations yedeği. HF_TOKEN girilirse kota artar.
 *  (b) Yerel GPU: ComfyUI (127.0.0.1:8188 açık ve içinde model varsa kendiliğinden seçilir).
 *  (c) Onaylı Hero API: Higgsfield (Soul V2) ya da fal.ai (FLUX). Her üretim önce Onay Merkezi'ne düşer.
 * Hiçbiri olmazsa sistem çökmez; arayüz neyin eksik olduğunu söyler.
 *
 * Görseller taşınabilir kalsın diye proje klasöründe durur: data/exports/gorseller/<id>.(png|jpg|webp) (+ <id>.json).
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { paths } from "@/lib/paths";
import { envValue, readSettings } from "@/lib/llm/settings";
import { callSpace, download, firstFileUrl, friendlyHfError, hfToken } from "@/lib/media/hf";
import { heroProvider, type HeroInfo } from "@/lib/media/hero";
import { higgsImage } from "@/lib/media/higgsfield";

export const IMAGE_DIR = path.join(paths.exports, "gorseller");
export const FAL_MODEL = "fal-ai/flux-2/turbo";

export type ImageEngine = "comfyui" | "hf" | "pollinations" | "fal" | "higgsfield";

export interface ImageMeta {
  id: string;
  file: string; // IMAGE_DIR'e göreli
  prompt: string;
  engine: ImageEngine;
  model: string;
  /** Higgsfield'da "cli" = abonelik kredisi, "api" = dolar bakiyesi */
  via?: string;
  projectId: string | null;
  agentId: string | null;
  taskId: string | null;
  sourceMessageId: string | null;
  createdAt: string;
}

export interface EngineStatus {
  /** Varsayılan üretimde kullanılacak motor (null = yok) */
  active: ImageEngine | null;
  route: "auto" | "free" | "local" | "hero";
  comfy: { url: string; reachable: boolean; checkpoints: string[] };
  fal: { configured: boolean; model: string };
  hero: HeroInfo;
  hf: { token: boolean; models: string[] };
  /** Arayüzde gösterilecek tek cümle */
  summary: string;
}

export const HF_IMAGE_SPACES = [
  { space: "black-forest-labs/FLUX.2-klein-9B", endpoint: "/generate", label: "FLUX.2 klein", needsToken: true },
  { space: "black-forest-labs/FLUX.1-schnell", endpoint: "/infer", label: "FLUX.1 schnell", needsToken: false },
] as const;

export function comfyUrl(): string {
  return (envValue("COMFYUI_URL") || envValue("COMFYUI_MCP_URL") || "http://127.0.0.1:8188").replace(/\/+$/, "");
}

const g = globalThis as unknown as { __studyoImg?: { at: number; status: EngineStatus } };

export async function engineStatus(force = false): Promise<EngineStatus> {
  if (!force && g.__studyoImg && Date.now() - g.__studyoImg.at < 15_000) return g.__studyoImg.status;
  const url = comfyUrl();
  let reachable = false;
  let checkpoints: string[] = [];
  try {
    const r = await fetch(`${url}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(1500), cache: "no-store" });
    if (r.ok) {
      reachable = true;
      const j = (await r.json()) as { CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: [string[]] } } } };
      checkpoints = j.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? [];
    }
  } catch {
    /* ComfyUI kapalı */
  }
  const route = readSettings().imageRoute;
  const fal = Boolean(envValue("FAL_KEY"));
  const hero = await heroProvider(force);
  const token = Boolean(hfToken());
  const comfyReady = reachable && checkpoints.length > 0;
  const active: ImageEngine | null =
    route === "hero" ? hero.id : route === "local" ? (comfyReady ? "comfyui" : null) : route === "auto" && comfyReady ? "comfyui" : "hf";
  const hfModels = HF_IMAGE_SPACES.filter((m) => token || !m.needsToken).map((m) => m.label);
  const summary =
    active === "comfyui"
      ? `Yerel GPU (ComfyUI, ${checkpoints[0]}) bağlı. Ücretsiz ve tamamen bu bilgisayarda.`
      : active === "hf"
        ? `Ücretsiz bulut açık kaynak (Hugging Face: ${hfModels.join(" → ")}, en sonda anahtarsız yedek). Ücret yok; ${token ? "HF anahtarın kayıtlı, kota geniş." : "anahtarsız kotası küçük, Ayarlar'dan ücretsiz HF anahtarı girersen artar."}`
        : active === "fal" || active === "higgsfield"
          ? `Onaylı Hero API (${hero.name} · ${hero.imageModel}, ${hero.imageCost}). Her görsel önce Onay Merkezi'ne düşer.`
          : route === "hero"
            ? "Hero API seçili ama bağlı sağlayıcı yok. Ayarlar → Medya Motorları'ndan Higgsfield ya da fal.ai anahtarı gir ya da ücretsiz buluta geç."
            : reachable
              ? "Yalnızca yerel GPU seçili ama ComfyUI'de görsel modeli (checkpoint) yok. Bir model indir ya da ücretsiz buluta geç."
              : "Yalnızca yerel GPU seçili ama ComfyUI kapalı. ComfyUI'yi başlat ya da Hafif Mod / ücretsiz bulut ile devam et.";
  const status: EngineStatus = {
    active,
    route,
    comfy: { url, reachable, checkpoints },
    fal: { configured: fal, model: FAL_MODEL },
    hero,
    hf: { token, models: hfModels },
    summary,
  };
  g.__studyoImg = { at: Date.now(), status };
  return status;
}

/* ---------------- üretim ---------------- */

async function viaFal(prompt: string): Promise<{ bytes: Buffer; model: string }> {
  const key = envValue("FAL_KEY");
  const res = await fetch(`https://fal.run/${FAL_MODEL}`, {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, image_size: { width: 1024, height: 576 }, num_images: 1, output_format: "png", enable_safety_checker: true }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    if (res.status === 402 || /balance|credit|bakiye/i.test(text)) throw new Error("fal.ai hesabında bakiye yok. fal.ai/dashboard/billing üzerinden yükleyebilirsin.");
    if (res.status === 401 || res.status === 403) throw new Error("fal.ai anahtarı reddedildi. Ayarlar → Görsel Motoru'ndan kontrol et.");
    throw new Error(`fal.ai ${res.status} yanıtı verdi: ${text.slice(0, 160)}`);
  }
  const json = (await res.json()) as { images?: { url?: string }[] };
  const url = json.images?.[0]?.url;
  if (!url) throw new Error("fal.ai görsel döndürmedi (içerik filtresine takılmış olabilir).");
  if (url.startsWith("data:")) return { bytes: Buffer.from(url.split(",")[1] ?? "", "base64"), model: FAL_MODEL };
  const img = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!img.ok) throw new Error("fal.ai görseli indirilemedi.");
  return { bytes: Buffer.from(await img.arrayBuffer()), model: FAL_MODEL };
}

async function viaHf(prompt: string): Promise<{ bytes: Buffer; model: string; engine: ImageEngine }> {
  const token = Boolean(hfToken());
  let lastErr: Error | null = null;
  for (const m of HF_IMAGE_SPACES) {
    if (m.needsToken && !token) continue;
    try {
      const data = await callSpace(m.space, m.endpoint, { prompt, ...(m.endpoint === "/generate" ? { input_images: [] } : {}), width: 1024, height: 576, randomize_seed: true }, 240_000);
      const url = firstFileUrl(data);
      if (!url) throw new Error("boş yanıt");
      return { bytes: await download(url), model: `${m.space} (Hugging Face)`, engine: "hf" };
    } catch (e) {
      lastErr = friendlyHfError(e, m.label);
      console.warn("[Stüdyo OS] HF görsel denemesi başarısız:", m.space, lastErr.message);
    }
  }
  // Anahtarsız son yedek: Pollinations (yoğunlukta 503 dönebilir)
  try {
    const q = new URLSearchParams({ width: "1024", height: "576", nologo: "true", model: "flux" });
    const r = await fetch(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}?${q}`, { signal: AbortSignal.timeout(90_000) });
    if (r.ok && (r.headers.get("content-type") ?? "").startsWith("image/"))
      return { bytes: Buffer.from(await r.arrayBuffer()), model: "Pollinations FLUX (anahtarsız yedek)", engine: "pollinations" };
  } catch {
    /* yedek de yoksa aşağıdaki hata */
  }
  throw lastErr ?? new Error("Ücretsiz bulut görsel motorlarına ulaşılamadı. İnternet bağlantını kontrol et.");
}

/** Herhangi bir SD/SDXL checkpoint'iyle çalışan en sade ComfyUI iş akışı. */
function comfyGraph(prompt: string, ckpt: string) {
  const xl = /xl|sdxl/i.test(ckpt);
  return {
    "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckpt } },
    "5": { class_type: "EmptyLatentImage", inputs: { width: xl ? 1216 : 768, height: xl ? 832 : 512, batch_size: 1 } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["4", 1] } },
    "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, low quality, watermark, text, deformed", clip: ["4", 1] } },
    "3": {
      class_type: "KSampler",
      inputs: {
        seed: Math.floor(Math.random() * 2 ** 31),
        steps: /turbo|lightning|schnell/i.test(ckpt) ? 6 : 22,
        cfg: /turbo|lightning/i.test(ckpt) ? 1.5 : 6.5,
        sampler_name: "euler",
        scheduler: "normal",
        denoise: 1,
        model: ["4", 0],
        positive: ["6", 0],
        negative: ["7", 0],
        latent_image: ["5", 0],
      },
    },
    "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "studyo", images: ["8", 0] } },
  };
}

async function viaComfy(prompt: string, ckpt: string): Promise<{ bytes: Buffer; model: string }> {
  const url = comfyUrl();
  const r = await fetch(`${url}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: comfyGraph(prompt, ckpt), client_id: "studyo-os" }),
  });
  if (!r.ok) throw new Error(`ComfyUI işi kabul etmedi (${r.status}): ${(await r.text()).slice(0, 160)}`);
  const { prompt_id } = (await r.json()) as { prompt_id: string };
  const deadline = Date.now() + 20 * 60_000; // işlemcide uzun sürebilir
  while (Date.now() < deadline) {
    await new Promise((s) => setTimeout(s, 2500));
    const h = await fetch(`${url}/history/${prompt_id}`, { cache: "no-store" }).then((x) => x.json() as Promise<Record<string, unknown>>);
    const entry = h[prompt_id] as { outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }>; status?: { status_str?: string } } | undefined;
    if (entry?.status?.status_str === "error") throw new Error("ComfyUI görseli üretirken hata verdi (ComfyUI penceresinde ayrıntı var).");
    const img = Object.values(entry?.outputs ?? {}).flatMap((o) => o.images ?? [])[0];
    if (img) {
      const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder, type: img.type });
      const v = await fetch(`${url}/view?${q}`);
      return { bytes: Buffer.from(await v.arrayBuffer()), model: ckpt };
    }
  }
  throw new Error("ComfyUI 20 dakikada görseli bitiremedi.");
}

export async function generateImage(input: {
  prompt: string;
  projectId?: string | null;
  agentId?: string | null;
  taskId?: string | null;
  sourceMessageId?: string | null;
  /** true: Hero API (Higgsfield ya da fal.ai; onay çağıranın sorumluluğunda) */
  hero?: boolean;
}): Promise<ImageMeta> {
  const status = await engineStatus(true);
  const engine: ImageEngine | null = input.hero ? status.hero.id : status.active;
  if (!engine) throw new Error(input.hero ? "Hero sağlayıcısı bağlı değil (Higgsfield ya da fal.ai). Ayarlar → Medya Motorları'ndan bağla." : status.summary);
  const prompt = input.prompt.trim().slice(0, 1500);
  const out =
    engine === "comfyui"
      ? { ...(await viaComfy(prompt, status.comfy.checkpoints[0])), engine: "comfyui" as ImageEngine }
      : engine === "fal"
        ? { ...(await viaFal(prompt)), engine: "fal" as ImageEngine }
        : engine === "higgsfield"
          ? { ...(await higgsImage(prompt)), engine: "higgsfield" as ImageEngine }
          : await viaHf(prompt);
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  const id = randomUUID();
  const head = out.bytes.subarray(0, 12);
  const ext = head.subarray(0, 4).toString("hex") === "89504e47" ? "png" : head.subarray(8, 12).toString() === "WEBP" ? "webp" : "jpg";
  const meta: ImageMeta = {
    id,
    file: `${id}.${ext}`,
    prompt,
    engine: out.engine,
    model: out.model,
    ...("via" in out && out.via ? { via: String(out.via) } : {}),
    projectId: input.projectId ?? null,
    agentId: input.agentId ?? null,
    taskId: input.taskId ?? null,
    sourceMessageId: input.sourceMessageId ?? null,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(IMAGE_DIR, meta.file), out.bytes);
  fs.writeFileSync(path.join(IMAGE_DIR, `${id}.json`), JSON.stringify(meta, null, 2));
  return meta;
}

export function listImages(projectId?: string | null): ImageMeta[] {
  let files: string[] = [];
  try {
    files = fs.readdirSync(IMAGE_DIR).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  return files
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(IMAGE_DIR, f), "utf8")) as ImageMeta;
      } catch {
        return null;
      }
    })
    .filter((m): m is ImageMeta => !!m && (!projectId || m.projectId === projectId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Güvenli dosya okuma: yalnızca IMAGE_DIR içindeki, kimliği UUID olan dosyalar. */
export function readImage(id: string): { bytes: Buffer; type: string } | null {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  for (const ext of ["png", "jpg", "webp"]) {
    const p = path.join(IMAGE_DIR, `${id}.${ext}`);
    if (fs.existsSync(p)) return { bytes: fs.readFileSync(p), type: ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg" };
  }
  return null;
}

/** Bir görselin diskteki tam yolu (kurgu hattı için). */
export function findImage(id: string): ImageMeta | null {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(IMAGE_DIR, `${id}.json`), "utf8")) as ImageMeta;
  } catch {
    return null;
  }
}

export function imagePath(meta: ImageMeta): string {
  return path.join(IMAGE_DIR, meta.file);
}

/** Ajan metnindeki ```gorsel bloklarını çıkarır (en fazla 2). */
export function extractImagePrompts(text: string): string[] {
  return [...text.matchAll(/```\s*g[öo]rsel\s*\n([\s\S]*?)```/gi)]
    .map((m) => m[1].trim())
    .filter((p) => p.length > 8)
    .slice(0, 2);
}
