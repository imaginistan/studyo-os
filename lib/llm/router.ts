/**
 * Model yönlendirici: her ajan için hangi sağlayıcı/modelin kullanılacağını seçer.
 *
 * Öncelik:
 *  1) Ajanın kendi `modelId` alanı ("saglayici/model", ör. "ollama/qwen3:14b") — sağlayıcı hazırsa.
 *  2) Ayarlar'da seçilen sağlayıcı (otomatik değilse).
 *  3) Katmana göre otomatik sıra (AUTO_ORDER): derin işler güçlü bulut modellere, hızlı işler yerele.
 * Hiçbir sağlayıcı hazır değilse NoProviderError fırlatılır; arayüz kullanıcıyı Ayarlar'a yönlendirir.
 */
import type { LanguageModel } from "ai";
import { Agent as HttpAgent, fetch as undiciFetch } from "undici";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  AUTO_ORDER,
  DEFAULT_OLLAMA_URL,
  PROVIDER_INFO,
  PROVIDERS,
  envValue,
  isLocalUrl,
  readSettings,
  type ProviderId,
  type Tier,
} from "./settings";

export class NoProviderError extends Error {
  constructor() {
    super(
      "Henüz bir model bağlantısı yok. Ayarlar'dan bir anahtar (OpenRouter, Anthropic, Gemini) gir ya da bilgisayarına ücretsiz Ollama kur.",
    );
  }
}

export interface ResolvedModel {
  provider: ProviderId;
  modelId: string;
  model: LanguageModel;
  /** Sohbette gösterilecek kısa etiket, ör. "Ollama · gemma4:e4b" */
  label: string;
  /** streamText / generateText'e aynen verilir (ör. yerel modelde düşünmeyi kapatmak) */
  providerOptions?: Record<string, Record<string, string | null>>;
}

/* ---------------- Yerel model: uzun bekleme + sıra ---------------- */

/**
 * Ollama istekleri sırayla işler; zayıf donanımda bir yanıt dakikalar sürebilir.
 * Node'un varsayılan fetch'i 5 dk içinde başlık gelmezse bağlantıyı keser ("fetch failed") —
 * yerel modelde bu süreyi 20 dakikaya çıkarıyoruz.
 */
const longAgent = new HttpAgent({ headersTimeout: 20 * 60_000, bodyTimeout: 10 * 60_000, connectTimeout: 5_000 });
const longFetch = ((url: string, init?: RequestInit) =>
  undiciFetch(url, { ...(init as object), dispatcher: longAgent } as Parameters<typeof undiciFetch>[1])) as unknown as typeof fetch;

type Slot = { active: number; queue: (() => void)[] };
const gs = globalThis as unknown as { __studyoLocalSlot?: Slot };
const slot: Slot = (gs.__studyoLocalSlot ??= { active: 0, queue: [] });

/** Aynı anda Ollama'ya kaç istek gideceği (Ollama'nın kendi ayarıyla aynı; varsayılan 1). */
function localLimit(): number {
  const n = Number(process.env.OLLAMA_NUM_PARALLEL);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 8) : 1;
}

export function localQueueLength(): { active: number; waiting: number } {
  return { active: slot.active, waiting: slot.queue.length };
}

/**
 * Yerel model sırasına girer. `onWait(sira)` bekleme sırasında çağrılır (1 = sıradaki).
 * Dönen fonksiyon yeri boşaltır; mutlaka çağrılmalı.
 */
export async function acquireLocal(onWait?: (position: number) => void): Promise<() => void> {
  if (slot.active >= localLimit()) {
    await new Promise<void>((resolve) => {
      slot.queue.push(resolve);
      onWait?.(slot.queue.length);
    });
  }
  slot.active++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    slot.active--;
    slot.queue.shift()?.();
  };
}

/** Model bu bilgisayarda mı çalışıyor? (Ollama ya da yerel adresli OpenAI uyumlu uç nokta) */
export function isLocalModel(r: { provider: ProviderId }): boolean {
  return r.provider === "ollama" || (r.provider === "custom" && isLocalUrl(customBaseUrl()));
}

