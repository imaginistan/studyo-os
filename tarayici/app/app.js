// Stüdyo OS · Tarayıcı Atölyesi
// Kurulumsuz, sunucusuz sürüm: veri IndexedDB'de, model ya tarayıcının içinde
// (ücretsiz, işlemciyle) ya da kullanıcının kendi seçtiği uç noktada.
// SPDX-License-Identifier: AGPL-3.0-or-later
import { VERI } from "./veri.js";
import { SAGLAYICILAR, akis, modelleriGetir, yerelDurumDinle, yerelDurdur } from "./motor.js";
import * as depo from "./depo.js";
import { TEMA, atolyeHtml, mobilOdalarHtml, MOBIL_ODALAR, atmosferCiz, durumlariUygula, basHarf } from "./sahne.js";

const $ = (s, k = document) => k.querySelector(s);
const $$ = (s, k = document) => [...k.querySelectorAll(s)];

// ------------------------------------------------------------------ dil
const METIN = {
  tr: {
    altbaslik: "Tarayıcı Atölyesi", manifesto: "Manifesto", projeler: "Projeler", yeni: "+ Yeni", odalar: "Odalar ve ajanlar",
    gonder: "Gönder", durdur: "Durdur", girdi: "Fikrini, sahneni ya da sorunu yaz…",
    hafiza: "Evrim Hafızası", hafizaAcik: "Onayladığın ve reddettiğin işlerden ajanlar estetik ilkeler çıkarır. Sonraki her cevapta bu ilkeleri okurlar.",
    disa: "Dışa aktar", mdIndir: "Projeyi Markdown indir", fountainIndir: "Senaryoyu .fountain indir", yedekIndir: "Atölye yedeği (.json)", yedekYukle: "Yedeği geri yükle", projeSil: "Bu projeyi sil",
    gizlilik: "Projelerin, mesajların ve öğrenilen ilkeler yalnız bu tarayıcıda (IndexedDB) durur. Anahtarın yalnız bu cihazda saklanır ve istekler doğrudan seçtiğin sağlayıcıya gider; studyo-os.org hiçbirini görmez.",
    tamSurum: "Tam sürüm (görsel/ses/video hattı, Yazı Odası) kendi bilgisayarında çalışır:",
    sekmeProje: "Projeler", sekmeSohbet: "Sohbet", sekmeHafiza: "Hafıza", ipucu: "Bir masaya tıkla: o ajanla çalışmaya başla.", yukleniyor: "Atölyenin ışıkları yanıyor…", gorunum: "Atölye görünümü", gorunum3d: "3D Atölye", gorunum2d: "2D Hafif Mod", nedir: "Stüdyo OS nedir?", indirDugme: "İndir", webglYok: "3D bu tarayıcıda açılamadı; 2D plan gösteriliyor.", kapat: "Kapat", proje: "Proje",
    motorBaslik: "Atölyenin motoru", motorSec: "Motor seç", yeniProjeBaslik: "Yeni proje", projeAd: "Çalışma adı", projeBrif: "Brif (ne yapmak istiyorsun?)", projeTur: "Tür",
    turFilm: "Kısa film / sinema", turAnim: "Animasyon", turBelgesel: "Belgesel / araştırmacı gazetecilik", turDergi: "Dergi / yayın", turKisa: "Kısa format (Reels, TikTok)", turSerbest: "Serbest", olustur: "Oluştur",
    kime: "Kime:", auteur: "Auteur", yayin: "Yayın", diyalektik: "Tez · Antitez · Sentez", acik: "açık", kapali: "kapalı",
    ilkeYok: "Henüz ilke yok. Bir cevabı onayla ya da reddet; ajan bundan bir ilke çıkarır.",
    tumIlkeler: "Tüm ajanlar", onayla: "Onayla", reddet: "Reddet", notYaz: "Kısa not (isteğe bağlı): neyi sevdin, ne eksikti?", kaydet: "Kaydet", vazgec: "Vazgeç",
    onaylandi: "Onaylandı · ilke öğrenildi", reddedildi: "Reddedildi · ilke öğrenildi", ilkeCikariliyor: "İlke çıkarılıyor…",
    kopyala: "Kopyala", kopyalandi: "Kopyalandı", sesli: "Sesli oku", sus: "Sus", md: ".md", fountain: ".fountain",
    tez: "Tez", antitez: "Antitez", sentez: "Sentez", kisitKarti: "Yaratıcı kısıt kartı",
    sen: "Sen", hata: "Bir şey ters gitti:", anahtarYok: "Bu motor için anahtar girilmemiş. Motor ayarını aç.", modelYok: "Bu motor için model seçilmemiş. Motor ayarını aç.",
    bosBaslik: "Masan hazır. <em>Ne üretiyoruz?</em>", bosMetin: "Bu masaya yaz; başka bir ajan için atölyede onun masasına tıkla. Auteur modunda her fikir önce Eleştirel Danışman'ın kısıt kartıyla sınanır, sonra sentezlenir.",
    oneriler: ["Mahallemizdeki kapanan sinemayı anlatan 8 dakikalık bir kısa film fikri geliştir.", "Bu cümleyi bir sahneye çevir: \"Babam her akşam radyoyu kapatıp pencereyi açardı.\"", "Bağımsız bir kültür fanzini için ilk sayının içindekiler sayfasını kur.", "Kayıp bir derenin belgeseli için araştırma planı çıkar."],
    hosgeldin: "Stüdyo OS'a hoş geldin", hosMetin: "Kurulum yok. Atölye bu sekmede açılır; projelerin yalnız bu tarayıcıda kalır. Önce ajanların hangi motorla düşüneceğini seç. Sonra istediğin an değiştirebilirsin.",
    sYerel: "Tarayıcının içinde", sYerelA: "Ücretsiz, anahtarsız. Model bir kez iner, sonra çevrimdışı çalışır. Ekran kartı gerekmez; cevaplar yavaş ve kısa olur.",
    sOllama: "Bilgisayarımdaki Ollama", sOllamaA: "Ücretsiz, yerel. Zaten Ollama kullanıyorsan en güçlü ücretsiz seçenek.",
    sOpenrouter: "OpenRouter (ücretsiz modeller)", sOpenrouterA: "Ücretsiz bir anahtarla açık modeller (Gemma, GLM, Nemotron). Hızlı ve iyi Türkçe.",
    sHf: "Hugging Face", sHfA: "Ücretsiz hesap anahtarıyla açık modeller; aylık ücretsiz kota.",
    sGemini: "Google Gemini", sGeminiA: "AI Studio'dan ücretsiz anahtar; cömert ücretsiz katman.",
    sAnthropic: "Anthropic Claude", sAnthropicA: "En derin dramaturji. Ücretlidir; her istek senin hesabından düşer.",
    sOzel: "Özel uç nokta", sOzelA: "LM Studio, llama.cpp, Groq ya da OpenAI uyumlu herhangi bir adres.",
    ucretsiz: "ücretsiz", ucretli: "ücretli", model: "Model", anahtar: "API anahtarı", taban: "Adres", modelleriGetir: "Modelleri getir", anahtarAl: "Anahtar al ↗",
    hatirla: "Anahtarı bu cihazda hatırla", dene: "Dene", kaydetKapat: "Kaydet ve başla", denendi: "Çalışıyor:", deneniyor: "Deneniyor…",
    ollamaNot: "Tarayıcının Ollama'ya ulaşabilmesi için Ollama'yı bu izinle başlat:", yerelNot: "İlk mesajda model indirilir ve tarayıcıda önbelleğe alınır. Hızlı bağlantıda birkaç dakika sürer.",
    anahtarNot: "Anahtarın yalnız bu tarayıcıda durur, istekler doğrudan sağlayıcıya gider.", ucretNot: "Bu sağlayıcı ücretlidir. Her mesaj kendi hesabından ücretlendirilir; Stüdyo OS hiçbir ödeme almaz.",
    indiriliyor: "Model iniyor", hazir: "Model hazır", islemci: "işlemci", ekranKarti: "WebGPU",
    projeSilOnay: "Bu proje ve tüm mesajları bu tarayıcıdan silinecek. Geri alınamaz. Emin misin?",
    yedekTamam: "Yedek geri yüklendi.", yedekHata: "Bu dosya bir Stüdyo OS atölye yedeği değil.",
    ornekProje: "İlk Masa", ornekBrif: "Stüdyo OS'u tanımak için açılmış deneme masası. Bir fikir yaz, ajanlar tartışsın.",
    fountainYok: "Bu projede henüz senaryo odasından bir metin yok.", yerelUyari: "Tarayıcı içi model küçüktür: kısa ve sade cevaplar verir. Derin çalışma için Ollama ya da ücretsiz bir OpenRouter anahtarı öner.",
    dilTalimat: "Cevaplarını doğal, editoryal bir Türkçe ile yaz.",
    ilkeIstem: (karar, not, metin) => `Kurucu (kullanıcı) aşağıdaki çıktıyı ${karar === "onay" ? "ONAYLADI" : "REDDETTİ"}.${not ? ` Kurucunun notu: "${not}".` : ""}\n\nÇıktı:\n"""\n${metin.slice(0, 2500)}\n"""\n\nBu karardan, bu ajanın gelecekte uyacağı TEK cümlelik bir estetik ilke çıkar. Cümle "Kurucu" kelimesiyle başlasın, somut olsun, genel geçer laf olmasın. Yalnız o cümleyi yaz.`,
    antitezIstem: (kart, tez) => `Ekipten gelen ilk taslak (tez) aşağıda. Görevin antitez: onu klişelerden, didaktizmden ve kolay çözümlerden arındırmak için sert ama verimli bir itiraz yaz. Masaya şu yaratıcı kısıt kartını sür ve taslağa nasıl uygulanacağını göster:\n\nKART: "${kart}"\n\nKısa yaz: en fazla 6 madde ya da 2 paragraf. Taslağı yeniden yazma, yalnız itiraz et ve yön göster.\n\nTEZ:\n"""\n${tez}\n"""`,
    sentezIstem: (antitez) => `Eleştirel Danışman'ın itirazı ve kısıt kartı aşağıda. Kendi ilk taslağını bu itirazla yüzleştir ve SENTEZİ yaz: itirazdan haklı olanı al, kartı uygula ya da neden uygulamadığını tek cümleyle gerekçelendir. Yalnız nihai metni ver.\n\nANTİTEZ:\n"""\n${antitez}\n"""`,
  },
  en: {
    altbaslik: "Browser Atelier", manifesto: "Manifesto", projeler: "Projects", yeni: "+ New", odalar: "Rooms and agents",
    gonder: "Send", durdur: "Stop", girdi: "Write your idea, scene or question…",
    hafiza: "Evolution Memory", hafizaAcik: "Agents distil aesthetic principles from the work you approve and reject. They read these principles before every reply.",
    disa: "Export", mdIndir: "Download project as Markdown", fountainIndir: "Download screenplay as .fountain", yedekIndir: "Atelier backup (.json)", yedekYukle: "Restore a backup", projeSil: "Delete this project",
    gizlilik: "Your projects, messages and learned principles stay in this browser only (IndexedDB). Your key is stored on this device only and requests go straight to the provider you chose; studyo-os.org sees none of it.",
    tamSurum: "The full version (image/sound/video pipeline, Writers' Room) runs on your own computer:",
    sekmeProje: "Projects", sekmeSohbet: "Chat", sekmeHafiza: "Memory", ipucu: "Click a desk to start working with that agent.", yukleniyor: "The atelier lights are coming on…", gorunum: "Studio view", gorunum3d: "3D Studio", gorunum2d: "2D Light Mode", nedir: "What is Stüdyo OS?", indirDugme: "Download", webglYok: "3D could not start in this browser; showing the 2D plan.", kapat: "Close", proje: "Project",
    motorBaslik: "The atelier's engine", motorSec: "Choose engine", yeniProjeBaslik: "New project", projeAd: "Working title", projeBrif: "Brief (what do you want to make?)", projeTur: "Form",
    turFilm: "Short film / cinema", turAnim: "Animation", turBelgesel: "Documentary / investigative journalism", turDergi: "Magazine / publishing", turKisa: "Short form (Reels, TikTok)", turSerbest: "Open", olustur: "Create",
    kime: "To:", auteur: "Auteur", yayin: "Press", diyalektik: "Thesis · Antithesis · Synthesis", acik: "on", kapali: "off",
    ilkeYok: "No principles yet. Approve or reject a reply and the agent will draw a principle from it.",
    tumIlkeler: "All agents", onayla: "Approve", reddet: "Reject", notYaz: "Short note (optional): what worked, what was missing?", kaydet: "Save", vazgec: "Cancel",
    onaylandi: "Approved · principle learned", reddedildi: "Rejected · principle learned", ilkeCikariliyor: "Distilling a principle…",
    kopyala: "Copy", kopyalandi: "Copied", sesli: "Read aloud", sus: "Stop", md: ".md", fountain: ".fountain",
    tez: "Thesis", antitez: "Antithesis", sentez: "Synthesis", kisitKarti: "Creative constraint card",
    sen: "You", hata: "Something went wrong:", anahtarYok: "No key set for this engine. Open the engine settings.", modelYok: "No model chosen for this engine. Open the engine settings.",
    bosBaslik: "Your desk is ready. <em>What are we making?</em>", bosMetin: "Write to this desk; for another agent, click their desk in the atelier. In Auteur mode every idea is first tested with the Critical Adviser's constraint card, then synthesised.",
    oneriler: ["Develop an 8-minute short film about the cinema that closed in our neighbourhood.", "Turn this line into a scene: \"Every evening my father switched off the radio and opened the window.\"", "Lay out the contents page for the first issue of an independent culture zine.", "Draft a research plan for a documentary about a lost river."],
    hosgeldin: "Welcome to Stüdyo OS", hosMetin: "No installation. The atelier opens in this tab and your projects stay in this browser. First choose the engine your agents will think with. You can change it any time.",
    sYerel: "Inside your browser", sYerelA: "Free, no key. The model downloads once, then works offline. No graphics card needed; replies are slow and short.",
    sOllama: "Ollama on my computer", sOllamaA: "Free and local. The strongest free option if you already use Ollama.",
    sOpenrouter: "OpenRouter (free models)", sOpenrouterA: "Open models (Gemma, GLM, Nemotron) with a free key. Fast and good at Turkish.",
    sHf: "Hugging Face", sHfA: "Open models with a free account token; monthly free quota.",
    sGemini: "Google Gemini", sGeminiA: "Free key from AI Studio; generous free tier.",
    sAnthropic: "Anthropic Claude", sAnthropicA: "The deepest dramaturgy. Paid; every request is billed to your account.",
    sOzel: "Custom endpoint", sOzelA: "LM Studio, llama.cpp, Groq or any OpenAI-compatible address.",
    ucretsiz: "free", ucretli: "paid", model: "Model", anahtar: "API key", taban: "Address", modelleriGetir: "Fetch models", anahtarAl: "Get a key ↗",
    hatirla: "Remember the key on this device", dene: "Test", kaydetKapat: "Save and start", denendi: "Working:", deneniyor: "Testing…",
    ollamaNot: "To let the browser reach Ollama, start Ollama with this permission:", yerelNot: "The model downloads with your first message and is cached in the browser. A few minutes on a fast connection.",
    anahtarNot: "Your key stays in this browser; requests go straight to the provider.", ucretNot: "This provider is paid. Every message is billed to your own account; Stüdyo OS takes no payment.",
    indiriliyor: "Downloading model", hazir: "Model ready", islemci: "CPU", ekranKarti: "WebGPU",
    projeSilOnay: "This project and all its messages will be deleted from this browser. This cannot be undone. Are you sure?",
    yedekTamam: "Backup restored.", yedekHata: "This file is not a Stüdyo OS atelier backup.",
    ornekProje: "First Desk", ornekBrif: "A trial desk to get to know Stüdyo OS. Write an idea and let the agents argue.",
    fountainYok: "This project has no text from the screenwriting room yet.", yerelUyari: "The in-browser model is small: it gives short, plain replies. For deeper work use Ollama or a free OpenRouter key.",
    dilTalimat: "Write your replies in natural, editorial English, even though your instructions are in Turkish.",
    ilkeIstem: (karar, not, metin) => `The founder (the user) ${karar === "onay" ? "APPROVED" : "REJECTED"} the output below.${not ? ` Founder's note: "${not}".` : ""}\n\nOutput:\n"""\n${metin.slice(0, 2500)}\n"""\n\nFrom this decision, distil ONE sentence: an aesthetic principle this agent will follow from now on. Start with "The founder", make it concrete, not a platitude. Write only that sentence, in English.`,
    antitezIstem: (kart, tez) => `The team's first draft (thesis) is below. Your task is the antithesis: write a hard but fertile objection that strips it of clichés, didacticism and easy answers. Put this creative constraint card on the table and show how it applies to the draft (the card is in Turkish; translate it):\n\nCARD: "${kart}"\n\nBe brief: at most 6 points or 2 paragraphs. Do not rewrite the draft; object and point a direction.\n\nTHESIS:\n"""\n${tez}\n"""`,
    sentezIstem: (antitez) => `The Critical Adviser's objection and constraint card are below. Confront your first draft with it and write the SYNTHESIS: keep what is right in the objection, apply the card or justify in one sentence why not. Give only the final text.\n\nANTITHESIS:\n"""\n${antitez}\n"""`,
  },
};
const SAG_AD = { yerel: "sYerel", ollama: "sOllama", openrouter: "sOpenrouter", hf: "sHf", gemini: "sGemini", anthropic: "sAnthropic", ozel: "sOzel" };

