import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { emit } from "@/lib/studio/events";
import { publicSettings } from "@/lib/llm/public";
import { isLocalRequest } from "@/lib/studio/gate";
import { probeOllama } from "@/lib/llm/router";
import { engineStatus } from "@/lib/media/images";
import { LIGHT_PROFILE_MODEL, PROVIDERS, PROVIDER_INFO, TIERS, isLocalUrl, readSettings, writeEnvLocal, writeSettings } from "@/lib/llm/settings";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(async () => ({ ...(await publicSettings()), canEditKeys: isLocalRequest(req) }));
}

const ModelMap = z.object(Object.fromEntries(TIERS.map((t) => [t, z.string().trim().max(200).optional()]))).partial();

const Patch = z.object({
  /** undefined = dokunma, "" = sil, değer = kaydet */
  keys: z.object({ custom: z.string().max(400).optional(), anthropic: z.string().max(400).optional(), openrouter: z.string().max(400).optional(), google: z.string().max(400).optional(), fal: z.string().max(400).optional(), higgsfield: z.string().max(600).optional(), hf: z.string().max(400).optional() }).optional(),
  comfyUrl: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === "" || /^https?:\/\/[^\s]+$/.test(v), "ComfyUI adresi http:// ile başlamalı")
    .optional(),
  ollamaUrl: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === "" || /^https?:\/\/[^\s]+$/.test(v), "Ollama adresi http:// ile başlamalı")
    .optional(),
  customBaseUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^https?:\/\/[^\s]+$/.test(v), "Uç nokta adresi http:// ya da https:// ile başlamalı")
    .optional(),
  /** Tek model adı: OpenAI uyumlu uç noktada üç katman için de kullanılır */
  customModel: z.string().trim().max(200).optional(),
  /** "light" = ekran kartsız bilgisayar için hafif yerel profil; "standard" = geri al */
  profile: z.enum(["light", "standard"]).optional(),
  ollamaEnabled: z.boolean().optional(),
  ollamaThinking: z.boolean().optional(),
  mcpTools: z.enum(["auto", "on", "off"]).optional(),
  imageRoute: z.enum(["auto", "free", "local", "hero"]).optional(),
  heroProvider: z.enum(["auto", "fal", "higgsfield"]).optional(),
  preferredProvider: z.enum(["auto", ...PROVIDERS] as [string, ...string[]]).optional(),
  models: z.object(Object.fromEntries(PROVIDERS.map((p) => [p, ModelMap.optional()]))).partial().optional(),
});

export async function PUT(req: Request) {
  return handle(async () => {
    const data = Patch.parse(await body(req));
    const touchesSecrets = data.keys !== undefined || data.ollamaUrl !== undefined || data.comfyUrl !== undefined || data.customBaseUrl !== undefined;
    if (touchesSecrets && !isLocalRequest(req))
      throw new UserError("Güvenlik için anahtarlar yalnızca stüdyonun çalıştığı bilgisayardan (localhost) değiştirilebilir.", 403);

    const env: Record<string, string> = {};
    for (const [p, v] of Object.entries(data.keys ?? {}))
      if (v !== undefined) env[p === "fal" ? "FAL_KEY" : p === "higgsfield" ? "HIGGSFIELD_API_KEY" : p === "hf" ? "HF_TOKEN" : PROVIDER_INFO[p as "anthropic"].envKey] = v;
    if (data.comfyUrl !== undefined) env.COMFYUI_URL = data.comfyUrl;
    if (data.ollamaUrl !== undefined) env.OLLAMA_BASE_URL = data.ollamaUrl;
    if (data.customBaseUrl !== undefined) env.CUSTOM_LLM_BASE_URL = data.customBaseUrl.replace(/\/+$/, "");
    if (Object.keys(env).length) writeEnvLocal(env);

    const s = readSettings();
    if (data.preferredProvider) s.preferredProvider = data.preferredProvider as typeof s.preferredProvider;
    if (data.ollamaEnabled !== undefined) s.ollamaEnabled = data.ollamaEnabled;
    if (data.ollamaThinking !== undefined) s.ollamaThinking = data.ollamaThinking;
    if (data.mcpTools) s.mcpTools = data.mcpTools;
    if (data.imageRoute) s.imageRoute = data.imageRoute;
    if (data.heroProvider) s.heroProvider = data.heroProvider;
    for (const [p, m] of Object.entries(data.models ?? {}))
      for (const [t, v] of Object.entries(m ?? {})) if (v !== undefined) s.models[p as "anthropic"][t as "tier_fast"] = v;
    if (data.customModel !== undefined) s.models.custom = { tier_auteur: data.customModel, tier_balanced: data.customModel, tier_fast: data.customModel };
    if (data.profile === "light") {
      // Ekran kartsız / eski dizüstü: yerel model önce, düşünme kapalı, MCP araçları kapalı, görseller ücretsiz bulutta.
      const localCustom = Boolean(env.CUSTOM_LLM_BASE_URL ?? process.env.CUSTOM_LLM_BASE_URL) && isLocalUrl(env.CUSTOM_LLM_BASE_URL ?? process.env.CUSTOM_LLM_BASE_URL ?? "") && Boolean(s.models.custom.tier_balanced);
      s.preferredProvider = localCustom ? "custom" : "ollama";
      s.ollamaEnabled = true;
      s.ollamaThinking = false;
      s.mcpTools = "off";
      if (s.imageRoute === "local" || s.imageRoute === "auto") s.imageRoute = "free";
      for (const t of TIERS) if (!s.models.ollama[t]) s.models.ollama[t] = LIGHT_PROFILE_MODEL;
      s.profile = "light";
    } else if (data.profile === "standard") {
      s.preferredProvider = "auto";
      s.mcpTools = "auto";
      s.profile = "standard";
    }
    writeSettings(s);
    await probeOllama(true);
    await engineStatus(true);
    emit({ type: "agents_changed" });
    return { ...(await publicSettings()), canEditKeys: isLocalRequest(req) };
  });
}
