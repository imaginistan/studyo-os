/**
 * Model ayarları.
 * - Gizli anahtarlar yalnızca `.env.local` dosyasında yaşar (koda veya veritabanına asla yazılmaz).
 *   Ayarlar ekranı bu dosyayı günceller ve çalışan sürecin ortamını da anında tazeler.
 * - Gizli olmayan tercihler (hangi model, hangi sağlayıcı önce) `data/settings.json` içinde durur;
 *   böylece USB ile taşınan klasör ayarlarını da beraberinde götürür.
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, ROOT } from "@/lib/paths";

export type ProviderId = "custom" | "anthropic" | "openrouter" | "google" | "ollama";
export type Tier = "tier_auteur" | "tier_balanced" | "tier_fast";
export const PROVIDERS: ProviderId[] = ["custom", "anthropic", "openrouter", "google", "ollama"];
export const TIERS: Tier[] = ["tier_auteur", "tier_balanced", "tier_fast"];

export const PROVIDER_INFO: Record<ProviderId, { label: string; envKey: string; secret: boolean; help: string }> = {
  custom: {
    label: "OpenAI uyumlu uç nokta",
    envKey: "CUSTOM_LLM_API_KEY",
    secret: true,
    help: "Tek adres + anahtar + model: Ollama, LM Studio, llama.cpp, OpenRouter, Groq, DeepSeek…",
  },
  anthropic: {
    label: "Anthropic (Claude)",
    envKey: "ANTHROPIC_API_KEY",
    secret: true,
    help: "console.anthropic.com → API Keys",
  },
  openrouter: {
    label: "OpenRouter",
    envKey: "OPENROUTER_API_KEY",
    secret: true,
    help: "openrouter.ai/keys — tek anahtarla yüzlerce model",
  },
  google: {
    label: "Google Gemini",
    envKey: "GOOGLE_GENERATIVE_AI_API_KEY",
    secret: true,
    help: "aistudio.google.com → Get API key (ücretsiz kota var)",
  },
  ollama: {
    label: "Ollama (yerel, ücretsiz)",
    envKey: "OLLAMA_BASE_URL",
    secret: false,
    help: "ollama.com — bilgisayarında çalışır, internet ve anahtar gerekmez",
  },
};

/** Varsayılan modeller. Ayarlar ekranından değiştirilebilir; sağlayıcının güncel listesi de oradan çekilebilir. */
export const DEFAULT_MODELS: Record<ProviderId, Record<Tier, string>> = {
  custom: { tier_auteur: "", tier_balanced: "", tier_fast: "" },
  anthropic: { tier_auteur: "claude-opus-5-5", tier_balanced: "claude-sonnet-5-5", tier_fast: "claude-haiku-5-5" },
  openrouter: { tier_auteur: "openrouter/auto", tier_balanced: "openrouter/auto", tier_fast: "openrouter/auto" },
  google: { tier_auteur: "gemini-3.1-pro-preview", tier_balanced: "gemini-3.5-flash", tier_fast: "gemini-3.5-flash-lite" },
  // Boş = bilgisayarda kurulu ilk Ollama modeli otomatik seçilir.
  ollama: { tier_auteur: "", tier_balanced: "", tier_fast: "" },
};

/** Sağlayıcı seçimi "otomatik" iken katmana göre deneme sırası. */
export const AUTO_ORDER: Record<Tier, ProviderId[]> = {
  // "custom" yalnızca kullanıcı açıkça bir uç nokta tanımladıysa hazırdır; tanımladıysa o tercih edilir.
  tier_auteur: ["custom", "anthropic", "openrouter", "google", "ollama"],
  tier_balanced: ["custom", "google", "openrouter", "anthropic", "ollama"],
  tier_fast: ["custom", "ollama", "google", "openrouter", "anthropic"],
};

export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

/** OpenAI uyumlu uç nokta hazır ayarları (Ayarlar → Model Bağlantısı). */
export const ENDPOINT_PRESETS = [
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1", needsKey: false, local: true, example: "gemma4:e4b" },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1", needsKey: false, local: true, example: "qwen3-4b" },
  { id: "llamacpp", label: "llama.cpp", baseUrl: "http://localhost:8080/v1", needsKey: false, local: true, example: "local" },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", needsKey: true, local: false, example: "meta-llama/llama-4-scout" },
  { id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", needsKey: true, local: false, example: "llama-3.3-70b-versatile" },
  { id: "deepseek", label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", needsKey: true, local: false, example: "deepseek-chat" },
] as const;

/** Uç nokta bu bilgisayarda/yerel ağda mı? (yerelse istekler sıraya alınır, uzun bekleme süresi kullanılır) */
export function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]" || h.endsWith(".local") || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h);
  } catch {
    return false;
  }
}

/** Ekran kartsız / eski dizüstüler için tek tıkla uygulanan hafif yerel profil. */
export const LIGHT_PROFILE_MODEL = "gemma4:e4b";


