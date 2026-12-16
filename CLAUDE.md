# CLAUDE.md — Stüdyo OS İnşa Talimatnamesi

Bu klasör, **Stüdyo OS** (Taşınabilir, Açık Kaynak, Çoklu Ajanlı Bağımsız Film, Animasyon ve Kültür-Sanat Yayın Stüdyosu) projesinin tam mimari planını ve yapılandırma dosyalarını içerir.

## 1. Proje Vizyonu ve Temel İlkeler
- **Amaç:** 1-2 kişinin yönetebileceği, arkasında dev bir bağımsız sinema, animasyon ve kültür/dergi yayın evi gücü barındıran, entelektüel derinliğe ve estetik tutarlılığa sahip bir yaratıcı işletim sistemi.
- **Taşınabilirlik (USB / Local-First):** Tüm proje, veritabanı (`SQLite`), vektör hafıza ve ayarlar **tek bir klasör** içinde yaşar. Harici Docker veya ağır sunucu kurulumu zorunlu değildir. Kullanıcı klasörü bir USB belleğe atıp başka bir bilgisayara taktığında `baslat.bat` / `baslat.sh` ile `localhost:3333` üzerinden anında çalışmalıdır.
- **Özgür Yazılım & Düşük Donanım Dostu (GNU AGPLv3 + Çıktı İstisnası):** İleride tüm dünyaya (özellikle ekipmanı olmayan genç sanatçılara) açık kaynak olarak sunulacaktır. Kod temiz, modüler, ticari kilitsiz; üretilen eserlerin tüm hakları yaratıcıya aittir (bkz. LICENSE-EXCEPTION.md) ve **Düşük Donanım Modu (Hafif Mod)** destekli olmalıdır.
- **İki Üretim Modu:**
  1. `AUTEUR` (Derinlik Modu): Ana animasyon/film ve büyük dosya konuları için derin alt metin, sembolizm ve sınırsız yaratıcı araştırma.
  2. `YAYIN` (Ritim Modu): Güncel toplumsal meseleler, Instagram/TikTok kısa filmleri ve haftalık dergi içerikleri için keskin, vurucu ve maksimum 2 revizyonla kilitlenen hızlı akış.
- **Detaycılık Dengesi (Yapımcı / Gatekeeper Kuralı):** Kullanıcı aynı sahne veya içerik üzerinde 3. revizyona girdiğinde **Yapımcı (Gatekeeper)** ajanı nazikçe devreye girer, zaman/enerji uyarısı yapar ve "Kilitleyip Geç" veya "Derinleşmeye Devam Et" seçeneği sunar.

---

