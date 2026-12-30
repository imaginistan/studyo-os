import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { listEndpointModels, listProviderModels } from "@/lib/llm/router";
import { isLocalRequest } from "@/lib/studio/gate";
import { PROVIDERS, envValue, type ProviderId } from "@/lib/llm/settings";

export const dynamic = "force-dynamic";

/** Sağlayıcının güncel model listesi; aynı zamanda bağlantı testidir. */
export function GET(req: Request) {
  return handle(async () => {
    const p = new URL(req.url).searchParams.get("provider") as ProviderId;
    if (!PROVIDERS.includes(p)) throw new UserError("Bilinmeyen sağlayıcı");
    try {
      return { provider: p, models: await listProviderModels(p) };
    } catch (e) {
      throw new UserError((e as Error).message, 502);
    }
  });
}

/**
 * Kaydetmeden önce bir OpenAI uyumlu uç noktayı dener: { baseUrl, apiKey? } → model listesi.
 * apiKey boşsa kayıtlı CUSTOM_LLM_API_KEY kullanılır. Yalnızca bu bilgisayardan çağrılabilir.
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (!isLocalRequest(req)) throw new UserError("Bağlantı testi yalnızca stüdyonun çalıştığı bilgisayardan yapılabilir.", 403);
    const { baseUrl, apiKey } = z
      .object({ baseUrl: z.string().trim().max(300), apiKey: z.string().trim().max(400).optional() })
      .parse(await body(req));
    try {
      return { models: await listEndpointModels(baseUrl, apiKey || envValue("CUSTOM_LLM_API_KEY")) };
    } catch (e) {
      throw new UserError((e as Error).message, 502);
    }
  });
}
