<p align="center"><img src="public/marka/studyo-os-logo.png" alt="Stüdyo OS · Hayal gücü iktidara" width="320"></p>
<p align="center"><a href="https://studyo-os.org"><b>studyo-os.org</b></a></p>

# Stüdyo OS

**Yerinden edilmiş ve bağımsız yaratıcılar için taşınabilir, yerel öncelikli, çoklu ajanlı film, animasyon ve kültür-sanat yayın stüdyosu.**

> **Başyaratıcılar:** Esat Kaya & Ahmet Argiş · [studyo-os.org](https://studyo-os.org) · Kaynak: [github.com/imaginistan/studyo-os](https://github.com/imaginistan/studyo-os)
> Stüdyo OS, GNU AGPLv3 lisansıyla özgür ve açık kaynak olarak sunulan bağımsız film, animasyon ve kültür-sanat yayın stüdyosudur. Onunla ürettiğin her eser yalnızca senindir.

*English: [README.md](README.md) · Arayüz dili: üst bardaki **TR | EN** düğmesi*

## Hızlı Başlangıç

```bash
git clone https://github.com/imaginistan/studyo-os.git
cd studyo-os
./baslat.sh        # macOS / Linux  (Windows: baslat.bat)
```

Tarayıcıda http://localhost:3333 adresini aç. Ekran kartı gerekmez: ücretsiz [Ollama](https://ollama.com) ile küçük bir yerel model (ör. `ollama pull gemma4:e4b`) yeter. Ayarlar → **Model Bağlantısı** ekranından OpenAI uyumlu herhangi bir uç noktayı (Ollama, LM Studio, llama.cpp, OpenRouter, Groq, DeepSeek) tek adres + anahtar + model adıyla bağlayabilirsin.

Tasarım belgeleri: [CLAUDE.md](CLAUDE.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [MODEL_STACK_2026.md](MODEL_STACK_2026.md) · [Manifesto](config/manifesto.md)

---

## Faz 1 Durumu (Çekirdek Altyapı) ✓

**Çalıştırma:** `./baslat.sh` (Mac/Linux) veya `baslat.bat` (Windows) → http://localhost:3333
Elle: `npm install` → `npm run db:init` → `npm run dev`

| Dosya | Görev |
| :--- | :--- |
| `config/agents.json`, `config/mcp-config.json`, `config/manifesto.md` | Stüdyonun yapılandırması (her açılışta veritabanıyla eşitlenir) |
| `lib/db/schema.ts` | 9 tablolu SQLite şeması (Drizzle) |
| `lib/db/migrations/` | Şema değişiklikleri (`npm run db:generate` ile üretilir) |
| `lib/config/loader.ts` | JSON/Markdown okuyucu + doğrulama + `${ENV}` açma |
| `lib/config/seed.ts` | Çalışma alanı, ajan ve manifesto tohumlama (tekrar çalıştırmak güvenli) |
| `lib/paths.ts` | Tüm yollar proje klasörüne göreli — USB dostu |
| `/api/health`, `/api/agents` | Durum ve ajan listesi |

**USB notu:** `data/` klasörü tüm kullanıcı verisini taşır. Klasörü farklı bir işletim sistemine taşırsan başlatıcı SQLite modülünü otomatik yeniden derler.

---

## Faz 2 Durumu (Sanal Stüdyo Arayüzü) ✓

http://localhost:3333 → sanal atölye · http://localhost:3333/durum → sistem teşhisi

| Alan | Dosya |
| :--- | :--- |
| **Tema (tek kaynak)** | `theme/atolye.ts` — tüm UI renkleri, fontlar, 3D ışık & materyal paleti. Yeni tema: `theme/types.ts`'i doldur, `theme/index.ts`'e kaydet, `.env.local` içinde `STUDYO_THEME=<id>` |
| 3D Atölye | `components/studio-3d/` (React Three Fiber, prosedürel ahşap dokular — görsel dosya yok) |
| 2D Hafif Mod | `components/studio-2d/` (WebGL yoksa otomatik açılır) |
| Ortak kat planı | `components/studio/layout.ts` (oda/masa yerleşimi; yeni ajan ekleyince kendini büyütür) |
| Üst bar | `components/studio/TopBar.tsx` (proje seçici + yeni proje, Auteur/Yayın, Onay Merkezi) |
| Canlı sohbet | `components/chat/ChatPanel.tsx` (@etiket otomatik tamamlama, masaya tıklayınca muhatap) |
| Onay Merkezi | `components/approvals/ApprovalsPanel.tsx` |
| Ajan Stüdyosu | `components/agent-factory/AgentStudio.tsx` (ajan ekle/düzenle, MCP yetkileri, belge yükleme) |
| Canlı olaylar | `/api/events` (SSE) · `lib/studio/events.ts` |
| API | `/api/projects`, `/api/projects/[id]/messages`, `/api/agents`, `/api/approvals`, `/api/library` |

Arayüzden düzenlenen bir ajan `config/agents.json` senkronundan ayrılır (düzenlemelerin korunur).

## Faz 3 Durumu (Orkestratör, Onay Merkezi, Gatekeeper, Zevk Motoru) ✓

### Modelleri bağlamak
Üst bardaki **Ayarlar** (telefonda **Stüdyo → Ayarlar**) ekranından anahtarını gir; ekran `.env.local` dosyasını senin yerine yazar (koda hiçbir anahtar gömülmez). Elle yazmak istersen `.env.example`'ı `.env.local` olarak kopyala.

| Sağlayıcı | Anahtar | Not |
| :--- | :--- | :--- |
| Ollama (yerel, ücretsiz) | gerekmez | `127.0.0.1:11434` otomatik bulunur, kurulu modeller kullanılır |
| Anthropic (Claude) | `ANTHROPIC_API_KEY` | Varsayılan: Opus 5.5 / Sonnet 5.5 / Haiku 5.5 |
| OpenRouter | `OPENROUTER_API_KEY` | Tek anahtarla yüzlerce model |
| Google Gemini | `GOOGLE_GENERATIVE_AI_API_KEY` | "Modelleri getir" ile güncel listeyi çek |

- Her ajanın **katmanı** (Auteur / Dengeli / Hızlı) uygun sağlayıcıya yönlenir. Belirli bir model için Ajan Stüdyosu'nda `saglayici/model` yaz (ör. `ollama/qwen3:30b-a3b`).
- Güvenlik: anahtarlar yalnızca stüdyonun çalıştığı bilgisayardan (`localhost`) değiştirilebilir; ağdaki başka cihazlar yalnızca model tercihlerini görür.
- Hiç sağlayıcı yoksa sistem çökmez; sohbete "Ayarları aç" düğmeli bir not düşer.

### Akış
1. **Baş Yönetmen** görevi yorumlar, en fazla 4 alt göreve böler, ilgili masalar **paralel** çalışır; yanıtlar canlı akar.
2. Onay gerektiren ajanların çıktısı **Onay Merkezi**'ne düşer: Onayla (mühür) · Revize iste · Reddet.
3. **Yapımcı (Gatekeeper):** aynı işte 3. revizyonda (Yayın modunda 2.) sohbete girer: *Kilitleyip Geç* / *Derinleşmeye Devam Et*.

### Zevk Motoru (öğrenen hafıza)
| Ne | Nerede |
| :--- | :--- |
| Her karar | `taste_feedback` tablosu |
| DPO / LoRA eğitim çiftleri (`chosen` / `rejected`) | `data/dataset/preferences.jsonl` |
| Özetlenmiş dersler (tüm ajanların bağlamına girer) | `data/memory/lessons_learned.md` |
| Atölye Günlüğü (tercih sayısı x/200, mühürler) | üst bar "Zevk" çubuğu · `/api/journal` |

Kod: `lib/llm/` (yönlendirici, ayarlar, bağlam) · `lib/studio/orchestrator.ts` · `components/settings/` · `components/atelier/` (mühür, günlük).

### Telefon
768 px altında alt gezinme çubuğu açılır: **Atölye | Sohbet | Onaylar | Stüdyo**. Varsayılan görünüm 2D hafif mod; tek dokunuşla 3D. Masaya dokununca o ajanla sohbete geçer. Stüdyo varsayılan olarak yalnızca bu bilgisayardan açılır. Telefondan ya da ortak yazarın bilgisayarından bağlanmak için **Ayarlar → Telefon ve ortak yazar** anahtarını aç, eşleştirme kodu al, öbür cihazda gösterilen adresi açıp kodu gir.

## Teknik Servis & Güvenlik (6. Oda)

İki ajan, modelsiz (anında ve bağlantılar bozukken de) çalışır:

- **@tech_support — Teknik Servis Şefi:** Ollama (sürüm, kurulu modeller, ekran kartı/işlemci, sıra), bulut anahtarlarının geçerliliği, MCP araçları (çalıştırıcı var mı, sunucu açık mı, eksik anahtar), veritabanı ve disk alanını denetler. Bir ajan yanıt veremezse sohbete kendisi girer: ne denendiğini, olası nedeni ve çözümü yazar, **Yeniden dene** düğmesi sunar.
- **@security_auditor — Güvenlik Denetçisi:** `.env.local` izinleri ve Git dışında tutulması, ayar dosyalarında / ajan talimatlarında / kütüphanede açıkta anahtar, MCP yetkilerinin genişliği, ücretli araçların onay ayarı ve ağ erişimi.

Ham rapor: `/api/servis` ve `/api/servis?tur=guvenlik` (anahtar değerleri asla döndürülmez). Kod: `lib/studio/diagnostics.ts`.

**Yerel model dayanıklılığı:** Ollama istekleri sıraya alınır (aynı anda `OLLAMA_NUM_PARALLEL`, varsayılan 1), bekleme süresi 20 dakikaya çıkarıldı, geçici kopmada otomatik yeniden denenir, olmazsa hazır başka bir sağlayıcıya geçilir. Ayarlar'daki **Yerel modelde derin düşünme** varsayılan olarak kapalıdır: zayıf ekran kartında yanıtlar dakikalar yerine saniyeler içinde başlar.

## Faz 4: MCP, Medya Hattı ve Vitrin

**MCP istemcisi** (`lib/mcp/manager.ts`): `config/mcp-config.json`'daki sunuculara `@modelcontextprotocol/sdk` ile bağlanır (stdio, Streamable HTTP, SSE). Her ajan yalnızca kendi `allowed_mcps` listesindeki araçları görür. Ayarlar → **MCP Bağlantıları** panelinde her sunucunun canlı durumu, Bağlan düğmesi, aç/kapat anahtarı ve yeni sunucu ekleme formu var. `memory`, `comfyui` ve `fal_media` yerleşik köprüdür (karşılarında gerçek bir MCP sunucusu yok). `filesystem` aracıyla ajanlar `data/` içini okuyabilir ama yalnızca `data/exports/` altına yazabilir. Yerel modelde ajan başına en fazla 6 araç verilir (Ayarlar'dan değiştirilebilir).

**Dışa açık MCP sunucusu:** `http://localhost:3333/api/mcp` (Streamable HTTP). Araçlar: `delegate_to_director`, `get_project_status`, `list_approvals`, `list_projects`. Yalnızca bu bilgisayardan erişilir; başka makineden bağlanmak için ağ erişimini aç, `.env.local`'e `STUDYO_MCP_TOKEN=<en az 16 karakter>` yaz ve `Authorization: Bearer <token>` gönder.

**Görsel hattı** (`lib/media/images.ts`): önce yerel ComfyUI (ücretsiz, `COMFYUI_URL`), yoksa fal.ai (FLUX schnell, `FAL_KEY`). fal.ai ile her görsel önce **Onay Merkezi**'ne düşer. Hiçbir motor yoksa sistem çökmez; Teknik Servis "Hafif Mod" ve "onaylı bulut" seçeneklerini sohbete yazar. Görsel ajanları yanıtlarına ```` ```gorsel ```` istem blokları ekler; her bloğun altında **Görseli üret** düğmesi çıkar. Video ve müzik üretimi bu sürümde bağlı değil (ajanlar yazılı tarif üretir).

**Eserler ve Vitrin:** Üst bardaki **Eserler** (telefonda Stüdyo → Eserler) mühürlenen işleri ve görselleri gösterir. **Vitrin Paketi Oluştur** düğmesi `data/exports/vitrin/<proje>-<tarih>/` altına şunları yazar: `eserler/*.md`, `gorseller/`, görsel varsa FFmpeg ile `animatik.mp4`, `dersler.md`, `kamera-arkasi.md` (making-of günlüğü), `manifest.json`, `README.md`.

**Duvar yazısı:** Konsey balkonunun arkasındaki "HAYAL GÜCÜ İKTİDARA" tabelasının metni, yazı tipi ve renkleri `theme/atolye.ts` → `mural` alanındadır.

## Ücretsiz Açık Kaynak Medya Hattı ve Skill Sistemi

| Ortam | Motor | Ücret | Not |
|---|---|---|---|
| Görsel | Hugging Face FLUX.2 klein → FLUX.1 schnell → anahtarsız yedek; yerel ComfyUI; onaylı Hero API: Higgsfield Soul V2 ya da fal.ai FLUX.2 turbo | Ücretsiz (Hero hariç) | Ayarlar → Medya Motorları → yönlendirme: Otomatik / Ücretsiz bulut / Yerel GPU / Hero API |
| Seslendirme | Edge-TTS (tr-TR Emel, Ahmet) | Ücretsiz, anahtarsız | ` ```seslendirme ` bloğu; `İSİM (kadın, yaşlı): replik` |
| Müzik | ACE-Step 1.5 (HF), yedek: etiketli yerel FFmpeg ambiyansı | Ücretsiz, HF anahtarı gerekir | ` ```muzik ` bloğu; `süre: 30` |
| Hero sağlayıcısı | Ayarlar → Medya Motorları → Higgsfield (CLI ile abonelik kredisi ya da `HIGGSFIELD_API_KEY`) / fal.ai (`FAL_KEY`) | Her üretim önce Onay Merkezi'ne düşer | Otomatik: Higgsfield bağlıysa o |
| Video klip | LTX-Video (HF), onaylı Higgsfield Kling 3.0 Turbo (≈0,42 $ ya da abonelik kredisi) veya fal.ai H3 Max Turbo (≈0,20 $) | Ücretsiz / onaylı ücretli | ` ```video ` bloğu ya da görselin altındaki "Klibe dönüştür" |
| Kurgu | FFmpeg: başlık kartı, Ken Burns, xfade, sahne yazısı, ses, müzik (ducking), Türkçe altyazı | Ücretsiz, yerel | Eserler → "Animatik / Film oluştur" |

Hugging Face anahtarı: huggingface.co → Settings → Access Tokens → "Read" anahtarı → Ayarlar → Medya Motorları. Anahtarsız kota birkaç üretimde dolar.

Üretilenler `data/exports/{gorseller,sesler,muzik,videolar}` altında durur ve Vitrin Paketi'ne girer.

**Skill'ler:** `skills/*.md` dosyalarının başında `baslik`, `ajanlar`, `anahtar` alanları olur. Ajan görev alırken kendisine bağlı ve görevle eşleşen en fazla 2 skill'i okur. Ajan Stüdyosu → Skill Kütüphanesi'nden eklenir, düzenlenir, silinir ya da .md yüklenir.

## Lisans

Stüdyo OS **GNU Affero Genel Kamu Lisansı v3 veya sonrası** (AGPL-3.0-or-later) ile lisanslanmıştır: [LICENSE](LICENSE).

- **Eserler senindir.** Stüdyo OS ile ürettiğin senaryo, film, animasyon, görsel, ses ve dergiler AGPL'ye tabi değildir; dışa aktarmalara gömülen şablon parçaları da dahil. Ayrıntı: [Çıktı İstisnası](LICENSE-EXCEPTION.md).
- **Yazılım özgür kalır.** Stüdyo OS'u değiştirip dağıtan ya da ağ üzerinden başkalarına sunan herkes kaynak kodunu da paylaşmak zorundadır.
- Kullandığın yapay zekâ modellerinin kendi lisansları ayrıca geçerlidir. Üçüncü taraf bileşenler ve lisans geçmişi: [NOTICE](NOTICE.md).

Telif hakkı © 2026 Esat Kaya, Ahmet Argiş ve Stüdyo OS katkıcıları.
