# MODEL_STACK_2026.md — Aralık 2026 Hibrit Model, Açık Kaynak ve Maliyet Stratejisi

## Altın Kural: %80 Ücretsiz / Açık Kaynak — %20 Kullandığın Kadar Öde (Hero Sahneler)
Aylık sabit çoklu abonelikler yerine; günlük üretimin tamamı yerel açık kaynak modellerle (ComfyUI + ACE-Step + FFmpeg + HyperFrames), sadece final/hero sahneler ise **fal.ai / Replicate / OpenRouter** üzerinden kullandığın kadar öde API'leriyle çalıştırılır.

---

## 1. Metin, Senaryo, Felsefe ve Orkestrasyon (LLM Katmanı)
| Katman (`model_tier`) | Kullanım Alanı | Önerilen Modeller (OpenRouter / Doğrudan) | Ücretsiz / Yerel Alternatif |
| :--- | :--- | :--- | :--- |
| `tier_auteur` (En Derin) | Baş Yönetmen, Baş Senarist, Felsefe & Eleştiri Danışmanı, Diyalog Doktoru | Claude Sonnet/Opus, Gemini Pro, GPT | DeepSeek / Qwen3 (Ollama yerel veya ücretsiz kotası) |
| `tier_balanced` (Dengeli) | Sanat Yönetmeni, DOP, Dergi Editörü, Yapımcı (Gatekeeper) | Gemini Flash / Pro, Claude Sonnet | Qwen3 / Llama 4 (Ollama) |
| `tier_fast` (Hızlı & Ucuz) | Devamlılık Kontrolü, Araştırma Özetleme, 1. Yönetmen Yrd., Dosyalama | Gemini Flash, GPT-4o-mini, DeepSeek | Yerel Ollama (8B-14B modeller) |

---

## 2. Video ve Animasyon Modelleri
### Ücretsiz / Açık Kaynak (Varsayılan — ComfyUI Üzerinden)
- **LTX-2.5 (Lightricks — 22B):** Görüntü ile **senkronize ses (diyalog, ortam, efekt)** ve tek seferde **çoklu plan (multi-shot)** üretir. Yıllık geliri $10M altındaki stüdyolar için ücretsiz (LTX-2.x Community License). *Donanım:* 32GB+ VRAM (düşük kartta FP8 veya saniyesi ~$0.09 API).
- **Wan 2.2 (Alibaba — 14B MoE / 5B):** **Apache 2.0** (tam ticari özgürlük). Sinematik kamera hareketi ve fizik tutarlılığında en güvenilir açık kaynak model. 5B sürümü 24GB VRAM'de 720p çalışır.
- **HunyuanVideo 1.5 (Tencent — 8.3B):** Offload ile **14GB VRAM**'de çalışabilir. *(Uyarı: AB/İngiltere/Güney Kore bölgesel lisans kısıtını ticari projelerde kontrol et).*

### Ücretli / API Zirvesi (Sadece Hero Sahneler — Onay Gerektirir)
- **Dreamina Seedance 2.5 & MiniMax H3:** Sesli T2V/I2V kör testlerinde en üst sıralarda.
- **Veo 3 / 3.1 (Google):** Doğal mekan, ışık ve fotogerçekçilik lideri.
- **Sora 2 (OpenAI):** Sürreal, soyut ve stilize sanatsal animasyonlar.
- **Kling 3.0 (Pro / Omni):** Hızlı ve ekonomik kısa format (Reels/TikTok) üretimi.
- **Runway Gen-4:** Mevcut çekimi düzenleme, inpainting ve post-prodüksiyon.

---