/** Yerel modelse sıraya girip işi yapar; bulut modelleri doğrudan çalışır. */
export async function withModel<T>(r: ResolvedModel, fn: () => Promise<T>, onWait?: (position: number) => void): Promise<T> {
  if (!isLocalModel(r)) return fn();
  const release = await acquireLocal(onWait);
  try {
    return await fn();
  } finally {
    release();
  }
}

/* ---------------- Ollama keşfi (kısa önbellekli) ---------------- */

type OllamaProbe = { ok: boolean; models: string[]; at: number; url: string };
const g = globalThis as unknown as { __studyoOllama?: OllamaProbe };

export function ollamaUrl(): string {
  return (envValue("OLLAMA_BASE_URL") || DEFAULT_OLLAMA_URL).replace(/\/+$/, "");
}

export async function probeOllama(force = false): Promise<OllamaProbe> {
  const url = ollamaUrl();
  const cached = g.__studyoOllama;
  if (!force && cached && cached.url === url && Date.now() - cached.at < 15_000) return cached;
  let probe: OllamaProbe = { ok: false, models: [], at: Date.now(), url };
  if (readSettings().ollamaEnabled) {
    try {
      const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(1500), cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { models?: { name: string }[] };
        const models = (json.models ?? []).map((m) => m.name).filter((n) => !/embed/i.test(n));
        probe = { ok: models.length > 0, models, at: Date.now(), url };
      }
    } catch {
      /* Ollama kapalı: sessizce atla, çökme yok */
    }
  }
  g.__studyoOllama = probe;
  return probe;
}

/* ---------------- Sağlayıcı durumu ---------------- */

/** OpenAI uyumlu uç noktanın temel adresi (sonunda /v1 olur), ör. http://localhost:1234/v1 */
export function customBaseUrl(): string {
  return envValue("CUSTOM_LLM_BASE_URL").replace(/\/+$/, "");
}

function customModelName(tier: Tier): string {
  const m = readSettings().models.custom;
  return m[tier] || m.tier_balanced || m.tier_auteur || m.tier_fast || "";
}

export async function providerReady(p: ProviderId): Promise<boolean> {
  if (p === "ollama") return (await probeOllama()).ok;
  // Adres yeterli; model adı yoksa modelFor null döner ve sıradaki sağlayıcıya geçilir.
  if (p === "custom") return Boolean(customBaseUrl());
  return Boolean(envValue(PROVIDER_INFO[p].envKey));
}

export async function readyProviders(): Promise<ProviderId[]> {
  const out: ProviderId[] = [];
  for (const p of PROVIDERS) if (await providerReady(p)) out.push(p);
  return out;
}

function build(p: ProviderId, modelId: string): LanguageModel {
  switch (p) {
    case "custom": {
      const base = customBaseUrl();
      return createOpenAICompatible({
        name: "custom",
        baseURL: base,
        apiKey: envValue("CUSTOM_LLM_API_KEY") || undefined,
        headers: { "X-Title": "Studyo OS" },
        ...(isLocalUrl(base) ? { fetch: longFetch } : {}),
      })(modelId);
    }
    case "anthropic":
      return createAnthropic({ apiKey: envValue("ANTHROPIC_API_KEY"), baseURL: "https://api.anthropic.com/v1" })(modelId);
    case "google":
      return createGoogle({ apiKey: envValue("GOOGLE_GENERATIVE_AI_API_KEY") })(modelId);
    case "openrouter":
      return createOpenAICompatible({
        name: "openrouter",
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: envValue("OPENROUTER_API_KEY"),
        headers: { "X-Title": "Studyo OS" },
      })(modelId);
    case "ollama":
      return createOpenAICompatible({ name: "ollama", baseURL: `${ollamaUrl()}/v1`, fetch: longFetch })(modelId);
  }
}

async function modelFor(p: ProviderId, tier: Tier, explicit?: string): Promise<string | null> {
  if (p === "ollama") {
    const probe = await probeOllama();
    if (!probe.ok) return null;
    const wanted = explicit || readSettings().models.ollama[tier];
    if (wanted && probe.models.some((m) => m === wanted || m === `${wanted}:latest`)) return wanted;
    return probe.models[0]; // istenen model kurulu değilse kurulu ilk modelle devam
  }
  if (p === "custom") return explicit || customModelName(tier) || null;
  return explicit || readSettings().models[p][tier] || null;
}

