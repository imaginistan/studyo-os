/**
 * Pro Dışa Aktarma Stüdyosu: mesleğe göre profesyonel çıktılar. Hepsi yerelde üretilir
 * (HTML/CSS → PDF için bilgisayardaki Chrome/Edge, video/ses için FFmpeg + Edge-TTS, paketler için yerleşik ZIP).
 */
import fs from "node:fs";
import path from "node:path";
import { UserError } from "@/lib/studio/service";
import { DOCUMENTARY_ONLY } from "@/lib/documentary/store";
import { gather } from "./content";
import { PRO_DIR, type ExportOpts, type ExportResult } from "./common";
import { exportAnimatic, exportBreakdown, exportFountain, exportPitch, exportStoryboard } from "./film";
import { exportLineage } from "./lineage-card";
import { exportReadingRoom } from "./reading-room";
import { exportDossier, exportMagazine, exportNewsletter, exportPodcast, exportQuotes, exportWeb } from "./press";
import { findBrowser } from "./pdf";
import { hasFfmpeg } from "@/lib/media/ffmpeg";

export type Profession = "director" | "producer" | "publisher" | "journalist" | "archive";

export const PROFESSIONS: Record<Profession, string> = {
  director: "Bağımsız Yönetmen",
  producer: "Film Yapımcısı",
  publisher: "Bağımsız Dergi Yayıncısı",
  journalist: "Araştırmacı Gazeteci",
  archive: "Şecere & Okuma Odası",
};

export interface ExportKindInfo {
  id: string;
  profession: Profession;
  title: string;
  format: string;
  desc: string;
  /** "pdf" = tarayıcı gerekir, "media" = FFmpeg gerekir, "voice" = FFmpeg + internet (Edge-TTS) */
  needs: ("pdf" | "ffmpeg" | "tts")[];
  /** yapay zekâ ile düzenlemeden yararlanır */
  ai?: boolean;
  slow?: boolean;
}

export const EXPORT_KINDS: ExportKindInfo[] = [
  { id: "fountain", profession: "director", title: "Senaryo", format: ".fountain", desc: "Endüstri standardı düz metin senaryo; Highland, Fade In, WriterSolo ile açılır.", needs: [] },
  { id: "storyboard", profession: "director", title: "Storyboard", format: "PDF", desc: "Kareler, çekim ölçeği, ışık notları ve süreleriyle yatay storyboard.", needs: ["pdf"] },
  { id: "animatic", profession: "director", title: "Animatik", format: ".mp4", desc: "Kareler + Türkçe seslendirme (Edge-TTS) + yavaş kamera hareketi; izlenebilir taslak film.", needs: ["ffmpeg", "tts"], slow: true },
  { id: "pitch", profession: "producer", title: "Pitch Deck / Lookbook", format: "PDF", desc: "Sinopsis, yönetmen görüşü, karakter kartları ve görsel referanslarla fon sunumu.", needs: ["pdf"], ai: true },
  { id: "breakdown", profession: "producer", title: "Sahne & Mekan Dökümü", format: ".csv", desc: "Senaryodan otomatik: sahne no, iç/dış, mekan, gün/gece, 1/8 sayfa, karakterler.", needs: [] },
  { id: "magazine", profession: "publisher", title: "Dijital Dergi", format: "PDF", desc: "Kapak, içindekiler, iki sütunlu editoryal mizanpaj, alıntı kutuları.", needs: ["pdf"] },
  { id: "web", profession: "publisher", title: "Web & Bülten Paketi", format: "HTML/MD · ZIP", desc: "Çevrimdışı açılan web baskısı, e-posta bülteni ve ön bilgili Markdown yazılar.", needs: [] },
  { id: "quotes", profession: "publisher", title: "Alıntı Kartları", format: "PNG · ZIP", desc: "1080×1080 sosyal medya kartları ve paylaşım metinleri.", needs: ["pdf"] },
  { id: "dossier", profession: "journalist", title: "Doğrulanmış Dosya Raporu", format: "PDF + MD", desc: "Özet, bulgular, kronoloji ve doğrulama durumlu kaynak notları.", needs: ["pdf"], ai: true },
  { id: "newsletter", profession: "journalist", title: "E-posta Bülteni", format: "HTML/TXT · ZIP", desc: "Dosyanın e-posta özeti: öne çıkanlar, kısa kronoloji, açık sorular.", needs: [], ai: true },
  { id: "lineage", profession: "archive", title: "Yaratım Şeceresi Kartı", format: "PNG · PDF", desc: "Eserin tohumdan mühre yolculuğu: elenen klişeler, kısıt kartı, mutasyon kararı. Dikey zaman çizelgeli paylaşım kartı (1080×1350).", needs: ["pdf"] },
  { id: "reading", profession: "archive", title: "Etkileşimli Okuma Odası", format: ".html", desc: "Tek dosya, internetsiz açılır: metin, storyboard kareleri, seslendirme; okuyucu paragraflara not yazıp .json olarak geri gönderir.", needs: [] },
  { id: "podcast", profession: "journalist", title: "Mini Podcast", format: ".mp3", desc: "Dosyanın Türkçe sesli özeti (Edge-TTS).", needs: ["ffmpeg", "tts"], ai: true, slow: true },
];