// ------------------------------------------------------------------ durum
const AYAR_ANAHTAR = "studyo.tarayici.ayar";
const ANAHTAR_ANAHTAR = "studyo.tarayici.anahtarlar";
function ayarOku() {
  let a = {};
  try { a = JSON.parse(localStorage.getItem(AYAR_ANAHTAR) || "{}"); } catch {}
  let k = {};
  try { k = JSON.parse(localStorage.getItem(ANAHTAR_ANAHTAR) || sessionStorage.getItem(ANAHTAR_ANAHTAR) || "{}"); } catch {}
  return { saglayici: null, modeller: {}, tabanlar: {}, hatirla: true, mod: {}, diyalektik: {}, ...a, anahtarlar: k };
}
function ayarYaz() {
  const { anahtarlar, ...gerisi } = durum.ayar;
  localStorage.setItem(AYAR_ANAHTAR, JSON.stringify(gerisi));
  if (gerisi.hatirla) { localStorage.setItem(ANAHTAR_ANAHTAR, JSON.stringify(anahtarlar)); sessionStorage.removeItem(ANAHTAR_ANAHTAR); }
  else { sessionStorage.setItem(ANAHTAR_ANAHTAR, JSON.stringify(anahtarlar)); localStorage.removeItem(ANAHTAR_ANAHTAR); }
}

