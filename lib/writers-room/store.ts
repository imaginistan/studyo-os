/**
 * Ortak Yazı Odası — dosya deposu.
 *
 * Her proje için: data/yazi-odasi/<proje-id>/
 *   oda.json                      yazarlar, bölüm sayısı ve adları, otomatik süreklilik denetimi
 *   series_bible.md               Dizi İncili (karakterler, mekânlar, objeler, kurallar)
 *   beats.json                    ortak Beat Sheet panosu (kartlar)
 *   sahneler/episode_XX_scene_YY.json   sahne dosyaları (Fountain metni + version_hash + active_editor)
 *   contributions.json            Katkı Defteri (her yazım, cila, yapı düzenlemesi, onay)
 *
 * Neden dosya? Klasör USB'yle taşınır; iki yazar ayrı bilgisayarlardaysa klasörü bir eşitleme aracıyla
 * (Syncthing, Nextcloud, git) paylaşabilir. Aynı sunucuyu kullanıyorlarsa kilitler SSE ile anında görünür.
 * Yazımlar atomiktir (geçici dosya + rename) ve süreç içinde proje başına sıraya alınır.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "@/lib/paths";
import { UserError } from "@/lib/studio/service";

export const ROOM_DIR = path.join(DATA_DIR, "yazi-odasi");

export interface Writer {
  id: string;
  name: string;
}
export interface RoomConfig {
  writers: Writer[];
  episodes: { n: number; title: string }[];
  /** Kayıttan sonra @continuity_supervisor sahneyi kendiliğinden denetlesin mi */
  autoContinuity: boolean;
}

export type SceneStatus = "taslak" | "cila" | "onayli";
export type NoteKind = "yorum" | "alternatif" | "tempo";

export interface SceneNote {
  id: string;
  author: string;
  kind: NoteKind;
  /** 0 tabanlı satır ve o satırın kayıt anındaki metni (satırlar kayarsa yeniden bulunur) */
  line: number;
  anchor: string;
  text: string;
  /** "alternatif" için önerilen satır(lar) */
  suggestion?: string;
  status: "acik" | "kabul" | "kapandi";
  createdAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface ContinuityWarning {
  kind: "karakter" | "mekan" | "obje" | "zaman" | "diger";
  line?: number | null;
  issue: string;
  suggestion?: string;
}

export interface Scene {
  episode: number;
  scene: number;
  title: string;
  /** Beat Sheet kartı (varsa) */
  beat_id?: string | null;
  owner: string;
  status: SceneStatus;
  /** Fountain biçiminde sahne metni */
  content: string;
  version: number;
  version_hash: string;
  active_editor: { name: string; since: string; heartbeat_at: string } | null;
  updated_by: string | null;
  updated_at: string;
  created_at: string;
  notes: SceneNote[];
  continuity: {
    state: "bekliyor" | "denetleniyor" | "tamam" | "hata" | "kapali";
    checked_hash?: string;
    checked_at?: string;
    model?: string;
    warnings: ContinuityWarning[];
    error?: string;
  };
}

export const OWNER_SHARED = "ortak";

export const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

/** Proje kimliği yalnızca güvenli karakterler içerebilir (yol kaçışına karşı). */
export function roomDir(projectId: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(projectId)) throw new UserError("Geçersiz proje kimliği.", 400);
  return path.join(ROOM_DIR, projectId);
}

export const sceneFile = (episode: number, scene: number) =>
  `episode_${String(episode).padStart(2, "0")}_scene_${String(scene).padStart(2, "0")}.json`;

export function parseSceneKey(key: string): { episode: number; scene: number } {
  const m = /^(?:episode_)?(\d{1,3})[_-](?:scene_)?(\d{1,3})(?:\.json)?$/.exec(key);
  if (!m) throw new UserError("Geçersiz sahne anahtarı.", 400);
  return { episode: Number(m[1]), scene: Number(m[2]) };
}

export function hashScene(s: Pick<Scene, "title" | "content">): string {
  return crypto.createHash("sha256").update(`${s.title}\u0000${s.content}`).digest("hex").slice(0, 16);
}

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Atomik yazım: yarım kalmış bir dosya asla görülmez (USB çekilse bile eski sürüm kalır). */
export function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

/* ---------------- Proje başına sıra (aynı süreçte iki yazım birbirini ezmesin) ---------------- */

const g = globalThis as unknown as { __studyoRoomLocks?: Map<string, Promise<unknown>> };
const chains = (g.__studyoRoomLocks ??= new Map());

export async function serial<T>(projectId: string, fn: () => T | Promise<T>): Promise<T> {
  const prev = chains.get(projectId) ?? Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  chains.set(projectId, run.catch(() => {}));
  return run;
}

/* ---------------- Oda ayarları ve Dizi İncili ---------------- */

const DEFAULT_WRITERS: Writer[] = [
  { id: "esat", name: "Esat" },
  { id: "argis", name: "Argiş" },
];

export function defaultConfig(): RoomConfig {
  return {
    writers: DEFAULT_WRITERS,
    episodes: Array.from({ length: 14 }, (_, i) => ({ n: i + 1, title: "" })),
    autoContinuity: true,
  };
}

export function readConfig(projectId: string): RoomConfig {
  const c = readJson<Partial<RoomConfig>>(path.join(roomDir(projectId), "oda.json"), {});
  const d = defaultConfig();
  return {
    writers: Array.isArray(c.writers) && c.writers.length ? c.writers : d.writers,
    episodes: Array.isArray(c.episodes) && c.episodes.length ? c.episodes : d.episodes,
    autoContinuity: typeof c.autoContinuity === "boolean" ? c.autoContinuity : d.autoContinuity,
  };
}

export function writeConfig(projectId: string, c: RoomConfig): void {
  writeJson(path.join(roomDir(projectId), "oda.json"), c);
}

export const BIBLE_TEMPLATE = `# Dizi İncili

> @continuity_supervisor her yeni sahneyi bu belgeyle ve önceki bölümlerle kıyaslar.
> Takip edilmesini istediğin her ayrıntıyı buraya somut yaz.

## Karakterler
- **Ad** — yaş, görünüş, konuşma biçimi, sırları, neyi asla yapmaz.

## Mekânlar
- **Mekân** — dönem, ışık, ses, kimin alanı.

## Objeler ve devamlılık
- **Obje** — kimde, hangi bölümde ne oldu (ör. ceket: 3. bölümde sol kolu yırtıldı).

## Kurallar ve zaman çizelgesi
- Evrenin kuralları, olayların sırası.
`;

export function readBible(projectId: string): string {
  try {
    return fs.readFileSync(/*turbopackIgnore: true*/ path.join(roomDir(projectId), "series_bible.md"), "utf8");
  } catch {
    return "";
  }
}

export function writeBible(projectId: string, text: string): void {
  const file = path.join(roomDir(projectId), "series_bible.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${Date.now()}.tmp`;
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, text, "utf8");
  fs.renameSync(tmp, file);
}
