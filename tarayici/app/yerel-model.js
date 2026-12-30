// Stüdyo OS · tarayıcı içi model işçisi (Web Worker).
// Model bir kez indirilir, tarayıcı önbelleğinde kalır; metin hiçbir sunucuya gitmez.
// WebGPU varsa onu, yoksa işlemciyi (WASM) kullanır: ekran kartı şart değil.
// SPDX-License-Identifier: AGPL-3.0-or-later
import { pipeline, TextStreamer, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";

env.allowLocalModels = false;

let uretici = null;
let yuklenenModel = null;

async function hazirla(model, dtype) {
  if (uretici && yuklenenModel === model) return;
  self.postMessage({ tur: "ilerleme", yuklenen: 0, toplam: 0 });
  let device = "wasm";
  try {
    if (self.navigator?.gpu && (await self.navigator.gpu.requestAdapter())) device = "webgpu";
  } catch { /* WebGPU yok: işlemci */ }
  const ilerleme = {};
  // WASM (işlemci) 4-bit gömme düğümlerini çalıştıramıyor: işlemcide int8, WebGPU'da 4-bit.
  const secilen = typeof dtype === "object" ? dtype[device] || "int8" : dtype || "int8";
  uretici = await pipeline("text-generation", model, {
    dtype: secilen,
    // int8 dosyaları tek parça; model ayarı harici veri beklese de arama.
    ...(secilen === "int8" ? { use_external_data_format: false } : {}),
    device,
    progress_callback: (p) => {
      if (p.status === "progress" && p.file) {
        ilerleme[p.file] = { yuklenen: p.loaded || 0, toplam: p.total || 0 };
        let y = 0, t = 0;
        for (const v of Object.values(ilerleme)) { y += v.yuklenen; t += v.toplam; }
        self.postMessage({ tur: "ilerleme", yuklenen: y, toplam: t });
      }
    },
  });
  yuklenenModel = model;
  self.postMessage({ tur: "hazir", device });
}

self.onmessage = async (e) => {
  const { tur, id, model, dtype, mesajlar, enCok } = e.data;
  if (tur !== "uret") return;
  try {
    await hazirla(model, dtype);
    const streamer = new TextStreamer(uretici.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (parca) => self.postMessage({ tur: "parca", id, parca }),
    });
    await uretici(mesajlar, { max_new_tokens: enCok || 700, do_sample: true, temperature: 0.8, top_p: 0.92, streamer });
    self.postMessage({ tur: "bitti", id });
  } catch (err) {
    self.postMessage({ tur: "hata", id, mesaj: String(err?.message || err) });
  }
};