function ilkDil() {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "tr" || q === "en") return q;
  const k = localStorage.getItem("studyo_dil");
  if (k === "tr" || k === "en") return k;
  return (navigator.language || "").toLowerCase().startsWith("tr") ? "tr" : "en";
}

const durum = {
  dil: ilkDil(),
  ayar: ayarOku(),
  projeler: [],
  proje: null,
  mesajlar: [],
  ajan: "director",
  calisiyor: false,
  iptal: null,
  yerelDurum: null,
  ilkeSay: {},
  durumlar: {},
  mOda: 0,
};
const t = (k) => METIN[durum.dil][k] ?? METIN.tr[k] ?? k;
const ajanBul = (id) => VERI.ajanlar.find((a) => a.id === id) || VERI.ajanlar[0];
const TUR = { film: "turFilm", animasyon: "turAnim", belgesel: "turBelgesel", dergi: "turDergi", kisa: "turKisa", serbest: "turSerbest" };
const turAd = (x) => (TUR[x] ? t(TUR[x]) : x);
const ajanAd = (a) => a.ad[durum.dil] || a.ad.tr;

// ------------------------------------------------------------------ yardımcılar
function kacis(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/** Küçük, güvenli markdown: önce kaçış, sonra sınırlı biçim. */
function md(metin) {
  const bloklar = [];
  let s = kacis(metin || "").replace(/```[\w-]*\n?([\s\S]*?)```/g, (_, kod) => { bloklar.push(`<pre><code>${kod}</code></pre>`); return `\u0000${bloklar.length - 1}\u0000`; });
  const satir = (x) => x
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])_([^_\n]+)_/g, "$1<em>$2</em>");
  const out = [];
  let liste = null;
  for (const ham of s.split("\n")) {
    const l = ham.trimEnd();
    const m = l.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
    if (m) {
      const tur = /\d/.test(m[2]) ? "ol" : "ul";
      if (liste !== tur) { if (liste) out.push(`</${liste}>`); out.push(`<${tur}>`); liste = tur; }
      out.push(`<li>${satir(m[3])}</li>`);
      continue;
    }
    if (liste) { out.push(`</${liste}>`); liste = null; }
    if (!l.trim()) { out.push(""); continue; }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(`<h${h[1].length + 1}>${satir(h[2])}</h${h[1].length + 1}>`); continue; }
    if (/^(-{3,}|\*{3,})$/.test(l.trim())) { out.push("<hr>"); continue; }
    if (l.startsWith("&gt;")) { out.push(`<blockquote>${satir(l.replace(/^&gt;\s?/, ""))}</blockquote>`); continue; }
    if (/^\u0000\d+\u0000$/.test(l.trim())) { out.push(l.trim()); continue; }
    out.push(`<p>${satir(l)}</p>`);
  }
  if (liste) out.push(`</${liste}>`);
  return out.join("\n").replace(/\u0000(\d+)\u0000/g, (_, i) => bloklar[+i]);
}
function indir(ad, icerik, tur = "text/plain") {
  const url = URL.createObjectURL(new Blob([icerik], { type: `${tur};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: ad });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const dosyaAdi = (s) => (s || "studyo").toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }[c])).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "studyo";

// ------------------------------------------------------------------ bağlam
function sistemKur(ajan, { kisa = false } = {}) {
  const dil = durum.dil;
  const proje = durum.proje;
  const mod = projeModu();
  const ilkeler = (durum.ilkeOnbellek?.[ajan.id] || []).slice(-8);
  const parca = [];
  parca.push(`# Rolün: ${ajan.ad.tr} (${ajan.rol.tr})\n${ajan.sistem}`);
  if (kisa) {
    parca.push(`# Stüdyo ruhu\nHAYAL GÜCÜ İKTİDARA. Klişe yok, didaktik slogan yok, "yapay zekâ Türkçesi" yok. Duyguyu söyletme, eylemle ve suskunlukla göster.`);
  } else {
    parca.push(`# Kurucu Manifesto\n${VERI.manifesto[dil] || VERI.manifesto.tr}`);
    parca.push(`# Stüdyo İlkeleri\n${VERI.ilkeler[dil] || VERI.ilkeler.tr}`);
  }
  if (ilkeler.length) parca.push(`# Kurucudan öğrendiğin ilkeler (Evrim Hafızası)\n${ilkeler.map((i) => `- ${i.metin}`).join("\n")}`);
  if (proje) parca.push(`# Proje\nAd: ${proje.ad}\nTür: ${proje.tur}\nBrif: ${proje.brif || "-"}\nÇalışma modu: ${mod === "YAYIN" ? "YAYIN (hızlı, keskin, vurucu)" : "AUTEUR (derinlik, katman, sembolizm)"}`);
  parca.push(`# Bağlam\nBu konuşma Stüdyo OS'un tarayıcı sürümünde geçiyor: görsel, ses ve video üretim araçların burada yok. Metinle çalış; görsel/ses önerilerini yazılı tarif, çekim listesi ya da istem olarak ver. Dürüst ol: yapmadığın bir şeyi yaptım deme.`);
  parca.push(t("dilTalimat"));
  return parca.join("\n\n");
}
function projeModu() { return durum.ayar.mod?.[durum.proje?.id] || "AUTEUR"; }
function diyalektikAcik() {
  const v = durum.ayar.diyalektik?.[durum.proje?.id];
  if (v === undefined) return durum.ayar.saglayici !== "yerel";
  return v;
}
function gecmis(sinir) {
  const l = durum.mesajlar.filter((m) => m.metin && !m.hata && m.evre !== "tez" && m.evre !== "antitez").slice(-sinir);
  return l.map((m) => m.rol === "kullanici"
    ? { role: "user", content: m.metin }
    : { role: "assistant", content: m.ajanId === durum.ajan ? m.metin : `[${ajanBul(m.ajanId).ad.tr}]: ${m.metin}` });
}
const kucukMu = () => durum.ayar.saglayici === "yerel";

// ------------------------------------------------------------------ çizim
function metinleriYaz() {
  document.documentElement.lang = durum.dil;
  $$("[data-t]").forEach((el) => {
    const v = t(el.dataset.t);
    if (typeof v !== "string") return;
    if (el.tagName === "LABEL" && el.querySelector("input")) el.firstChild.textContent = v;
    else if (el.tagName === "OPTION") el.textContent = v;
    else el.textContent = v;
  });
  $$("[data-tp]").forEach((el) => (el.placeholder = t(el.dataset.tp)));
  $$("[data-tl]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.tl)));
  $$(".dil button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dil === durum.dil)));
  // Site doğrudan atölyeyle açılır; tanıtım ve indirme sayfası ikincil adreste durur
  $("[data-nedir]").href = durum.dil === "tr" ? "/tanitim" : "/about";
  $("[data-indir]").href = durum.dil === "tr" ? "/tanitim#indir" : "/about#source";
  document.title = `Stüdyo OS · ${t("altbaslik")}`;
}

function projeleriCiz() {
  const ul = $("#projeler");
  ul.innerHTML = "";
  for (const p of durum.projeler) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-current", String(p.id === durum.proje?.id));
    b.innerHTML = `${kacis(p.ad)}<small>${kacis(new Date(p.zaman).toLocaleDateString(durum.dil === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "short" }))} · ${kacis(turAd(p.tur))}</small>`;
    b.onclick = () => { projeAc(p.id); cekmeceKapat(); };
    li.append(b); ul.append(li);
  }
}

function sahneCiz() {
  $("#atolye").innerHTML = atolyeHtml(VERI, durum.dil, ajanAd);
  $("#mOdalar").innerHTML = mobilOdalarHtml(VERI, durum.dil, ajanAd, (a) => a.rol[durum.dil] || a.rol.tr);
  $("#mSekme").innerHTML = MOBIL_ODALAR.map((r, i) => `<button type="button" data-msekme="${i}" aria-current="${i === durum.mOda}">${kacis(r.ad[durum.dil] || r.ad.tr)}</button>`).join("");
  $$("[data-ajan]", $("#sahne")).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); ajanAc(b.dataset.ajan); }));
  $$("[data-msekme]").forEach((b) => (b.onclick = () => mOdaGit(+b.dataset.msekme)));
  secimiUygula();
  durumlariUygula($("#sahne"), durum.durumlar, durum.dil);
  atmosferiCiz();
}
function atmosferiCiz() { atmosferCiz($("#atmosfer"), durum.dil, { gorunum: $("#sahne").dataset.gorunum === "2d" ? "2d" : "3d" }); }

