# ARCHITECTURE.md — Stüdyo OS Sistem Mimarisi

## 1. Taşınabilir Klasör Yapısı (USB / Tek Klasör)
```text
studyo-os/
├── app/                     # Next.js App Router (UI + API Routes)
├── components/
│   ├── studio-3d/           # Three.js / React Three Fiber izometrik ofis
│   ├── studio-2d/           # Düşük donanım (Hafif Mod) 2D ofis görünümü
│   ├── chat/                # Sağ panel canlı ajan sohbeti ve @etiketleme
│   ├── approvals/           # Üst bar Onay Merkezi & Zevk (Taste) oylaması
│   └── agent-factory/       # No-Code yeni ajan ekleme ve belge yükleme ekranı
├── lib/
│   ├── orchestrator/        # Baş Yönetmen görev dağıtıcı + Gatekeeper kuralı
│   ├── llm/                 # Çoklu model yönlendirici (OpenRouter/LiteLLM/Ollama)
│   ├── mcp/                 # MCP Client yöneticisi + Dışa açık MCP Server
│   ├── memory/              # 3 Katmanlı Hafıza (Manifesto + Dersler + Vektör RAG)
│   └── taste-engine/        # Onay/Red kayıtlarını DPO/LoRA dataset'ine çevirici
├── config/
│   ├── agents.json          # Tüm departman ajanlarının tanımları
│   ├── mcp-config.json      # Bağlı MCP sunucuları
│   └── manifesto.md         # Stüdyonun ruhu, dünya görüşü ve estetik ilkeleri
├── data/                    # (USB ile taşınan tüm kullanıcı verisi buradadır)
│   ├── studyo.db            # SQLite veritabanı
│   ├── memory/              # Yerel vektör indeksi + lessons_learned.md
│   ├── library/             # Yüklenen PDF, makale, görsel referanslar
│   ├── dataset/             # Otomatik biriken LoRA & DPO zevk eğitim verileri
│   └── exports/             # Bitmiş filmler, dergi sayıları ve Vitrin (Showcase) paketleri
├── baslat.bat               # Windows tek tıkla başlatıcı
├── baslat.sh                # Mac/Linux tek tıkla başlatıcı
└── .env.local               # API anahtarları (Git'e eklenmez)
```

---

## 2. 3 Katmanlı Öğrenen Hafıza Mimarisi
1. **Katman 1 — Stüdyo Manifestosu (`config/manifesto.md`):**
   Her LLM çağrısının sistem bağlamına (system context) özet veya tam metin olarak enjekte edilir. Tüm ajanların ortak entelektüel ve sanatsal omurgasıdır.
2. **Katman 2 — Geri Bildirim & Zevk Motoru (`Taste Engine`):**
   - **Metin Dersleri:** Kullanıcı bir çıktıyı revize ettiğinde veya reddettiğinde yazdığı gerekçe (ör. *"Çok klişe, daha ironik ol"*) `lessons_learned.md` ve vektör hafızaya işlenir.
   - **Görsel/Müzik Tercihleri (Mini-Midjourney Mantığı):** Ajan 2-4 varyasyon sunduğunda kullanıcının seçtiği görsel `chosen`, diğerleri `rejected` olarak `./data/dataset/preferences.jsonl` dosyasına kaydedilir. Yeterli veri (200+ tercih) biriktiğinde tek tıkla FLUX.2 / Wan 2.2 / ACE-Step LoRA veya DPO eğitimi için dışa aktarılır.
3. **Katman 3 — Canlı Kültür & Evren Kütüphanesi (RAG):**
   Kullanıcının `./data/library/` klasörüne (veya arayüzden) attığı kitap notları, toplumsal gözlemler, karakter biyografileri ve dönem araştırmaları otomatik indekslenir.

---

## 3. Veritabanı Şeması (SQLite — Geleceğe Hazır)
- `workspaces`: `id`, `name`, `role` (`owner` | `collaborator` | `guest`), `created_at`
- `projects`: `id`, `workspace_id`, `title`, `type` (`film` | `animation` | `short_social` | `magazine`), `mode` (`AUTEUR` | `YAYIN`), `status`, `created_at`
- `agents`: `id`, `name`, `department`, `room_id`, `role_title`, `system_prompt`, `model_tier`, `model_id`, `allowed_mcps`, `requires_approval`, `avatar_config`, `is_active`
- `tasks`: `id`, `project_id`, `assigned_agent_id`, `parent_task_id`, `title`, `status`, `revision_count`, `output_json`, `created_at`
- `messages`: `id`, `project_id`, `sender_type` (`user` | `agent` | `system`), `sender_id`, `target_agent_id`, `content`, `attachments_json`, `created_at`
- `approvals`: `id`, `task_id`, `agent_id`, `title`, `summary`, `payload_json`, `status` (`pending` | `approved` | `revision_requested` | `rejected`), `user_feedback`, `created_at`
- `taste_feedback`: `id`, `project_id`, `media_type` (`text` | `image` | `video` | `audio`), `prompt`, `chosen_ref`, `rejected_refs_json`, `notes`, `created_at`
- `showcase_exports`: `id`, `project_id`, `title`, `public_manifest_json`, `making_of_log`, `award_score`, `exported_at`