export interface StudioSettings {
  /** "auto" ya da her zaman önce denenecek sağlayıcı */
  preferredProvider: "auto" | ProviderId;
  models: Record<ProviderId, Record<Tier, string>>;
  /** Ollama'yı (adres girilmemiş olsa da) varsayılan adreste aramayı kapatmak için */
  ollamaEnabled: boolean;
  /**
   * Yerel (Ollama) "düşünen" modellerde akıl yürütme adımı. Kapalıyken yanıtlar dakikalar yerine
   * saniyeler içinde gelir; açıkken daha derin ama zayıf donanımda çok yavaştır.
   */
  ollamaThinking: boolean;
  /** Ajanların MCP araçları: auto = yerel modelde en fazla 6 araç, bulutta tamamı; off = hiç */
  mcpTools: "auto" | "on" | "off";
  /**
   * Görsel/video yönlendirmesi: auto = yerel GPU varsa o, yoksa ücretsiz bulut; free = hep ücretsiz bulut;
   * local = yalnızca ComfyUI; hero = fal.ai (her üretim önce onaya düşer).
   */
  imageRoute: "auto" | "free" | "local" | "hero";
  /** Onaylı Hero sağlayıcısı: auto = Higgsfield bağlıysa o, değilse fal.ai */
  heroProvider: "auto" | "fal" | "higgsfield";
  /** Ajanların cevap dili; arayüzdeki TR | EN seçimiyle birlikte değişir */
  replyLang: "tr" | "en";
  /** "light" = ekran kartsız bilgisayar için hafif yerel profil uygulandı (yalnızca gösterim/geri alma için) */
  profile: "standard" | "light";
}

const settingsFile = path.join(DATA_DIR, "settings.json");
const envFile = path.join(/*turbopackIgnore: true*/ ROOT, ".env.local");

function defaults(): StudioSettings {
  return { preferredProvider: "auto", models: structuredClone(DEFAULT_MODELS), ollamaEnabled: true, ollamaThinking: false, mcpTools: "auto", imageRoute: "auto", heroProvider: "auto", replyLang: "tr", profile: "standard" };
}

export function readSettings(): StudioSettings {
  const base = defaults();
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile, "utf8")) as Partial<StudioSettings>;
    if (raw.preferredProvider === "auto" || PROVIDERS.includes(raw.preferredProvider as ProviderId))
      base.preferredProvider = raw.preferredProvider as StudioSettings["preferredProvider"];
    if (typeof raw.ollamaEnabled === "boolean") base.ollamaEnabled = raw.ollamaEnabled;
    if (typeof raw.ollamaThinking === "boolean") base.ollamaThinking = raw.ollamaThinking;
    if (["auto", "free", "local", "hero"].includes(raw.imageRoute as string)) base.imageRoute = raw.imageRoute as StudioSettings["imageRoute"];
    if (["auto", "fal", "higgsfield"].includes(raw.heroProvider as string)) base.heroProvider = raw.heroProvider as StudioSettings["heroProvider"];
    if (raw.replyLang === "en" || raw.replyLang === "tr") base.replyLang = raw.replyLang;
    if (raw.profile === "light") base.profile = "light";
    if (raw.mcpTools === "on" || raw.mcpTools === "off" || raw.mcpTools === "auto") base.mcpTools = raw.mcpTools;
    for (const p of PROVIDERS)
      for (const t of TIERS) {
        const v = raw.models?.[p]?.[t];
        if (typeof v === "string") base.models[p][t] = v.trim();
      }
  } catch {
    /* dosya yoksa varsayılanlar */
  }
  return base;
}

export function writeSettings(next: StudioSettings): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(next, null, 2) + "\n", "utf8");
}

/* ---------------- .env.local ---------------- */

/** Değeri (process.env öncelikli) döndürür. Next.js .env.local'i açılışta zaten yükler. */
export function envValue(key: string): string {
  return (process.env[key] ?? "").trim();
}

/**
 * .env.local içindeki anahtarları günceller; diğer satırlar ve yorumlar korunur.
 * Boş değer = anahtarı sil.
 */
export function writeEnvLocal(updates: Record<string, string>): void {
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(envFile, "utf8").split(/\r?\n/);
  } catch {
    lines = ["# Stüdyo OS gizli anahtarları — bu dosya Git'e eklenmez, kimseyle paylaşma."];
  }
  for (const [key, raw] of Object.entries(updates)) {
    const value = raw.replace(/[\r\n]/g, "").trim();
    const idx = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
    if (!value) {
      if (idx >= 0) lines.splice(idx, 1);
      delete process.env[key];
      continue;
    }
    const line = `${key}=${value}`;
    if (idx >= 0) lines[idx] = line;
    else lines.push(line);
    process.env[key] = value;
  }
  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
  fs.writeFileSync(envFile, text, { encoding: "utf8", mode: 0o600 });
}

/** Anahtarın tamamını asla döndürmeyiz: yalnızca son 4 karakter. */
export function maskSecret(v: string): string {
  if (!v) return "";
  return v.length <= 8 ? "••••" : `••••${v.slice(-4)}`;
}
