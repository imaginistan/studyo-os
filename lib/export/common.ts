/** Profesyonel çıktıların ortak yardımcıları: çıktı klasörü, görsel kopyalama, PDF'e yazdırma, önbellek. */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { paths } from "@/lib/paths";
import { htmlToPdf } from "./pdf";
import { imageFile, type ProjectMaterial } from "./content";
import type { ImageMeta } from "@/lib/media/images";

export const PRO_DIR = path.join(paths.exports, "pro");

export interface ExportOpts {
  /** "Stüdyo OS ile üretildi" imzası (varsayılan açık) */
  signature: boolean;
  /** Metinleri yapay zekâ ile düzenle (sunum/dosya bölümleri); kapalıysa yalnızca sezgisel ayrıştırma */
  ai: boolean;
  /** Dışa aktarılan dosyanın arayüz dili (Okuma Odası vb.); varsayılan Türkçe */
  lang?: "tr" | "en";
}

export interface ExportResult {
  /** paths.exports/pro içine göreli dosya yolu */
  file: string;
  name: string;
  size: number;
  /** Kullanıcıya gösterilecek kısa not (ör. "PDF yerine yazdırılabilir HTML") */
  note?: string;
  /** Ana dosyanın yanındaki ek çıktılar (ör. PNG kartın PDF'i) */
  extra?: ExportResult[];
}

export function slug(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
  return (
    s
      .replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => map[c])
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "proje"
  );
}

export function workDir(mat: ProjectMaterial, kind: string): string {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
  const dir = path.join(PRO_DIR, `${slug(mat.project.title)}-${kind}-${stamp}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Görseli çalışma klasörüne kopyalar ve HTML içinde kullanılacak göreli yolu döner */
export function useImage(dir: string, im: ImageMeta | null | undefined): string | null {
  if (!im) return null;
  const src = imageFile(im);
  if (!fs.existsSync(src)) return null;
  fs.mkdirSync(path.join(dir, "gorseller"), { recursive: true });
  const name = `${im.id.slice(0, 8)}${path.extname(im.file)}`;
  const dst = path.join(dir, "gorseller", name);
  if (!fs.existsSync(dst)) fs.copyFileSync(src, dst);
  return `gorseller/${name}`;
}

export function result(dir: string, file: string, note?: string): ExportResult {
  const abs = path.join(dir, file);
  return { file: path.relative(PRO_DIR, abs).split(path.sep).join("/"), name: path.basename(abs), size: fs.statSync(abs).size, note };
}

/**
 * HTML'i klasöre yazar ve PDF'e yazdırmayı dener. Tarayıcı yoksa yazdırılabilir HTML döner (çökmez).
 * Dönen değer: [dosya adı, not]
 */
export async function printPdf(dir: string, base: string, html: string): Promise<[string, string | undefined]> {
  const htmlFile = path.join(dir, `${base}.html`);
  fs.writeFileSync(htmlFile, html);
  const ok = await htmlToPdf(htmlFile, path.join(dir, `${base}.pdf`));
  if (ok) return [`${base}.pdf`, undefined];
  return [
    `${base}.html`,
    "Bu bilgisayarda Chrome / Edge / Chromium bulunamadığı için PDF yerine yazdırmaya hazır HTML verildi: dosyayı tarayıcıda açıp Yazdır → PDF olarak kaydet. (Başka bir tarayıcı yolu için .env.local içine STUDYO_CHROME=… yazabilirsin.)",
  ];
}

/* --------- yapay zekâ çıktısı önbelleği (aynı malzemeye tekrar para harcamamak için) --------- */

export function cached<T>(projectId: string, key: string, source: string): { get: () => T | null; set: (v: T) => void } {
  const dir = path.join(PRO_DIR, ".onbellek");
  const hash = createHash("sha1").update(source).digest("hex").slice(0, 16);
  const file = path.join(dir, `${projectId}-${key}-${hash}.json`);
  return {
    get: () => {
      try {
        return JSON.parse(fs.readFileSync(file, "utf8")) as T;
      } catch {
        return null;
      }
    },
    set: (v) => {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(v, null, 2));
    },
  };
}

export const today = () => new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

export function csvCell(v: string | number): string {
  const s = String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