---

## 4. Çift Yönlü MCP Mimarisi
1. **Stüdyo -> Dış Araçlar (MCP Client):** Ajanlar `mcp-config.json` üzerinden ComfyUI, FFmpeg, Blender, Dosya Sistemi, Web Arama ve fal.ai/OpenRouter araçlarını çağırır.
2. **Dış Modeller -> Stüdyo (MCP Server):** `/api/mcp` uç noktası üzerinden Claude Desktop, Cursor, Gemini CLI gibi harici arayüzler Stüdyo OS'a bağlanıp `delegate_to_director`, `get_project_status`, `list_approvals` araçlarını doğrudan tetikleyebilir.

---

## 5. Faz 2 Kancaları (Kolektif, Vitrin & Ödül Sistemi)
İlk sürümü ağırlaştırmadan aşağıdaki genişleme noktaları hazır bırakılır:
- **Kolektif Çalışma:** `workspaces` tablosu sayesinde ileride davet linki ile başka sanatçılara kendi odalarını açma.
- **Vitrin & Kamera Arkası:** `showcase_exports` tablosu ile kilitlenmiş eserleri yapım aşamalarıyla birlikte web'de yayınlama.
- **Açık Çağrı & Ödül:** `approvals` + `Eleştirel Düşünce Danışmanı` puanlama altyapısı üzerine kurulacak bağımsız kısa film/animasyon ödül jürisi modülü.

---

