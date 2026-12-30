// Stüdyo OS · tarayıcı sürümü · model motorları
// Her istek doğrudan kullanıcının seçtiği sağlayıcıya gider. studyo-os.org sunucusu
// ne metni ne anahtarı görür; anahtarlar yalnız bu tarayıcıda durur.
// SPDX-License-Identifier: AGPL-3.0-or-later

export const SAGLAYICILAR = {
  yerel: {
    ucretsiz: true,
    varsayilanModel: "onnx-community/gemma-3-1b-it-ONNX",
    modeller: [
      { id: "onnx-community/gemma-3-1b-it-ONNX", dtype: { webgpu: "q4f16", wasm: "int8" }, boyut: "≈ 1 GB" },
      { id: "onnx-community/Qwen2.5-1.5B-Instruct", dtype: { webgpu: "q4f16", wasm: "int8" }, boyut: "≈ 1.6 GB" },
    ],
  },
  ollama: { ucretsiz: true, varsayilanModel: "gemma4:e4b", taban: "http://localhost:11434" },
  openrouter: { ucretsiz: true, anahtar: true, varsayilanModel: "openrouter/free", taban: "https://openrouter.ai/api/v1", anahtarAdresi: "https://openrouter.ai/keys" },
  hf: { ucretsiz: true, anahtar: true, varsayilanModel: "", taban: "https://router.huggingface.co/v1", anahtarAdresi: "https://huggingface.co/settings/tokens" },
  gemini: { ucretsiz: true, anahtar: true, varsayilanModel: "", anahtarAdresi: "https://aistudio.google.com/apikey" },
  anthropic: { ucretsiz: false, anahtar: true, varsayilanModel: "claude-sonnet-5-5", anahtarAdresi: "https://console.anthropic.com/settings/keys" },
  ozel: { ucretsiz: null, anahtar: true, varsayilanModel: "", taban: "http://localhost:1234/v1" },
};

// ---- Tarayıcı içi model (işçi) ----
let isci = null;
let isciSayac = 0;
const bekleyenler = new Map();
let durumDinleyici = () => {};
export function yerelDurumDinle(fn) { durumDinleyici = fn; }

function isciAl() {
  if (isci) return isci;
  isci = new Worker(new URL("./yerel-model.js", import.meta.url), { type: "module" });
  isci.onmessage = (e) => {
    const m = e.data;
    if (m.tur === "ilerleme" || m.tur === "hazir") { durumDinleyici(m); return; }
    const b = bekleyenler.get(m.id);
    if (!b) return;
    if (m.tur === "parca") b.parca(m.parca);
    else if (m.tur === "bitti") { bekleyenler.delete(m.id); b.bitir(); }
    else if (m.tur === "hata") { bekleyenler.delete(m.id); durumDinleyici({ tur: "hata" }); b.hata(new Error(m.mesaj)); }
  };
  isci.onerror = (e) => {
    for (const b of bekleyenler.values()) b.hata(new Error(e.message || "worker"));
    bekleyenler.clear();
  };
  return isci;
}

export function yerelDurdur() {
  if (isci) { isci.terminate(); isci = null; }
  for (const b of bekleyenler.values()) b.bitir();
  bekleyenler.clear();
}

async function* yerelAkis({ model, sistem, mesajlar, enCok, sinyal }) {
  const tanim = SAGLAYICILAR.yerel.modeller.find((m) => m.id === model) || SAGLAYICILAR.yerel.modeller[0];
  const w = isciAl();
  const id = ++isciSayac;
  const kuyruk = [];
  let bitti = false, hata = null, uyandir = null;
  const durt = () => { if (uyandir) { uyandir(); uyandir = null; } };
  bekleyenler.set(id, {
    parca: (p) => { kuyruk.push(p); durt(); },
    bitir: () => { bitti = true; durt(); },
    hata: (e) => { hata = e; bitti = true; durt(); },
  });
  sinyal?.addEventListener("abort", () => yerelDurdur());
  // Küçük modeller "system" rolünü her zaman tanımaz: ilk kullanıcı mesajının başına koy.
  const liste = mesajlar.map((m) => ({ ...m }));
  if (sistem) {
    const ilk = liste.findIndex((m) => m.role === "user");
    if (ilk >= 0) liste[ilk].content = `${sistem}\n\n---\n\n${liste[ilk].content}`;
  }
  // Ardışık aynı rolleri birleştir (sohbet şablonları ister).
  const duz = [];
  for (const m of liste) {
    if (duz.length && duz[duz.length - 1].role === m.role) duz[duz.length - 1].content += `\n\n${m.content}`;
    else duz.push(m);
  }
  if (duz[0]?.role !== "user") duz.unshift({ role: "user", content: "…" });
  w.postMessage({ tur: "uret", id, model: tanim.id, dtype: tanim.dtype, mesajlar: duz, enCok });
  while (true) {
    if (kuyruk.length) { yield kuyruk.shift(); continue; }
    if (bitti) break;
    await new Promise((r) => (uyandir = r));
  }
  if (hata) throw hata;
}

// ---- SSE yardımcı ----
async function* sseSatirlari(yanit) {
  const okuyucu = yanit.body.getReader();
  const coz = new TextDecoder();
  let tampon = "";
  while (true) {
    const { value, done } = await okuyucu.read();
    if (done) break;
    tampon += coz.decode(value, { stream: true });
    let i;
    while ((i = tampon.indexOf("\n")) >= 0) {
      const satir = tampon.slice(0, i).replace(/\r$/, "");
      tampon = tampon.slice(i + 1);
      if (satir.startsWith("data:")) yield satir.slice(5).trim();
    }
  }
  if (tampon.startsWith("data:")) yield tampon.slice(5).trim();
}

