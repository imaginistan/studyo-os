/**
 * Taşınabilir yol çözümleyici.
 * Her şey proje köküne göreli çözülür; mutlak yol hiçbir yerde saklanmaz.
 * Klasör USB'ye kopyalanıp başka bir bilgisayarda açıldığında aynen çalışır.
 */
import path from "node:path";
import fs from "node:fs";

/** Proje kökü: Next.js ve betikler her zaman proje klasöründen çalıştırılır. */
export const ROOT = process.cwd();

const dataDirEnv = process.env.STUDYO_DATA_DIR ?? "./data";
export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ ROOT, dataDirEnv);
export const CONFIG_DIR = path.resolve(/*turbopackIgnore: true*/ ROOT, "config");

export const paths = {
  db: path.join(DATA_DIR, "studyo.db"),
  memory: path.join(DATA_DIR, "memory"),
  lessons: path.join(DATA_DIR, "memory", "lessons_learned.md"),
  /** Evrim Hafızası: her ajanın kurucudan öğrendiği ilkeler (memory/agents/<ajan-id>.md) */
  agentMemory: path.join(DATA_DIR, "memory", "agents"),
  /** Yaratıcı kısıt kartları (Oblique Strategies) */
  constraints: path.join(CONFIG_DIR, "yaratici-kisitlar.json"),
  library: path.join(DATA_DIR, "library"),
  dataset: path.join(DATA_DIR, "dataset"),
  exports: path.join(DATA_DIR, "exports"),
  agentsConfig: path.join(CONFIG_DIR, "agents.json"),
  mcpConfig: path.join(CONFIG_DIR, "mcp-config.json"),
  manifesto: path.join(CONFIG_DIR, "manifesto.md"),
  /** Manifestonun üretimdeki karşılığı: estetik ve üslup ilkeleri */
  principles: path.join(CONFIG_DIR, "ilkeler.md"),
  migrations: path.join(ROOT, "lib", "db", "migrations"),
};

/** Mutlak bir yolu, veritabanında saklamak için köke göreli (ve / ayraçlı) hale getirir. */
export function toRelative(absPath: string): string {
  return path.relative(ROOT, absPath).split(path.sep).join("/");
}

/** data/ altındaki klasör yapısını oluşturur (yoksa). */
export function ensureDataDirs(): void {
  for (const dir of [DATA_DIR, paths.memory, paths.library, paths.dataset, paths.exports]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(/*turbopackIgnore: true*/ paths.lessons)) {
    fs.writeFileSync(
      paths.lessons,
      "# Öğrenilen Dersler (Taste Engine — Katman 2)\n\n" +
        "> Onay/red geri bildirimlerinden çıkarılan dersler buraya otomatik eklenir. Tüm ajanlar okur.\n",
      "utf8",
    );
  }
}