const BUILDERS: Record<string, (m: NonNullable<ReturnType<typeof gather>>, o: ExportOpts) => Promise<ExportResult>> = {
  fountain: (m) => exportFountain(m),
  storyboard: exportStoryboard,
  animatic: exportAnimatic,
  pitch: exportPitch,
  breakdown: (m) => exportBreakdown(m),
  magazine: exportMagazine,
  web: exportWeb,
  quotes: exportQuotes,
  dossier: exportDossier,
  newsletter: exportNewsletter,
  podcast: exportPodcast,
  lineage: exportLineage,
  reading: exportReadingRoom,
};

const running = new Set<string>();

export async function buildExport(projectId: string, kind: string, opts: ExportOpts): Promise<ExportResult & { kind: string; title: string }> {
  const info = EXPORT_KINDS.find((k) => k.id === kind);
  if (!info) throw new UserError("Bilinmeyen çıktı türü.");
  const mat = gather(projectId);
  if (!mat) throw new UserError("Proje bulunamadı", 404);
  if (kind === "animatic" && mat.project.type === "documentary") throw new UserError(DOCUMENTARY_ONLY);
  const key = `${projectId}:${kind}`;
  if (running.has(key)) throw new UserError("Bu çıktı zaten hazırlanıyor; birkaç saniye sonra yeniden dene.", 409);
  running.add(key);
  try {
    const r = await BUILDERS[kind](mat, opts);
    return { ...r, kind, title: info.title };
  } finally {
    running.delete(key);
  }
}

/** Ortamın neyi destekleyebildiği (arayüzde uyarı için) */
export async function exportCapabilities() {
  return { pdf: !!findBrowser(), ffmpeg: await hasFfmpeg() };
}

/** İndirme için güvenli yol çözümü: yalnızca PRO_DIR altı */
export function exportFile(rel: string): string | null {
  if (!rel || rel.includes("\0")) return null;
  const abs = path.resolve(PRO_DIR, rel);
  if (!abs.startsWith(PRO_DIR + path.sep) || abs.includes(`${path.sep}.onbellek${path.sep}`)) return null;
  return fs.existsSync(abs) && fs.statSync(abs).isFile() ? abs : null;
}

const FOLDER_KIND: Record<string, string> = {
  fountain: "Senaryo (.fountain)", storyboard: "Storyboard", animatik: "Animatik", pitch: "Pitch Deck", dokum: "Sahne & Mekan Dökümü",
  dergi: "Dijital Dergi", web: "Web & Bülten Paketi", alinti: "Alıntı Kartları", dosya: "Dosya Raporu", bulten: "E-posta Bülteni", podcast: "Mini Podcast", secere: "Yaratım Şeceresi", okuma: "Okuma Odası",
};

export function recentExports(projectSlug: string, limit = 12) {
  const rank = (f: string) => [".zip", ".png", ".pdf", ".mp4", ".mp3", ".fountain", ".html"].indexOf(path.extname(f));
  try {
    return fs
      .readdirSync(PRO_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith(projectSlug + "-"))
      .flatMap((d) => {
        const dir = path.join(PRO_DIR, d.name);
        const main = fs
          .readdirSync(dir)
          .filter((f) => rank(f) >= 0)
          .sort((a, b) => rank(a) - rank(b))[0];
        if (!main) return [];
        const kind = d.name.slice(projectSlug.length + 1).replace(/-\d{8}-\d{4}$/, "");
        const st = fs.statSync(path.join(dir, main));
        return [{ file: `${d.name}/${main}`, name: main, title: FOLDER_KIND[kind] ?? kind, at: st.mtime.toISOString(), size: st.size }];
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, limit);
  } catch {
    return [];
  }
}