// ------------------------------------------------------------------ 3D / 2D görünüm
// Bilgisayarda varsayılan 3D atölye (asıl uygulamadaki sahnenin kendisi, app/sahne3d.js);
// telefonda oda kartları. 3D açılamazsa o oturumda 2D plana düşülür, sonraki açılışta yeniden denenir.
const GORUNUM_ANAHTAR = "studyo.tarayici.gorunum";
const masaustu = window.matchMedia("(min-width:761px)");
let sahne3d = null, gorunumSira = 0, ucBoyutYok = false;

function gorunumTercihi() {
  if (ucBoyutYok) return "2d";
  try { return localStorage.getItem(GORUNUM_ANAHTAR) === "2d" ? "2d" : "3d"; } catch { return "3d"; }
}
function gorunumYaz(g) {
  const degisti = $("#sahne").dataset.gorunum !== g;
  $("#sahne").dataset.gorunum = g;
  $$("[data-gorunum-sec]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.gorunumSec === (g === "2d" ? "2d" : "3d")));
    if (b.dataset.gorunumSec === "3d") { b.disabled = ucBoyutYok; b.title = ucBoyutYok ? t("webglYok") : ""; }
  });
  if (degisti) atmosferiCiz();
}
function ucBoyutKapat() { sahne3d?.kaldir(); sahne3d = null; }
function ucBoyutDustu(e) {
  console.warn("3D atölye açılamadı, 2D plana geçiliyor:", e);
  ucBoyutYok = true;
  ucBoyutKapat();
  gorunumYaz("2d");
}
async function gorunumUygula() {
  const sira = ++gorunumSira;
  if (!masaustu.matches || gorunumTercihi() === "2d") { ucBoyutKapat(); gorunumYaz("2d"); return; }
  if (sahne3d) { gorunumYaz("3d"); return; }
  gorunumYaz("yukleniyor");
  try {
    const { kur } = await import("./sahne3d.js");
    if (sira !== gorunumSira) return;
    gorunumYaz("3d");
    sahne3d = kur($("#atolye3d"), { VERI, ...ucBoyutHal(), onSec: ajanAc, onHata: ucBoyutDustu });
  } catch (e) { if (sira === gorunumSira) ucBoyutDustu(e); }
}
function ucBoyutHal() {
  return { dil: durum.dil, durumlar: { ...durum.durumlar }, secili: $("#sohbet").classList.contains("acik") ? durum.ajan : null };
}
function secimiUygula() {
  const acik = $("#sohbet").classList.contains("acik");
  $$(".masa", $("#sahne")).forEach((b) => b.setAttribute("aria-pressed", String(acik && b.dataset.ajan === durum.ajan)));
  const dept = ajanBul(durum.ajan).dept;
  $$(".oda-alan", $("#sahne")).forEach((o) => o.classList.toggle("acik", acik && o.dataset.oda === dept));
  $("#ipucu").classList.toggle("gizli", acik);
  sahne3d?.guncelle(ucBoyutHal());
}
function mOdaGit(i, kaydir = true) {
  durum.mOda = i;
  $$("[data-msekme]").forEach((b) => b.setAttribute("aria-current", String(+b.dataset.msekme === i)));
  const k = $("#mOdalar");
  if (kaydir) k.scrollTo({ left: i * k.clientWidth, behavior: "smooth" });
}
function ajanAc(id) {
  durum.ajan = id;
  cekmeceKapat();
  sohbetGoster();
  sohbetBasCiz(); kimeCiz(); ilkeleriCiz(); secimiUygula();
  if (!window.matchMedia("(max-width:760px)").matches) $("#girdi").focus();
}
function sohbetGoster() { $("#sohbet").classList.add("acik"); $("#sahne").classList.add("sohbet-acik"); }
function sohbetKapat() { $("#sohbet").classList.remove("acik"); $("#sahne").classList.remove("sohbet-acik"); secimiUygula(); }
function sohbetBasCiz() {
  const a = ajanBul(durum.ajan);
  const kap = $("#sohbetBas");
  kap.style.setProperty("--renk", TEMA.dept[a.dept] || TEMA.accent);
  const say = durum.ilkeSay[a.id];
  kap.innerHTML = `<span class="kisi">${kacis(basHarf(a.ad.tr))}</span><div><h2>${kacis(ajanAd(a))}</h2><p>${kacis(a.rol[durum.dil] || a.rol.tr)}${say ? ` · ✦ ${say}` : ""}</p></div><button class="d sessiz kucuk kapat" type="button" aria-label="${kacis(t("kapat"))}">✕</button>`;
  $(".kapat", kap).onclick = sohbetKapat;
}
function cekmeceAc(id) {
  const c = $(id);
  const acik = c.classList.contains("acik");
  cekmeceKapat();
  if (!acik) { c.classList.add("acik"); $("#perde").classList.add("acik"); }
}
function cekmeceKapat() { $$(".cekmece.acik").forEach((c) => c.classList.remove("acik")); $("#perde").classList.remove("acik"); }

