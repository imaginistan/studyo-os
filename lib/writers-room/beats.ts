/**
 * Ortak Beat Sheet panosu: diyalogdan önce 14 bölümün sahne akışı kartlarla kurulur.
 * Pano işlemleri (ekle / taşı / düzenle / sil) sunucuda tek tek uygulanır; her işlem Katkı Defteri'ne
 * "beat_sheet" olarak düşer.
 *
 * Her kart kendi dosyasında durur (beats/<kart-id>.json) ve sırası kesirli bir sayıdır: bir kartı taşımak
 * yalnızca o kartın dosyasını değiştirir. Klasör iki bilgisayar arasında eşitlendiğinde iki yazar
 * farklı kartlarla oynarken hiçbir dosya çakışmaz.
 */
import fs from "node:fs";
import path from "node:path";
import { emit } from "@/lib/studio/events";
import { UserError } from "@/lib/studio/service";
import { addContribution } from "./contributions";
import { OWNER_SHARED, newId, now, readJson, roomDir, serial, writeJson } from "./store";

export interface BeatCard {
  id: string;
  episode: number;
  order: number;
  title: string;
  note: string;
  /** yazar kimliği (ör. "esat", "argis") ya da "ortak" */
  owner: string;
  /** Bu karttan açılan sahne (varsa) */
  scene?: number | null;
  /** Silinen kart dosyası eşitleme sırasında geri gelmesin diye silinmiş olarak işaretlenir */
  deleted?: boolean;
  createdBy: string;
  updatedAt: string;
}

const dir = (projectId: string) => path.join(roomDir(projectId), "beats");
const legacy = (projectId: string) => path.join(roomDir(projectId), "beats.json");
const cardFile = (projectId: string, id: string) => {
  if (!/^[A-Za-z0-9-]{8,60}$/.test(id)) throw new UserError("Geçersiz kart kimliği.");
  return path.join(dir(projectId), `${id}.json`);
};

/** İlk sürümdeki tek dosyalı panoyu (beats.json) kart dosyalarına bir kez taşır. */
function migrate(projectId: string) {
  const old = readJson<{ cards?: BeatCard[] } | null>(legacy(projectId), null);
  if (!old) return;
  for (const c of old.cards ?? []) writeJson(cardFile(projectId, c.id), c);
  fs.renameSync(legacy(projectId), `${legacy(projectId)}.tasindi`);
}

export function listBeats(projectId: string): BeatCard[] {
  const cards: BeatCard[] = [];
  let names: string[] = [];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ dir(projectId)).filter((f) => /^[A-Za-z0-9-]+\.json$/.test(f));
  } catch {}
  for (const f of names) {
    const c = readJson<BeatCard | null>(path.join(dir(projectId), f), null);
    if (c?.id && !c.deleted) cards.push(c);
  }
  // Eski tek dosya henüz taşınmadıysa okurken de görünsün
  if (!names.length) cards.push(...(readJson<{ cards?: BeatCard[] }>(legacy(projectId), {}).cards ?? []));
  return cards.sort((a, b) => a.episode - b.episode || a.order - b.order || a.id.localeCompare(b.id));
}

const save = (projectId: string, c: BeatCard) => writeJson(cardFile(projectId, c.id), c);

/** Hedef sütunda `index` konumuna düşen kesirli sıra (komşuların ortası). */
function orderAt(cards: BeatCard[], episode: number, index: number, exclude?: string): number {
  const col = cards.filter((x) => x.episode === episode && x.id !== exclude).sort((a, b) => a.order - b.order);
  const i = Math.max(0, Math.min(index, col.length));
  const prev = col[i - 1]?.order;
  const next = col[i]?.order;
  if (prev == null && next == null) return 1;
  if (prev == null) return next! - 1;
  if (next == null) return prev + 1;
  return (prev + next) / 2;
}

export type BeatOp =
  | { op: "add"; episode: number; title: string; note?: string; owner?: string }
  | { op: "update"; id: string; title?: string; note?: string; owner?: string; scene?: number | null }
  | { op: "move"; id: string; episode: number; index: number }
  | { op: "delete"; id: string };

export async function applyBeatOp(projectId: string, author: string, o: BeatOp): Promise<BeatCard[]> {
  return serial(projectId, () => {
    migrate(projectId);
    const cards = listBeats(projectId);
    let summary = "";
    let episode: number | null = null;
    if (o.op === "add") {
      const title = (o.title ?? "").trim();
      if (!title) throw new UserError("Kartın bir başlığı olmalı.");
      const order = orderAt(cards, o.episode, Number.MAX_SAFE_INTEGER);
      save(projectId, { id: newId(), episode: o.episode, order, title, note: (o.note ?? "").trim(), owner: o.owner || OWNER_SHARED, scene: null, createdBy: author, updatedAt: now() });
      summary = `Beat eklendi: ${title}`;
      episode = o.episode;
    } else {
      const c = cards.find((x) => x.id === o.id);
      if (!c) throw new UserError("Kart bulunamadı (öbür yazar silmiş olabilir).", 404);
      episode = c.episode;
      if (o.op === "update") {
        const parts: string[] = [];
        if (o.title != null && o.title.trim() && o.title.trim() !== c.title) (c.title = o.title.trim()), parts.push("başlık");
        if (o.note != null && o.note.trim() !== c.note) (c.note = o.note.trim()), parts.push("not");
        if (o.owner && o.owner !== c.owner) (c.owner = o.owner), parts.push("sahiplik");
        if (o.scene !== undefined) c.scene = o.scene;
        c.updatedAt = now();
        save(projectId, c);
        summary = parts.length ? `Beat düzenlendi (${parts.join(", ")}): ${c.title}` : "";
      } else if (o.op === "move") {
        const from = c.episode;
        c.order = orderAt(cards, o.episode, o.index, c.id);
        c.episode = o.episode;
        c.updatedAt = now();
        save(projectId, c);
        summary = from !== o.episode ? `Beat ${from}. bölümden ${o.episode}. bölüme taşındı: ${c.title}` : "";
        episode = o.episode;
      } else {
        save(projectId, { ...c, deleted: true, updatedAt: now() });
        summary = `Beat silindi: ${c.title}`;
      }
    }
    // Bölüm içi sıralama defteri kalabalıklaştırmasın: yalnızca anlamlı işlemler yazılır
    if (summary) {
      addContribution(projectId, { episode, scene: null, author, action_type: "beat_sheet", lines_added: 0, lines_modified: 0, summary });
      emit({ type: "writers_room", projectId, what: "contrib" });
    }
    emit({ type: "writers_room", projectId, what: "beats", by: author });
    return listBeats(projectId);
  });
}