## 6. Ortak Yazı Odası ve Katkı Defteri (Faz 2 — Kolektif)
Üst bardaki **Yazı Odası**, iki senaristin (varsayılan: Esat ve Argiş, `oda.json`'dan değiştirilebilir) ve ajanların aynı dizi üzerinde birbirini ezmeden çalıştığı odadır. Veriler veritabanında değil, taşınabilir ve okunabilir dosyalarda durur:

```text
data/yazi-odasi/<proje-id>/
├── oda.json              # yazarlar, bölüm sayısı (varsayılan 14) ve adları, otomatik süreklilik anahtarı
├── series_bible.md       # Dizi İncili: @continuity_supervisor'ın kıyas belgesi
├── beats/<kart-id>.json  # Beat Sheet kartı (bölüm, kesirli sıra, sahip [ESAT]/[ARGİŞ]/[ORTAK], bağlı sahne)
├── sahneler/episode_XX_scene_YY.json   # Fountain metni + version_hash + active_editor + cila notları + süreklilik sonucu
└── katki/<cihaz>.jsonl   # Katkı Defteri: her bilgisayar yalnızca kendi dosyasına ekler; birleşik contributions.json arayüzden indirilir
```

- **İyimser kilit:** Her kayıt yazarın başladığı `version_hash`'i taşır; dosya bu arada değiştiyse sunucu 409 döner ve arayüz üç yollu birleştirme ekranını açar (yalnızca bir tarafın değiştirdiği parçalar kendiliğinden seçilir). `active_editor` 90 sn'lik nabızla yaşayan yumuşak kilittir; öbür yazarın ekranında SSE ile anında görünür.
- **Paylaşım (Yazı Odası → "Birlikte çalış"):** Aynı sunucu (tek bilgisayar ya da yerel ağ/Tailscale'de `http://<ip>:3333`; erişim Ayarlar'dan açılır, cihaz kodla eşleştirilir, bkz. `scripts/kapi.mjs`) → kilit ve kayıtlar anında. Ayrı bilgisayarlar (önerilen) → `data/yazi-odasi/<proje>/` Syncthing ya da Nextcloud ile eşitlenir; arayüz 20 sn'de bir dosyaları yeniden okur. Eşitlemeye dayanıklılık: katkı defteri cihaz başına dosyada (`data/cihaz.json` kimliği), beat kartları kart başına dosyada ve kesirli sırayla durur; iki cihaz farklı şeylerle uğraşırken hiçbir dosya çakışmaz. Aynı sahne iki yerde değişirse `version_hash` ya da eşitleme aracının çakışma kopyası (`*.sync-conflict-*`, "conflicted copy") yakalanır; arayüz kopyayı birleştirme ekranında açar, sonra siler.
- **Oda bağları:** Proje kimlikleri her bilgisayarda farklıdır. Öbür bilgisayardan eşitlenip gelen bir oda klasörü (`oda.json` içinde `project_title`), boş odalı bir projeyi açınca "…odasına bağlan" önerisiyle görünür; eşleşme eşitlenmeyen `data/oda-baglari.json`'da tutulur. Okunur oda kimlikleri (ör. `kanin-izinde`) iki tarafta aynı klasör adını kullanmayı kolaylaştırır.
- **Çapraz cila:** Cila modunda satıra yorum, alternatif diyalog ya da tempo notu bırakılır; metin değişmez. Kabul edilen alternatif, satırı değiştirir ve katkı öneriyi yazana yazılır.
- **Süreklilik:** Kayıttan 15 sn sonra `@continuity_supervisor` sahneyi İncil ve önceki sahnelerle kıyaslar (yerel modelde sıraya girer, 6 dk zaman aşımı; model yoksa yazım engellenmez).
- **Katkı Defteri:** `draft | dialogue_polish | structural_edit | continuity_fix` (yazarın seçtiği) + `beat_sheet | review_note | approval | continuity_check`. Satır sayımı satır bazlı LCS farkıyla yapılır; arayüzden CSV/JSON indirilir.
- **Telefonda yazı:** Dar ekranda alt gezinmede "Yazı" sekmesi odayı tam sayfa açar. Beat panosu tek bölüm gösterir (bölüm çipleri, kartlarda ↑ ↓ ve "bölüme taşı"); sahne masası "Metin" ve "Notlar & süreklilik" sekmelerine bölünür. Görsel işler masaüstünde kalır, senaryo telefonda tam çalışır.
- **Oda öğrenir (`lib/writers-room/learning.ts`):** Kabul edilen ya da bırakılan her alternatif satır `data/dataset/preferences.jsonl`'e chosen/rejected çifti olarak düşer; "diyalog cilası" kayıtlarının eski→yeni satırları da (model çağrısı olmadan). Öneri bir ajandan geldiyse karar o ajanın Evrim Hafızası'na tek cümlelik ilke olarak yazılır; yazarlar arası kabul edilen öneriler `@dialogue_doctor`'a ortak diyalog zevki olarak öğretilir. Süreklilik uyarısına "Haklı / Yanlış alarm" hükmü `@continuity_supervisor`'a neyin gerçek çelişki olduğunu öğretir.
- **"@dialogue_doctor'a sor":** Cila modunda bir satır için ajan, kısıt destesinden çekilen bir kartla zorlanarak tek alternatif yazar (açıklayıcı değil, itiraz); sonuç birkaç dakika içinde imzalı not olarak düşer, kararı yine ona ders olur.

---

## 7. Belgesel Masası (`lib/documentary/`)
Belgesel türündeki projelerde dokuz adım sırayla açılır: soru → araştırma → itiraz → tretman → malzeme → ek sahneler → kurgu ve olgu denetimi → final → dağıtım.

- **Durum:** `documentaries` tablosunda proje başına tek JSON. Adım durumu saklanmaz; her okumada görevlerden ve kapılardan hesaplanır (`desk.ts`).
- **Kaynak kapısı:** Bir iddia, kurucunun açıp "gördüm" dediği en az iki bağımsız kaynakla doğrulanır. Aynı yayıncı ya da aynı site tek kaynaktır. Tek kaynaklı iddia yalnızca atıfla kullanılabilir ya da filmden çıkarılır. Ajanlar kaynak önerir, görüldü işaretleyemez.
- **Rıza ve telif kapısı:** Röportajda rıza ve rızanın kaydı, her malzemede kullanım hakkı aranır.
- **Olgu kapısı:** Her bölüm bir iddiaya bağlanır ya da yorum olarak işaretlenir; Araştırmacı hepsini yeniden denetler. Bölüm, iddia, kaynak ya da deşifre değişirse o bölümün denetimi düşer (`gates.ts`).
- **Final:** `render.ts` filmi FFmpeg ile CPU'da kurar, yapay görüntüyü ekranda etiketler, süre, ses, siyah ekran, sessizlik, altyazı ve harf denetimi yapar. Son onaya kadar film "denetim kopyası"dır, Vitrin Paketi'ne girmez. Tek tıkla film yolları belgeselde kapalıdır.
- **Deşifre:** `scripts/desifre.py` (faster-whisper, CPU). Kayıt bilgisayardan çıkmaz. Kurulu değilse deşifre elle yapıştırılır.
- **Testler:** `npm test`.