function projeBasCiz() {
  const p = durum.proje;
  const kap = $("#projeCubuk");
  $("#projeAdi").textContent = p?.ad || "—";
  if (!p) { kap.innerHTML = ""; return; }
  const mod = projeModu();
  const diy = diyalektikAcik();
  kap.innerHTML = `<button type="button" class="ad" title="${kacis(p.brif || p.ad)}" style="background:none;border:0;cursor:pointer;text-align:left;padding:0">${kacis(p.ad)} <small style="font-family:var(--grotesk);font-size:.62rem;color:var(--pirinc-soluk);letter-spacing:.1em;text-transform:uppercase">${kacis(turAd(p.tur))} ▾</small></button>
      <span class="anahtar" role="group" aria-label="Mod"><button type="button" data-mod="AUTEUR" aria-pressed="${mod === "AUTEUR"}">${t("auteur")}</button><button type="button" data-mod="YAYIN" aria-pressed="${mod === "YAYIN"}">${t("yayin")}</button></span>
      <span class="anahtar" role="group" title="${kacis(t("diyalektik"))}"><button type="button" data-diy="1" aria-pressed="${diy}">${t("tez")}·${t("antitez")}·${t("sentez")}</button></span>`;
  $(".ad", kap).onclick = () => cekmeceAc("#projeCekmece");
  $$("[data-mod]", kap).forEach((b) => (b.onclick = () => { durum.ayar.mod[p.id] = b.dataset.mod; ayarYaz(); projeBasCiz(); kimeCiz(); }));
  $("[data-diy]", kap).onclick = () => { durum.ayar.diyalektik[p.id] = !diyalektikAcik(); ayarYaz(); projeBasCiz(); kimeCiz(); };
}

function kimeCiz() {
  const a = ajanBul(durum.ajan);
  const diy = durum.proje && projeModu() === "AUTEUR" && diyalektikAcik() && a.id !== "philosopher_critic";
  $("#kime").innerHTML = `${kacis(t("kime"))} <b>${kacis(ajanAd(a))}</b> <span>${kacis(a.rol[durum.dil] || a.rol.tr)}</span>${diy ? ` <span>· ${kacis(t("diyalektik"))}</span>` : ""}${kucukMu() ? ` <span title="${kacis(t("yerelUyari"))}">· ${kacis(t("sYerel"))}</span>` : ""}`;
}

function mesajCiz(m) {
  const d = document.createElement("div");
  d.className = `msj ${m.rol === "kullanici" ? "kullanici" : "ajan"} ${m.evre || ""}`;
  d.dataset.id = m.id;
  if (m.rol === "kullanici") {
    d.innerHTML = `<div class="kart"><div class="kim">${kacis(t("sen"))} → ${kacis(ajanAd(ajanBul(m.hedef || "director")))}</div><div class="icerik">${md(m.metin)}</div></div>`;
    return d;
  }
  const a = ajanBul(m.ajanId);
  const evre = m.evre ? `<span class="evre">${kacis(t(m.evre))}</span>` : "";
  const kart = m.kart ? `<div class="kisit" title="${kacis(t("kisitKarti"))}">✦ ${kacis(m.kart)}</div>` : "";
  const govde = m.hata ? `<p class="hata">${kacis(t("hata"))} ${kacis(m.hata)}</p>` : md(m.metin);
  d.innerHTML = `<div class="kart"><div class="kim">${evre}<span>${kacis(ajanAd(a))}</span></div>${kart}<div class="icerik${m.akiyor ? " imlec" : ""}">${govde}</div>${m.akiyor || m.hata ? "" : altAracHtml(m)}</div>`;
  if (!m.akiyor && !m.hata) altAracBagla(d, m);
  return d;
}

function altAracHtml(m) {
  const karar = m.karar === "onay" ? `<span class="karar onay">✓ ${kacis(t("onaylandi"))}</span>` : m.karar === "red" ? `<span class="karar red">✕ ${kacis(t("reddedildi"))}</span>` : m.ilkeBekliyor ? `<span class="karar">${kacis(t("ilkeCikariliyor"))}</span>` : `<span class="karar"></span>`;
  const kararDugme = m.evre === "antitez" || m.evre === "tez" || m.karar || m.ilkeBekliyor ? "" : `<button class="d kucuk" data-k="onay">✓ ${kacis(t("onayla"))}</button><button class="d kucuk" data-k="red">✕ ${kacis(t("reddet"))}</button>`;
  return `<div class="alt-arac">${karar}${kararDugme}<button class="d kucuk sessiz" data-a="kopya">${kacis(t("kopyala"))}</button><button class="d kucuk sessiz" data-a="ses">${kacis(t("sesli"))}</button><button class="d kucuk sessiz" data-a="md">${kacis(t("md"))}</button><button class="d kucuk sessiz" data-a="fountain">${kacis(t("fountain"))}</button></div>`;
}

function altAracBagla(el, m) {
  $$("[data-k]", el).forEach((b) => (b.onclick = () => notSor(el, m, b.dataset.k)));
  $$("[data-a]", el).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.a;
    if (a === "kopya") { await navigator.clipboard?.writeText(m.metin); b.textContent = t("kopyalandi"); setTimeout(() => (b.textContent = t("kopyala")), 1500); }
    if (a === "ses") sesliOku(m.metin, b);
    if (a === "md") indir(`${dosyaAdi(durum.proje?.ad)}-${dosyaAdi(ajanBul(m.ajanId).ad.tr)}.md`, `# ${ajanBul(m.ajanId).ad[durum.dil]}\n\n${m.metin}\n`, "text/markdown");
    if (a === "fountain") indir(`${dosyaAdi(durum.proje?.ad)}.fountain`, fountainYap([m]));
  }));
}

function notSor(el, m, karar) {
  const arac = $(".alt-arac", el);
  if ($(".not-kutu", el)) return;
  const f = document.createElement("form");
  f.className = "not-kutu";
  f.innerHTML = `<input maxlength="400" placeholder="${kacis(t("notYaz"))}"><button class="d kucuk ${karar === "onay" ? "" : "dolu"}" type="submit">${kacis(karar === "onay" ? t("onayla") : t("reddet"))}</button><button class="d kucuk sessiz" type="button">${kacis(t("vazgec"))}</button>`;
  arac.append(f);
  const inp = $("input", f); inp.focus();
  $("button[type=button]", f).onclick = () => f.remove();
  f.onsubmit = (e) => { e.preventDefault(); f.remove(); kararVer(m, karar, inp.value.trim()); };
}