const LABEL: Record<ProviderId, string> = { custom: "Uç nokta", anthropic: "Claude", openrouter: "OpenRouter", google: "Gemini", ollama: "Ollama" };

export async function resolveModel(
  agent: { modelTier: string; modelId: string | null },
  opts: { exclude?: ProviderId[] } = {},
): Promise<ResolvedModel> {
  const tier = (["tier_auteur", "tier_balanced", "tier_fast"].includes(agent.modelTier) ? agent.modelTier : "tier_balanced") as Tier;
  const attempt = async (p: ProviderId, explicit?: string): Promise<ResolvedModel | null> => {
    if (opts.exclude?.includes(p) || !(await providerReady(p))) return null;
    const id = await modelFor(p, tier, explicit);
    if (!id) return null;
    const providerOptions =
      !readSettings().ollamaThinking && (p === "ollama" || (p === "custom" && isLocalUrl(customBaseUrl())))
        ? { [p]: { reasoningEffort: "none" } }
        : undefined;
    return { provider: p, modelId: id, model: build(p, id), label: `${LABEL[p]} · ${id}`, providerOptions };
  };

  // 1) Ajana özel model: "saglayici/model"
  if (agent.modelId) {
    const slash = agent.modelId.indexOf("/");
    const p = agent.modelId.slice(0, slash) as ProviderId;
    if (slash > 0 && PROVIDERS.includes(p)) {
      const r = await attempt(p, agent.modelId.slice(slash + 1));
      if (r) return r;
    }
  }
  // 2) Tercih edilen sağlayıcı, 3) katman sırası
  const pref = readSettings().preferredProvider;
  const order = pref === "auto" ? AUTO_ORDER[tier] : [pref, ...AUTO_ORDER[tier].filter((x) => x !== pref)];
  for (const p of order) {
    const r = await attempt(p);
    if (r) return r;
  }
  throw new NoProviderError();
}

/* ---------------- Ayarlar ekranı için model listesi / bağlantı testi ---------------- */

export async function listProviderModels(p: ProviderId): Promise<string[]> {
  const timeout = AbortSignal.timeout(8000);
  const fail = (status: number) => {
    if (status === 401 || status === 403) throw new Error("Anahtar reddedildi. Doğru kopyalandığından emin ol.");
    throw new Error(`Sağlayıcı ${status} yanıtı verdi. Biraz sonra yeniden dene.`);
  };
  if (p === "ollama") {
    const probe = await probeOllama(true);
    if (!probe.ok) throw new Error(`Ollama'ya ulaşılamadı (${ollamaUrl()}). Ollama açık mı ve en az bir model kurulu mu? (ör. "ollama pull qwen3:8b")`);
    return probe.models;
  }
  if (p === "custom") return listEndpointModels(customBaseUrl(), envValue("CUSTOM_LLM_API_KEY"));
  const key = envValue(PROVIDER_INFO[p].envKey);
  if (!key) throw new Error("Önce anahtarı kaydet.");
  if (p === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=100", {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
      signal: timeout,
    });
    if (!res.ok) fail(res.status);
    return ((await res.json()) as { data: { id: string }[] }).data.map((m) => m.id);
  }
  if (p === "google") {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
      headers: { "x-goog-api-key": key },
      signal: timeout,
    });
    if (!res.ok) fail(res.status);
    const json = (await res.json()) as { models: { name: string; supportedGenerationMethods?: string[] }[] };
    return json.models
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""));
  }
  // openrouter: önce anahtarı doğrula, sonra listeyi çek
  const check = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${key}` }, signal: timeout });
  if (!check.ok) fail(check.status);
  const res = await fetch("https://openrouter.ai/api/v1/models", { signal: timeout });
  if (!res.ok) fail(res.status);
  return ["openrouter/auto", ...((await res.json()) as { data: { id: string }[] }).data.map((m) => m.id)];
}

/** OpenAI uyumlu herhangi bir uç noktanın model listesini çeker (GET {base}/models). Bağlantı testi olarak da kullanılır. */
export async function listEndpointModels(baseUrl: string, apiKey?: string): Promise<string[]> {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s]+$/.test(base)) throw new Error("Adres http:// ya da https:// ile başlamalı (ör. http://localhost:11434/v1).");
  let res: Response;
  try {
    res = await fetch(`${base}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(isLocalUrl(base) ? 4000 : 10000),
      cache: "no-store",
    });
  } catch {
    throw new Error(
      isLocalUrl(base)
        ? `${base} adresine ulaşılamadı. Yerel motor (Ollama, LM Studio, llama.cpp) açık mı?`
        : `${base} adresine ulaşılamadı. İnternet bağlantını ve adresi kontrol et.`,
    );
  }
  if (res.status === 401 || res.status === 403) throw new Error("Anahtar reddedildi. Doğru kopyalandığından emin ol.");
  if (!res.ok) throw new Error(`Uç nokta ${res.status} yanıtı verdi. Adresin sonunda /v1 olduğundan emin ol.`);
  const json = (await res.json().catch(() => ({}))) as { data?: { id: string }[]; models?: { name?: string; id?: string }[] };
  const ids = (json.data ?? []).map((m) => m.id).concat((json.models ?? []).map((m) => m.id || m.name || ""));
  return [...new Set(ids.filter(Boolean))];
}

