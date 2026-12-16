/**
 * Hugging Face Spaces köprüsü (ücretsiz bulut açık kaynak).
 *
 * Açık kaynak modellerin resmî demo alanlarını (Space) Gradio API'siyle çağırır. Ücret yoktur ama
 * Hugging Face'in "ZeroGPU" kotası vardır: anahtarsız kullanımda günde birkaç dakika, ücretsiz
 * bir HF hesabının anahtarıyla (HF_TOKEN) daha fazlası. Kota dolunca anlaşılır bir Türkçe hata döner.
 */
import { envValue } from "@/lib/llm/settings";

export function hfToken(): `hf_${string}` | undefined {
  const t = envValue("HF_TOKEN");
  return t && t.startsWith("hf_") ? (t as `hf_${string}`) : undefined;
}

/** Gradio hatalarını kullanıcıya anlaşılır Türkçe cümleye çevirir. */
export function friendlyHfError(e: unknown, what: string): Error {
  const raw = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  const token = Boolean(hfToken());
  if (/quota|runs limit|exceeded/i.test(raw))
    return new Error(
      token
        ? `Hugging Face ücretsiz GPU kotası bugünlük doldu (${what}). Birkaç saat sonra tekrar dene ya da onaylı bulut (fal.ai) ile devam et.`
        : `Hugging Face'in anahtarsız ücretsiz kotası doldu (${what}). Ayarlar → Medya Motorları'na ücretsiz bir HF anahtarı (HF_TOKEN) girersen kota artar.`,
    );
  if (/larger than the maximum allowed|PRO/i.test(raw))
    return new Error(`Bu model (${what}) ücretsiz hesapta izin verilenden uzun GPU süresi istiyor. Daha hafif seçenek kullanılacak.`);
  if (/sleeping|paused|building|not found|404|503|space.*(error|down)/i.test(raw))
    return new Error(`${what} için Hugging Face alanı şu an kapalı ya da uyuyor. Biraz sonra yeniden dene.`);
  return new Error(`${what} üretilemedi: ${raw.slice(0, 200)}`);
}

/** Bir Space uç noktasını çağırır; sonuç dizisini döndürür. */
export async function callSpace(space: string, endpoint: string, params: Record<string, unknown>, timeoutMs = 300_000): Promise<unknown[]> {
  const { Client } = await import("@gradio/client");
  const token = hfToken();
  const run = (async () => {
    const client = await Client.connect(space, token ? { token } : {});
    const r = await client.predict(endpoint, params);
    return (r.data as unknown[]) ?? [];
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error("zaman aşımı")), timeoutMs);
  });
  try {
    return await Promise.race([run, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Gradio çıktısında ilk dosya adresini bulur (iç içe nesnelerde de). */
export function firstFileUrl(x: unknown): string | undefined {
  if (!x) return undefined;
  if (typeof x === "string") return /^https?:\/\//.test(x) ? x : undefined;
  if (Array.isArray(x)) {
    for (const v of x) {
      const u = firstFileUrl(v);
      if (u) return u;
    }
    return undefined;
  }
  if (typeof x === "object") {
    const o = x as Record<string, unknown>;
    if (typeof o.url === "string" && /^https?:\/\//.test(o.url)) return o.url;
    for (const v of Object.values(o)) {
      const u = firstFileUrl(v);
      if (u) return u;
    }
  }
  return undefined;
}

export async function download(url: string, timeoutMs = 120_000): Promise<Buffer> {
  const token = hfToken();
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: token && /hf\.space|huggingface/.test(url) ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new Error(`Dosya indirilemedi (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}