async function hataMetni(yanit) {
  let govde = "";
  try { govde = await yanit.text(); } catch {}
  try { const j = JSON.parse(govde); govde = j.error?.message || j.error || j.message || govde; } catch {}
  return `${yanit.status} ${typeof govde === "string" ? govde.slice(0, 300) : JSON.stringify(govde).slice(0, 300)}`;
}

// ---- OpenAI uyumlu (OpenRouter, Hugging Face, Ollama, LM Studio, özel) ----
async function* openaiAkis({ taban, anahtar, model, sistem, mesajlar, enCok, sinyal, ekBaslik }) {
  const basliklar = { "content-type": "application/json", ...(ekBaslik || {}) };
  if (anahtar) basliklar.authorization = `Bearer ${anahtar}`;
  const govde = { model, stream: true, max_tokens: enCok, messages: [...(sistem ? [{ role: "system", content: sistem }] : []), ...mesajlar] };
  const y = await fetch(`${taban.replace(/\/$/, "")}/chat/completions`, { method: "POST", headers: basliklar, body: JSON.stringify(govde), signal: sinyal });
  if (!y.ok) throw new Error(await hataMetni(y));
  for await (const veri of sseSatirlari(y)) {
    if (veri === "[DONE]") break;
    try {
      const j = JSON.parse(veri);
      if (j.error) throw new Error(j.error.message || "hata");
      const p = j.choices?.[0]?.delta?.content;
      if (p) yield p;
    } catch (e) { if (e.message && !e.message.startsWith("Unexpected")) throw e; }
  }
}

// ---- Anthropic ----
async function* anthropicAkis({ anahtar, model, sistem, mesajlar, enCok, sinyal }) {
  const y = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: sinyal,
    headers: {
      "content-type": "application/json",
      "x-api-key": anahtar,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({ model, max_tokens: enCok, stream: true, system: sistem, messages: mesajlar }),
  });
  if (!y.ok) throw new Error(await hataMetni(y));
  for await (const veri of sseSatirlari(y)) {
    try {
      const j = JSON.parse(veri);
      if (j.type === "content_block_delta" && j.delta?.text) yield j.delta.text;
      if (j.type === "error") throw new Error(j.error?.message || "hata");
    } catch (e) { if (e.message && !e.message.startsWith("Unexpected")) throw e; }
  }
}

// ---- Google Gemini ----
async function* geminiAkis({ anahtar, model, sistem, mesajlar, enCok, sinyal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const y = await fetch(url, {
    method: "POST",
    signal: sinyal,
    headers: { "content-type": "application/json", "x-goog-api-key": anahtar },
    body: JSON.stringify({
      systemInstruction: sistem ? { parts: [{ text: sistem }] } : undefined,
      contents: mesajlar.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: enCok },
    }),
  });
  if (!y.ok) throw new Error(await hataMetni(y));
  for await (const veri of sseSatirlari(y)) {
    try {
      const j = JSON.parse(veri);
      const p = j.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("");
      if (p) yield p;
    } catch {}
  }
}

/** Seçili motordan akış. ayar: { saglayici, modeller:{}, anahtarlar:{}, tabanlar:{} } */
export function akis(ayar, istek) {
  const s = ayar.saglayici;
  const model = ayar.modeller?.[s] || SAGLAYICILAR[s]?.varsayilanModel;
  const anahtar = ayar.anahtarlar?.[s] || "";
  const taban = ayar.tabanlar?.[s] || SAGLAYICILAR[s]?.taban;
  const ortak = { ...istek, model, anahtar };
  if (s === "yerel") return yerelAkis(ortak);
  if (!model) throw new Error("model-yok");
  if (SAGLAYICILAR[s]?.anahtar && !anahtar && s !== "ozel") throw new Error("anahtar-yok");
  if (s === "anthropic") return anthropicAkis(ortak);
  if (s === "gemini") return geminiAkis(ortak);
  if (s === "ollama") return openaiAkis({ ...ortak, taban: `${taban.replace(/\/$/, "")}/v1` });
  if (s === "openrouter") return openaiAkis({ ...ortak, taban, ekBaslik: { "HTTP-Referer": "https://studyo-os.org", "X-Title": "Studyo OS" } });
  return openaiAkis({ ...ortak, taban });
}

/** Sağlayıcının model listesini çek (seçim kutusu için). */
export async function modelleriGetir(ayar, s) {
  const anahtar = ayar.anahtarlar?.[s] || "";
  const taban = (ayar.tabanlar?.[s] || SAGLAYICILAR[s]?.taban || "").replace(/\/$/, "");
  if (s === "yerel") return SAGLAYICILAR.yerel.modeller.map((m) => m.id);
  if (s === "gemini") {
    const y = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": anahtar } });
    if (!y.ok) throw new Error(await hataMetni(y));
    const j = await y.json();
    return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
  }
  if (s === "anthropic") {
    const y = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": anahtar, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" } });
    if (!y.ok) throw new Error(await hataMetni(y));
    return ((await y.json()).data || []).map((m) => m.id);
  }
  if (s === "ollama") {
    const y = await fetch(`${taban}/api/tags`);
    if (!y.ok) throw new Error(await hataMetni(y));
    return ((await y.json()).models || []).map((m) => m.name);
  }
  const y = await fetch(`${taban}/models`, { headers: anahtar ? { authorization: `Bearer ${anahtar}` } : {} });
  if (!y.ok) throw new Error(await hataMetni(y));
  const j = await y.json();
  let ids = (j.data || []).map((m) => m.id);
  if (s === "openrouter") ids = ["openrouter/free", ...ids.filter((i) => i.endsWith(":free")), ...ids.filter((i) => !i.endsWith(":free") && i !== "openrouter/free")];
  return ids;
}