export type ModelErrorKind = "auth" | "not_found" | "quota" | "billing" | "network" | "timeout" | "other";

export function classifyModelError(e: unknown): ModelErrorKind {
  const err = e as { statusCode?: number; status?: number; message?: string; cause?: { code?: string; name?: string } };
  const status = err?.statusCode ?? err?.status;
  const msg = `${err?.message ?? e} ${err?.cause?.code ?? ""} ${err?.cause?.name ?? ""}`;
  if (status === 401 || status === 403) return "auth";
  if (status === 404 || /not.?found|does not exist|unknown model/i.test(msg)) return "not_found";
  if (status === 429) return "quota";
  if (status === 402) return "billing";
  if (/timeout|Timeout|ETIMEDOUT|UND_ERR_.*TIMEOUT/.test(msg)) return "timeout";
  if (/ECONNREFUSED|ECONNRESET|fetch failed|ENOTFOUND|EAI_AGAIN|socket|terminated/i.test(msg)) return "network";
  if (typeof status === "number" && status >= 500) return "network";
  return "other";
}

/** Yeniden denemeye değer mi? (anahtar/model/bakiye sorunlarında tekrar denemek boşuna) */
export function isRetryable(e: unknown): boolean {
  const k = classifyModelError(e);
  return k === "network" || k === "timeout" || k === "other";
}

/** Model hatalarını kullanıcı dostu Türkçeye çevirir. */
export function friendlyModelError(e: unknown, label?: string): string {
  const err = e as { statusCode?: number; status?: number; message?: string; cause?: { code?: string } };
  const status = err?.statusCode ?? err?.status;
  const msg = String(err?.message ?? e);
  const who = label ? ` (${label})` : "";
  if (status === 401 || status === 403) return `Model anahtarı reddedildi${who}. Ayarlar'dan anahtarı kontrol et.`;
  if (status === 404 || /not.?found|does not exist|unknown model/i.test(msg))
    return `Model bulunamadı${who}. Ayarlar'dan bu sağlayıcı için güncel bir model seç ("Modelleri getir").`;
  if (status === 429) return `Sağlayıcı kotası doldu ya da hız sınırına takıldı${who}. Biraz bekleyip yeniden dene ya da başka bir sağlayıcı seç.`;
  if (status === 402) return `Sağlayıcı hesabında bakiye yok${who}.`;
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|timeout/i.test(msg) || err?.cause?.code === "ECONNREFUSED")
    return `Modele ulaşılamadı${who}. İnternet bağlantını ya da Ollama'nın açık olduğunu kontrol et; Hafif Mod için bir bulut anahtarı da ekleyebilirsin.`;
  return `Model yanıt veremedi${who}: ${msg.slice(0, 200)}`;
}
