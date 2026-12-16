/**
 * Ayarlar ekranının gördüğü güvenli özet: anahtarların kendisi asla dönmez, yalnızca "kayıtlı mı" ve son 4 hane.
 */
import { customBaseUrl, probeOllama, ollamaUrl, readyProviders } from "./router";
import { DEFAULT_MODELS, ENDPOINT_PRESETS, LIGHT_PROFILE_MODEL, PROVIDER_INFO, PROVIDERS, envValue, isLocalUrl, maskSecret, readSettings } from "./settings";
import { comfyUrl, engineStatus } from "@/lib/media/images";
import { costSummary } from "@/lib/studio/costs";
import { heroProvider } from "@/lib/media/hero";

export async function publicSettings() {
  const s = readSettings();
  const ready = await readyProviders();
  const ollama = await probeOllama(true);
  return {
    preferredProvider: s.preferredProvider,
    models: s.models,
    defaults: DEFAULT_MODELS,
    ollamaEnabled: s.ollamaEnabled,
    ollamaThinking: s.ollamaThinking,
    mcpTools: s.mcpTools,
    imageRoute: s.imageRoute,
    heroProvider: s.heroProvider,
    hero: await heroProvider(true),
    costs: costSummary(),
    ollama: { url: ollamaUrl(), reachable: ollama.ok, models: ollama.models },
    profile: s.profile,
    lightModel: LIGHT_PROFILE_MODEL,
    endpoint: {
      baseUrl: customBaseUrl(),
      keyHint: maskSecret(envValue("CUSTOM_LLM_API_KEY")),
      model: s.models.custom.tier_balanced,
      local: Boolean(customBaseUrl()) && isLocalUrl(customBaseUrl()),
      ready: ready.includes("custom") && Boolean(s.models.custom.tier_balanced),
      presets: ENDPOINT_PRESETS,
    },
    anyReady: ready.length > 0,
    image: { ...(await engineStatus(true)), falHint: maskSecret(envValue("FAL_KEY")), higgsHint: maskSecret(envValue("HIGGSFIELD_API_KEY")), hfHint: maskSecret(envValue("HF_TOKEN")), comfyUrl: comfyUrl() },
    providers: PROVIDERS.map((id) => {
      const info = PROVIDER_INFO[id];
      const v = envValue(info.envKey);
      return {
        id,
        label: info.label,
        help: info.help,
        envKey: info.envKey,
        secret: info.secret,
        configured: id === "ollama" ? ollama.ok : id === "custom" ? Boolean(customBaseUrl()) : Boolean(v),
        hint: info.secret ? maskSecret(v) : v,
        ready: ready.includes(id),
      };
    }),
  };
}

/** Anahtar yazma yalnızca bu bilgisayardan (localhost) yapılabilir. */
export function isLocalRequest(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  const loop = ["localhost", "127.0.0.1", "[::1]", "::1", "::ffff:127.0.0.1"];
  if (!loop.includes(host)) return false;
  // Next.js, isteği yapan soketin adresini x-forwarded-for'a yazar: hepsi yerel olmalı
  const fwd = (req.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return fwd.every((ip) => loop.includes(ip));
}