## 3. Görsel, Konsept Sanat, Dergi & Tipografi
### Ücretsiz / Açık Kaynak (Varsayılan)
- **FLUX.2 Dev & FLUX.2 [klein] (4B/9B):** Sinematik kompozisyon ve konsept sanatta lider. `klein` sürümleri **Apache 2.0** lisanslıdır ve **8GB VRAM**'de saniyeler içinde çalışır.
- **HiDream-O1-Image (8B):** **MIT Lisansı** (tam ticari özgürlük), doğal 2K çözünürlük, güçlü ışıklandırma.
- **Qwen-Image 2512:** **Apache 2.0** (ticari kullanıma uygun). *(Dikkat: `Qwen-Image 2.1` ticari olmayan/non-commercial lisanslıdır, sadece kişisel denemelerde kullan).*

### Ücretli / API (Özel İhtiyaçlar İçin)
- **Midjourney v7:** Auteur estetik, moodboard, dergi kapağı ilhamı.
- **Ideogram 3 / 4:** Dergi kapağı, afiş ve hatasız Türkçe/İngilizce tipografi.
- **GPT Image 2.5 / Nano Banana 2:** Mevcut sahneyi bozmadan hassas düzenleme ve devamlılık.
- **Recraft:** Dergi ve yayın için temiz **SVG (vektör)** illüstrasyon setleri.

---

## 4. Müzik, Seslendirme (TTS) ve Ses Tasarımı
### Ücretsiz / Açık Kaynak (Varsayılan)
- **ACE-Step 1.5 (MIT Lisansı):** Stüdyonun ana müzik motoru. 4GB–12GB VRAM ile 10 dakikaya kadar tam şarkı, 50+ dilde vokal, kanal ayırma (stem separation), yeniden boyama (repaint) ve **kendi müzik tarzın için LoRA eğitimi**.
- **Chatterbox (MIT) & Qwen3-TTS (Apache 2.0):** 3 saniyelik sesle sıfır-atış ses klonlama ve metinden karakter sesi tasarlama (VoiceDesign).
- **Pocket TTS / Phonon (MIT/Apache):** GPU olmadan doğrudan işlemcide (CPU) çalışan ultra hafif seslendirme (Düşük Donanım Modu için ideal).

### Ücretli / API
- **ElevenLabs:** Türkçe tiyatral tonlama, fısıltı, ironi ve yüksek oyunculuk gerektiren ana karakter dublajları.

---

## 5. Entegre Edilecek Açık Kaynak GitHub Repoları & Ajan Skilleri
- **Prodüksiyon & Skill Paketleri:** `OpenMontage` (12 hat, 700+ ajan skilli), `Generative-Media-Skills`, `shuohao-skills`, `drama-skills`, `motion-design-skill` (MIT).
- **Kurgu & Hareketli Grafik:** `HyperFrames` (Apache 2.0 — HTML/CSS/JS tabanlı profesyonel animasyon/tipografi render motoru), `FFmpeg`, `faster-whisper` (MIT — kelime bazlı altyazı), `video-use`, `buttercut`.
- **3D & Pipeline:** `ComfyUI` (GPL-3.0), `Blender`, `ViMax`, `Toonflow`, `ArcReel`.

---

## 6. Düşük Donanım Modu (Halk / Köy Bilgisayarı Profili)
Eğer kullanıcının bilgisayarında güçlü GPU yoksa (veya 8GB altı VRAM varsa):
1. Arayüz otomatik olarak **2D Hafif Mod**a geçebilir.
2. Metin için ücretsiz/düşük maliyetli API veya hafif yerel modeller kullanılır.
3. Görsel için `FLUX.2 [klein] 4B` veya ücretsiz bulut kotaları; ses için CPU tabanlı `Pocket TTS`; animasyon için **Kod Sahnesi** (ajanın yazdığı HTML/Three.js sahne, başsız Chrome + FFmpeg; GPU gerektirmez, bkz. ARCHITECTURE.md §8) devreye girer. Jenerik, harita/iz, nesne-ışık ve tipografi sahneleri bu yolla ücretsiz ve tekrarlanabilir üretilir; yüz oyunculuğu gereken sahneler üretken video modellerinde kalır.