## 2. Teknoloji Yığını (Kesin Seçimler)
- **Framework:** Next.js 15+ (App Router) + TypeScript + Tailwind CSS
- **3D/Görsel Ofis Arayüzü:** React Three Fiber (`@react-three/fiber`, `@react-three/drei`) ile izometrik 3D sanal stüdyo + **Düşük Donanım / 2D Modu** geçiş anahtarı (GPU'su zayıf bilgisayarlar için hafif SVG/Canvas 2D görünüm).
- **Gerçek Zamanlı İletişim:** Server-Sent Events (SSE) veya Socket.io (ajanların canlı durumları: `idle`, `thinking`, `working`, `waiting_approval`, `done`).
- **Veritabanı:** `better-sqlite3` + Drizzle ORM (tek dosya: `./data/studyo.db`).
- **Vektör Hafıza (RAG):** Yerel dosya tabanlı vektör deposu (`LanceDB` veya `sqlite-vec`) — `./data/memory/`.
- **LLM & Model Yönlendirme:** Vercel AI SDK (`ai`) + OpenRouter / LiteLLM uyumlu sağlayıcı katmanı (Anthropic, Google Gemini, OpenAI, DeepSeek, Ollama yerel modeller).
- **MCP İstemci & Sunucu:** `@modelcontextprotocol/sdk` kullanılarak hem dış MCP sunucularına bağlanma (`mcp-config.json`) hem de Stüdyo OS'u dışarıya MCP sunucusu olarak açma.

---

## 3. Adım Adım İnşa Planı (Fazlar)
Lütfen projeyi aşağıdaki sırayla, her fazı çalışır ve test edilmiş halde teslim ederek inşa et:

### Faz 1: Çekirdek Altyapı ve Veritabanı
1. Next.js + TypeScript + Tailwind projesini port `3333` üzerinde çalışacak şekilde kur.
2. `./data/studyo.db` için SQLite şemasını oluştur (`workspaces`, `projects`, `agents`, `tasks`, `messages`, `approvals`, `taste_feedback`, `memory_docs`, `showcase_exports`).
   - *Not:* `workspaces` tablosu en baştan çoklu kullanıcı/ekip ve misafir sanatçı rollerini (`owner`, `collaborator`, `guest`) destekleyecek şekilde kurulsun (ilk gün tek kullanıcı aktif olacak).
3. `agents.json`, `mcp-config.json` ve `manifesto.md` dosyalarını başlangıçta otomatik okuyan seed/loader yapısını yaz.

### Faz 2: Sanal Stüdyo Arayüzü (UI)
1. **Sol / Ana Alan:** Departman odalarına bölünmüş izometrik 3D Stüdyo sahnesi (Üst Kat: Yaratıcı Konsey; Odalar: Senaryo, Animasyon/Görsel, Kültür Dergisi, Müzik/Ses, Yapım). Üst köşede `3D / 2D Hafif Mod` geçiş butonu olsun.
2. **Üst Bar:** Proje seçici, `Auteur / Yayın` mod anahtarı, ve kritik işler için **Onay Merkezi (Approvals)** bildirimi.
3. **Sağ Panel:** Canlı Sohbet Akışı. Varsayılan muhatap **Baş Yönetmen**; kullanıcı `@ajan_adi` ile veya odadaki masaya tıklayarak herhangi bir ajanla doğrudan konuşabilmeli.
4. **Ajan Stüdyosu (No-Code Panel):** Yüzlerce ajanı kolayca ekleme, sistem promptu/model/MCP aracı seçme, PDF/Markdown belge sürükleyip eğitme ekranı.

### Faz 3: Orkestrasyon, Onay ve Öğrenen Hafıza (Taste Engine)
1. **Orkestratör:** Baş Yönetmen'in görevi alt görevlere bölüp ilgili departman ajanlarını paralel tetiklemesi.
2. **Human-in-the-Loop Onay & Zevk Motoru:**
   - Kullanıcı bir çıktıyı **Onayladığında** veya **Reddedip/Revize İstediğinde**, bu tercih otomatik olarak `taste_feedback` tablosuna ve `./data/dataset/` klasörüne JSONL (DPO / LoRA eğitimine hazır `chosen` / `rejected` çiftleri) olarak kaydedilsin.
   - Metin geri bildirimleri otomatik özetlenip `lessons_learned.md` dosyasına eklensin; tüm ajanlar sonraki görevlerde bu dersleri ve `manifesto.md` dosyasını bağlam olarak okusun.
3. **Gatekeeper (Yapımcı) Kuralı:** Aynı görevde revizyon sayısı >= 3 olduğunda Yapımcı Ajanı otomatik sohbete girip karar önerisi sunsun.

### Faz 4: MCP Bağlantıları ve Medya Hattı
1. `mcp-config.json` okuyucusunu ve MCP Client yöneticisini kur.
2. Her ajanın sadece kendi `allowed_mcps` listesindeki araçları çağırabilmesini sağla.
3. `MODEL_STACK_2026.md` kurallarına göre maliyet optimizasyonu (Varsayılan: Ücretsiz/Yerel ComfyUI + ACE-Step + FFmpeg; Hero sahneler için onaylı API: fal.ai / OpenRouter).
4. **Vitrin (Showcase) Dışa Aktarma:** Tamamlanan bir film/sahne/dergi sayısını "Kamera Arkası Günlüğü" ile birlikte temiz bir klasör/JSON paketi olarak dışa aktarma butonu ekle.

---

## 4. Kodlama Standartları
- Arayüzün ana dili **Türkçe**dir; İngilizce de desteklenir. Arayüz metinleri koda gömülmez: `locales/tr.json` (kaynak) ve `locales/en.json` içinde anahtar olarak tutulur ve `next-intl` (`useTranslations`) ile okunur. Yeni ekran yazarken iki dosyaya da anahtar ekle.
- Hiçbir API anahtarı koda gömülmemelidir; tüm anahtarlar `.env.local` (ve arayüzdeki Ayarlar ekranı) üzerinden yönetilir.
- Hata mesajları kullanıcı dostu olmalı; bir MCP sunucusu veya yerel GPU/ComfyUI kapalıysa sistem çökmemeli, kullanıcıya "Hafif Mod / Bulut API ile devam et" seçeneği sunmalıdır.