let sesAktif = null;
function sesliOku(metin, dugme) {
  const ss = window.speechSynthesis;
  if (!ss) return;
  if (sesAktif === dugme) { ss.cancel(); sesAktif = null; dugme.textContent = t("sesli"); return; }
  ss.cancel();
  const u = new SpeechSynthesisUtterance(metin.replace(/[#*_`>]/g, ""));
  u.lang = durum.dil === "tr" ? "tr-TR" : "en-GB";
  const ses = ss.getVoices().find((v) => v.lang?.toLowerCase().startsWith(durum.dil));
  if (ses) u.voice = ses;
  u.onend = () => { if (sesAktif === dugme) { sesAktif = null; dugme.textContent = t("sesli"); } };
  sesAktif = dugme; dugme.textContent = t("sus");
  ss.speak(u);
}

function akisCiz() {
  const kap = $("#akis");
  kap.innerHTML = "";
  if (!durum.mesajlar.length) {
    const b = document.createElement("div");
    b.className = "bos";
    b.innerHTML = `<span class="etiket">HAYAL GÜCÜ İKTİDARA</span><h2>${t("bosBaslik")}</h2><p>${kacis(t("bosMetin"))}</p>${kucukMu() ? `<p class="aciklama" style="margin-top:10px">${kacis(t("yerelUyari"))}</p>` : ""}<div class="oneri"></div>`;
    for (const o of t("oneriler")) {
      const ob = document.createElement("button"); ob.type = "button"; ob.textContent = o;
      ob.onclick = () => { $("#girdi").value = o; girdiBoyut(); $("#girdi").focus(); };
      $(".oneri", b).append(ob);
    }
    kap.append(b);
    return;
  }
  for (const m of durum.mesajlar) kap.append(mesajCiz(m));
  kap.scrollTop = kap.scrollHeight;
}

function mesajGuncelle(m) {
  const eski = $(`.msj[data-id="${m.id}"]`);
  const yeni = mesajCiz(m);
  if (eski) eski.replaceWith(yeni); else { $(".bos")?.remove(); $("#akis").append(yeni); }
  const kap = $("#akis");
  if (kap.scrollHeight - kap.scrollTop - kap.clientHeight < 240) kap.scrollTop = kap.scrollHeight;
}

async function ilkeleriYukle() {
  const hepsi = await depo.hepsi("ilkeler");
  durum.ilkeOnbellek = {};
  durum.ilkeSay = {};
  for (const i of hepsi.sort((a, b) => a.zaman - b.zaman)) {
    (durum.ilkeOnbellek[i.ajanId] ||= []).push(i);
    durum.ilkeSay[i.ajanId] = (durum.ilkeSay[i.ajanId] || 0) + 1;
  }
}

function ilkeleriCiz() {
  const kap = $("#ilkeler");
  const a = ajanBul(durum.ajan);
  const l = durum.ilkeOnbellek?.[a.id] || [];
  kap.innerHTML = `<p class="etiket" style="margin:0 0 8px">${kacis(ajanAd(a))}</p>`;
  if (!l.length) kap.innerHTML += `<p class="aciklama">${kacis(t("ilkeYok"))}</p>`;
  for (const i of [...l].reverse()) {
    const d = document.createElement("div");
    d.className = `ilke ${i.kaynak === "red" ? "red" : ""}`;
    d.innerHTML = `${kacis(i.metin)}<small>${i.kaynak === "red" ? "✕" : "✓"} ${kacis(new Date(i.zaman).toLocaleDateString(durum.dil === "tr" ? "tr-TR" : "en-GB"))}</small><button type="button" title="✕" aria-label="✕">×</button>`;
    $("button", d).onclick = async () => { await depo.sil("ilkeler", i.id); await ilkeleriYukle(); ilkeleriCiz(); sohbetBasCiz(); };
    kap.append(d);
  }
}

function motorRozetCiz() {
  const s = durum.ayar.saglayici;
  const r = $("#motorRozet");
  let ad = s ? t(SAG_AD[s]) : t("motorSec");
  if (s === "yerel" && durum.yerelDurum) {
    const y = durum.yerelDurum;
    if (y.tur === "ilerleme" && y.toplam) ad = `${t("indiriliyor")} %${Math.floor((y.yuklenen / y.toplam) * 100)}`;
    if (y.tur === "hazir") ad = `${t("sYerel")} · ${y.device === "webgpu" ? t("ekranKarti") : t("islemci")}`;
  } else if (s && s !== "yerel") {
    const model = durum.ayar.modeller?.[s] || SAGLAYICILAR[s].varsayilanModel;
    if (model) ad += ` · ${model.split("/").pop()}`;
  }
  $("#motorAd").textContent = ad;
  r.classList.toggle("hazir", Boolean(s));
  r.title = t("motorBaslik");
}

function hepsiniCiz() {
  metinleriYaz(); projeleriCiz(); sahneCiz(); projeBasCiz(); sohbetBasCiz(); kimeCiz(); akisCiz(); ilkeleriCiz(); motorRozetCiz();
}

// ------------------------------------------------------------------ projeler
async function projeleriYukle() {
  durum.projeler = (await depo.hepsi("projeler")).sort((a, b) => b.zaman - a.zaman);
}
async function projeAc(id) {
  durum.proje = durum.projeler.find((p) => p.id === id) || durum.projeler[0] || null;
  durum.mesajlar = durum.proje ? await depo.projeMesajlari(durum.proje.id) : [];
  localStorage.setItem("studyo.tarayici.sonProje", durum.proje?.id || "");
  projeleriCiz(); projeBasCiz(); kimeCiz(); akisCiz();
}
async function projeOlustur(ad, brif, tur) {
  const p = { id: depo.yeniId(), ad, brif, tur, zaman: Date.now() };
  await depo.koy("projeler", p);
  await projeleriYukle();
  await projeAc(p.id);
  return p;
}

// ------------------------------------------------------------------ üretim
async function uret(ajan, mesajlar, kayit, { enCok, sistemEk } = {}) {
  const kisa = kucukMu();
  let sistem = sistemKur(ajan, { kisa });
  if (sistemEk) sistem += `\n\n${sistemEk}`;
  kayit.metin = ""; kayit.akiyor = true; mesajGuncelle(kayit);
  ajanDurum(ajan.id, "thinking");
  let son = 0;
  try {
    for await (const p of akis(durum.ayar, { sistem, mesajlar, enCok: enCok || (kisa ? 600 : 1800), sinyal: durum.iptal.signal })) {
      kayit.metin += p;
      if (durum.durumlar[ajan.id] !== "working") ajanDurum(ajan.id, "working");
      const simdi = performance.now();
      if (simdi - son > 60) { mesajGuncelle(kayit); son = simdi; }
    }
  } catch (e) {
    if (e.name !== "AbortError") {
      kayit.hata = e.message === "anahtar-yok" ? t("anahtarYok") : e.message === "model-yok" ? t("modelYok") : e.message;
      if (/Failed to fetch|NetworkError|Load failed/i.test(kayit.hata) && durum.ayar.saglayici === "ollama") kayit.hata += ` · ${t("ollamaNot")} OLLAMA_ORIGINS=${location.origin} ollama serve`;
    }
  }
  kayit.metin = kayit.metin.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!kayit.metin && !kayit.hata && durum.iptal.signal.aborted) kayit.hata = "—";
  kayit.akiyor = false;
  ajanDurum(ajan.id, "idle");
  await depo.koy("mesajlar", { ...kayit, akiyor: undefined });
  mesajGuncelle(kayit);
  return kayit;
}

function ajanDurum(id, d) {
  if (d === "idle") delete durum.durumlar[id]; else durum.durumlar[id] = d;
  durumlariUygula($("#sahne"), durum.durumlar, durum.dil);
  sahne3d?.guncelle(ucBoyutHal());
}

function kartSec(ajan) {
  const alanlar = { writers: ["edebiyat", "film"], visuals: ["film", "gorsel", "görsel"], magazine: ["edebiyat", "dergi", "yayin"], audio_post: ["ses", "muzik", "müzik", "film"] }[ajan.dept] || [];
  const uygun = VERI.kartlar.filter((k) => k.alan === "hepsi" || alanlar.includes(k.alan));
  const l = uygun.length ? uygun : VERI.kartlar;
  return l[Math.floor(Math.random() * l.length)].kart;
}

async function gonder(metin) {
  if (durum.calisiyor || !metin.trim()) return;
  if (!durum.ayar.saglayici) { $("#girdi").value = metin; girdiBoyut(); motorPenceresi(true); return; }
  if (!durum.proje) await projeOlustur(t("ornekProje"), t("ornekBrif"), "serbest");
  const ajan = ajanBul(durum.ajan);
  const kullanici = { id: depo.yeniId(), projeId: durum.proje.id, rol: "kullanici", hedef: ajan.id, metin: metin.trim(), zaman: Date.now() };
  const gecmisListe = gecmis(kucukMu() ? 4 : 14);
  durum.mesajlar.push(kullanici);
  await depo.koy("mesajlar", kullanici);
  mesajGuncelle(kullanici);
  calisiyor(true);
  try {
    const sorgu = [...gecmisListe, { role: "user", content: kullanici.metin }];
    const diy = projeModu() === "AUTEUR" && diyalektikAcik() && ajan.id !== "philosopher_critic";
    const yeni = (ek) => { const k = { id: depo.yeniId(), projeId: durum.proje.id, rol: "ajan", ajanId: ajan.id, zaman: Date.now(), ...ek }; durum.mesajlar.push(k); return k; };
    if (!diy) { await uret(ajan, sorgu, yeni({})); return; }
    const tez = await uret(ajan, sorgu, yeni({ evre: "tez" }));
    if (tez.hata || durum.iptal.signal.aborted) return;
    const elestirmen = ajanBul("philosopher_critic");
    const kart = kartSec(ajan);
    const anti = await uret(elestirmen, [{ role: "user", content: t("antitezIstem")(kart, tez.metin) }], yeni({ ajanId: elestirmen.id, evre: "antitez", kart }), { enCok: kucukMu() ? 350 : 900 });
    if (anti.hata || durum.iptal.signal.aborted) return;
    await uret(ajan, [...sorgu, { role: "assistant", content: tez.metin }, { role: "user", content: t("sentezIstem")(anti.metin) }], yeni({ evre: "sentez" }));
  } finally {
    calisiyor(false);
  }
}

function calisiyor(v) {
  durum.calisiyor = v;
  durum.iptal = v ? new AbortController() : null;
  $("#gonder").classList.toggle("gizli", v);
  $("#durdur").classList.toggle("gizli", !v);
  $("#girdi").disabled = v;
  if (!v) $("#girdi").focus();
}

async function kararVer(m, karar, not) {
  m.ilkeBekliyor = true; mesajGuncelle(m);
  const ajan = ajanBul(m.ajanId);
  let ilke = "";
  try {
    const ctl = new AbortController();
    const sure = setTimeout(() => ctl.abort(), 120000);
    for await (const p of akis(durum.ayar, { sistem: `${ajan.ad.tr}: ${ajan.rol.tr}. ${t("dilTalimat")}`, mesajlar: [{ role: "user", content: t("ilkeIstem")(karar, not, m.metin) }], enCok: 160, sinyal: ctl.signal })) ilke += p;
    clearTimeout(sure);
  } catch { /* model yoksa nota düş */ }
  ilke = ilke.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^["'“”\s-]+|["'“”\s]+$/g, "").split("\n").find((s) => s.trim()) || "";
  if (!ilke) ilke = not ? (durum.dil === "tr" ? `Kurucu ${karar === "onay" ? "beğendi" : "reddetti"}: ${not}` : `The founder ${karar === "onay" ? "liked" : "rejected"}: ${not}`) : "";
  if (ilke) await depo.koy("ilkeler", { id: depo.yeniId(), ajanId: ajan.id, metin: ilke.slice(0, 400), kaynak: karar, not, mesajId: m.id, zaman: Date.now() });
  m.karar = karar; m.ilkeBekliyor = false; m.not = not;
  await depo.koy("mesajlar", { ...m });
  mesajGuncelle(m);
  await ilkeleriYukle(); ilkeleriCiz(); sohbetBasCiz();
}

// ------------------------------------------------------------------ dışa aktarma
function fountainYap(liste) {
  const p = durum.proje;
  const bas = `Title: ${p?.ad || "Stüdyo OS"}\nCredit: Written with Stüdyo OS\nDraft date: ${new Date().toLocaleDateString(durum.dil === "tr" ? "tr-TR" : "en-GB")}\n\n`;
  return bas + liste.map((m) => m.metin.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/^#+\s*/gm, "")).join("\n\n===\n\n") + "\n";
}
function projeMarkdown() {
  const p = durum.proje;
  const satirlar = [`# ${p.ad}`, "", p.brif ? `> ${p.brif}` : "", "", `*Stüdyo OS · ${new Date().toISOString().slice(0, 10)} · ${projeModu()}*`, ""];
  for (const m of durum.mesajlar) {
    if (m.hata) continue;
    if (m.rol === "kullanici") satirlar.push(`## ${t("sen")}`, "", m.metin, "");
    else {
      satirlar.push(`## ${ajanBul(m.ajanId).ad[durum.dil]}${m.evre ? ` · ${t(m.evre)}` : ""}`, "");
      if (m.kart) satirlar.push(`> ✦ ${m.kart}`, "");
      satirlar.push(m.metin, "");
      if (m.karar) satirlar.push(`*${m.karar === "onay" ? t("onaylandi") : t("reddedildi")}${m.not ? `: ${m.not}` : ""}*`, "");
    }
  }
  return satirlar.join("\n");
}

// ------------------------------------------------------------------ motor penceresi
function motorPenceresi(ilk = false) {
  const pen = $("#motorPen");
  const ic = $("#motorIc");
  const a = durum.ayar;
  let secili = a.saglayici || "yerel";
  const ciz = () => {
    const sd = SAGLAYICILAR[secili];
    const model = a.modeller[secili] ?? sd.varsayilanModel ?? "";
    ic.innerHTML = `
      ${ilk ? `<p class="etiket">${kacis(t("hosgeldin"))}</p><p style="margin:6px 0 14px;color:var(--keten-2)">${kacis(t("hosMetin"))}</p>` : ""}
      <div class="secenekler" role="radiogroup">${Object.keys(SAGLAYICILAR).map((k) => `
        <label class="secenek"><input type="radio" name="sag" value="${k}" ${k === secili ? "checked" : ""}><em class="${SAGLAYICILAR[k].ucretsiz === false ? "ucretli" : ""}">${SAGLAYICILAR[k].ucretsiz === false ? kacis(t("ucretli")) : SAGLAYICILAR[k].ucretsiz ? kacis(t("ucretsiz")) : ""}</em><b>${kacis(t(SAG_AD[k]))}</b><span>${kacis(t(SAG_AD[k] + "A"))}</span></label>`).join("")}
      </div>
      <div id="sagAyar">
        ${secili === "yerel" ? `<div class="kutu-not">${kacis(t("yerelNot"))}</div>
          <label class="alan"><span>${kacis(t("model"))}</span><select id="fModel">${sd.modeller.map((m) => `<option value="${m.id}" ${m.id === model ? "selected" : ""}>${m.id.split("/").pop()} · ${m.boyut}</option>`).join("")}</select></label>
          <div id="yerelIlerleme"></div>` : ""}
        ${secili === "ollama" ? `<div class="kutu-not">${kacis(t("ollamaNot"))}<br><code>OLLAMA_ORIGINS=${kacis(location.origin)} ollama serve</code></div>` : ""}
        ${sd.taban && secili !== "openrouter" && secili !== "hf" ? `<label class="alan"><span>${kacis(t("taban"))}</span><input id="fTaban" value="${kacis(a.tabanlar[secili] || sd.taban)}" spellcheck="false"></label>` : ""}
        ${sd.anahtar ? `<label class="alan"><span>${kacis(t("anahtar"))}${sd.anahtarAdresi ? ` · <a href="${sd.anahtarAdresi}" target="_blank" rel="noopener">${kacis(t("anahtarAl"))}</a>` : ""}</span><input id="fAnahtar" type="password" autocomplete="off" spellcheck="false" value="${kacis(a.anahtarlar[secili] || "")}"><small>${kacis(t("anahtarNot"))}</small></label>` : ""}
        ${sd.ucretsiz === false ? `<div class="kutu-not" style="border-color:rgba(216,67,43,.5)">${kacis(t("ucretNot"))}</div>` : ""}
        ${secili !== "yerel" ? `<label class="alan"><span>${kacis(t("model"))}</span><div class="satir"><input id="fModel" list="modelListe" value="${kacis(model)}" spellcheck="false" style="flex:1"><button class="d kucuk" type="button" id="fGetir">${kacis(t("modelleriGetir"))}</button></div><datalist id="modelListe"></datalist><small id="fGetirDurum"></small></label>` : ""}
        ${sd.anahtar ? `<label class="satir" style="font-size:.86rem;color:var(--keten-2);margin-bottom:12px"><input type="checkbox" id="fHatirla" ${a.hatirla ? "checked" : ""}> ${kacis(t("hatirla"))}</label>` : ""}
      </div>
      <div class="satir" style="justify-content:space-between;margin-top:8px"><span id="fDeneme" style="font-size:.86rem;color:var(--keten-2)"></span><span class="satir"><button class="d" type="button" id="fDene">${kacis(t("dene"))}</button><button class="d dolu" type="button" id="fKaydet">${kacis(t("kaydetKapat"))}</button></span></div>`;
    $$("input[name=sag]", ic).forEach((r) => (r.onchange = () => { oku(); secili = r.value; ciz(); }));
    $("#fGetir", ic)?.addEventListener("click", async () => {
      oku();
      const dd = $("#fGetirDurum", ic); dd.textContent = "…";
      try {
        const l = await modelleriGetir(a, secili);
        $("#modelListe", ic).innerHTML = l.slice(0, 400).map((x) => `<option value="${kacis(x)}">`).join("");
        dd.textContent = `${l.length} model`;
        if (!$("#fModel", ic).value && l[0]) $("#fModel", ic).value = l[0];
      } catch (e) { dd.textContent = `${t("hata")} ${e.message}`; }
    });
    $("#fDene", ic).onclick = async () => {
      oku();
      const yaz = $("#fDeneme", ic);
      yaz.textContent = t("deneniyor");
      const eski = a.saglayici; a.saglayici = secili;
      let cevap = "";
      try {
        const ctl = new AbortController(); setTimeout(() => ctl.abort(), secili === "yerel" ? 900000 : 60000);
        for await (const p of akis(a, { sistem: "", mesajlar: [{ role: "user", content: durum.dil === "tr" ? "Tek kısa cümleyle merhaba de." : "Say hello in one short sentence." }], enCok: 40, sinyal: ctl.signal })) { cevap += p; yaz.textContent = `${t("denendi")} ${cevap.slice(0, 120)}`; }
        yaz.textContent = `✓ ${t("denendi")} ${cevap.trim().slice(0, 120)}`;
      } catch (e) {
        let msj = e.message === "anahtar-yok" ? t("anahtarYok") : e.message === "model-yok" ? t("modelYok") : e.message;
        if (secili === "ollama" && /fetch|Network|Load failed/i.test(msj)) msj += ` · ${t("ollamaNot")} OLLAMA_ORIGINS=${location.origin} ollama serve`;
        yaz.textContent = `✕ ${msj}`;
      } finally { a.saglayici = eski; }
    };
    $("#fKaydet", ic).onclick = () => {
      oku(); a.saglayici = secili; ayarYaz(); pen.close(); motorRozetCiz(); kimeCiz(); projeBasCiz();
      if (!durum.mesajlar.length) akisCiz();
      $("#girdi").focus();
    };
    yerelIlerlemeCiz();
  };
  const oku = () => {
    const m = $("#fModel", ic); if (m) a.modeller[secili] = m.value.trim();
    const k = $("#fAnahtar", ic); if (k) a.anahtarlar[secili] = k.value.trim();
    const tb = $("#fTaban", ic); if (tb) a.tabanlar[secili] = tb.value.trim();
    const h = $("#fHatirla", ic); if (h) a.hatirla = h.checked;
  };
  ciz();
  if (!pen.open) pen.showModal();
}

function yerelIlerlemeCiz() {
  const kap = $("#yerelIlerleme");
  const y = durum.yerelDurum;
  if (!kap || !y) return;
  if (y.tur === "ilerleme" && y.toplam) kap.innerHTML = `<small>${kacis(t("indiriliyor"))} · ${(y.yuklenen / 1e6).toFixed(0)} / ${(y.toplam / 1e6).toFixed(0)} MB</small><div class="cubuk"><i style="width:${Math.floor((y.yuklenen / y.toplam) * 100)}%"></i></div>`;
  if (y.tur === "hazir") kap.innerHTML = `<small>✓ ${kacis(t("hazir"))} · ${y.device === "webgpu" ? t("ekranKarti") : t("islemci")}</small>`;
}

// ------------------------------------------------------------------ olaylar
function girdiBoyut() {
  const g = $("#girdi");
  g.style.height = "auto";
  g.style.height = Math.min(g.scrollHeight, 220) + "px";
}

function baglaOlaylar() {
  $("#yazForm").onsubmit = (e) => { e.preventDefault(); const g = $("#girdi"); const v = g.value; g.value = ""; girdiBoyut(); gonder(v); };
  $("#girdi").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#yazForm").requestSubmit(); } });
  $("#girdi").addEventListener("input", girdiBoyut);
  $("#durdur").onclick = () => durum.iptal?.abort();
  $("#motorRozet").onclick = () => motorPenceresi();
  $$("dialog [data-kapat]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
  $$(".dil button").forEach((b) => (b.onclick = () => {
    durum.dil = b.dataset.dil;
    localStorage.setItem("studyo_dil", durum.dil);
    const u = new URL(location.href); u.searchParams.set("lang", durum.dil); history.replaceState(null, "", u);
    hepsiniCiz();
  }));
  $("#projeSec").onclick = () => cekmeceAc("#projeCekmece");
  $("#hafizaAc").onclick = () => cekmeceAc("#hafizaCekmece");
  $("#perde").onclick = cekmeceKapat;
  $$("[data-cekmece-kapat]").forEach((b) => (b.onclick = cekmeceKapat));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) { if ($(".cekmece.acik")) cekmeceKapat(); else sohbetKapat(); } });
  let kaymaZam = null;
  $("#mOdalar").addEventListener("scroll", () => { clearTimeout(kaymaZam); kaymaZam = setTimeout(() => { const k = $("#mOdalar"); const i = Math.round(k.scrollLeft / k.clientWidth); if (i !== durum.mOda) mOdaGit(i, false); }, 140); });
  $$("[data-gorunum-sec]").forEach((b) => (b.onclick = () => {
    try { localStorage.setItem(GORUNUM_ANAHTAR, b.dataset.gorunumSec); } catch {}
    gorunumUygula();
  }));
  masaustu.addEventListener("change", gorunumUygula);
  let boyutZam = null;
  // Pencere kadar sohbetin açılıp kapanması da sahnenin genişliğini değiştirir
  new ResizeObserver(() => { clearTimeout(boyutZam); boyutZam = setTimeout(atmosferiCiz, 200); }).observe($("#sahne"));

  $("#manifestoAc").onclick = () => { $("#manifestoMetin").innerHTML = md(VERI.manifesto[durum.dil] || VERI.manifesto.tr); $("#manifestoPen").showModal(); };
  $("#yeniProje").onclick = () => { $("#projeForm").reset(); $("#projePen").showModal(); $("#projeForm [name=ad]").focus(); };
  $("#projeForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    $("#projePen").close();
    await projeOlustur(String(f.get("ad")).trim(), String(f.get("brif") || "").trim(), String(f.get("tur")));
    cekmeceKapat();
    $("#girdi").focus();
  };
  $("#mdIndir").onclick = () => { if (durum.proje) indir(`${dosyaAdi(durum.proje.ad)}.md`, projeMarkdown(), "text/markdown"); };
  $("#fountainIndir").onclick = () => {
    if (!durum.proje) return;
    const yazarlar = new Set(VERI.ajanlar.filter((a) => a.dept === "writers").map((a) => a.id));
    const l = durum.mesajlar.filter((m) => m.rol === "ajan" && !m.hata && yazarlar.has(m.ajanId) && m.evre !== "tez");
    if (!l.length) { alert(t("fountainYok")); return; }
    indir(`${dosyaAdi(durum.proje.ad)}.fountain`, fountainYap(l));
  };
  $("#yedekIndir").onclick = async () => indir(`studyo-os-atolye-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await depo.disaAktar(), null, 1), "application/json");
  $("#yedekYukle").onchange = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try { await depo.iceAktar(JSON.parse(await f.text())); await projeleriYukle(); await ilkeleriYukle(); await projeAc(durum.proje?.id); hepsiniCiz(); alert(t("yedekTamam")); }
    catch { alert(t("yedekHata")); }
    e.target.value = "";
  };
  $("#projeSil").onclick = async () => {
    if (!durum.proje || !confirm(t("projeSilOnay"))) return;
    await depo.projeyiSil(durum.proje.id);
    await projeleriYukle(); await projeAc(durum.projeler[0]?.id);
  };
  yerelDurumDinle((m) => { durum.yerelDurum = m; motorRozetCiz(); yerelIlerlemeCiz(); });
  window.addEventListener("pagehide", () => yerelDurdur());
}

// ------------------------------------------------------------------ başlat
(async function basla() {
  baglaOlaylar();
  // Geniş ekranda Baş Yönetmen'in sohbeti asıl uygulamadaki gibi sahnenin yanında açık karşılar
  if (window.matchMedia("(min-width:1000px)").matches) sohbetGoster();
  metinleriYaz();
  gorunumUygula();
  try {
    await depo.kaliciIste();
    await projeleriYukle();
    await ilkeleriYukle();
    if (!durum.projeler.length) await projeOlustur(t("ornekProje"), t("ornekBrif"), "serbest");
    else await projeAc(localStorage.getItem("studyo.tarayici.sonProje") || durum.projeler[0].id);
  } catch (e) {
    $("#akis").innerHTML = `<p class="hata" style="padding:20px">${kacis(t("hata"))} ${kacis(e.message)} (IndexedDB)</p>`;
  }
  hepsiniCiz();
  // Motor penceresi ilk mesajda açılır (gonder); ziyaretçi önce atölyeyi görür.
})();
