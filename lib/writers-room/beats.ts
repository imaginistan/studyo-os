/**
 * Ortak Beat Sheet panosu: diyalogdan önce 14 bölümün sahne akışı kartlarla kurulur.
 * Pano işlemleri (ekle / taşı / düzenle / sil) sunucuda tek tek uygulanır; iki yazar aynı anda
 * farklı kartlarla oynarsa birbirini ezmez. Her işlem Katkı Defteri'ne "beat_sheet" olarak düşer.
 */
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
  createdBy: string;
  updatedAt: string;
}

const file = (projectId: string) => path.join(roomDir(projectId), "beats.json");

export function listBeats(projectId: string): BeatCard[] {
  const d = readJson<{ cards?: BeatCard[] }>(file(projectId), {});
  return (d.cards ?? []).sort((a, b) => a.episode - b.episode || a.order - b.order);
}

function save(projectId: string, cards: BeatCard[]) {
  writeJson(file(projectId), { cards, updated_at: now() });
}

/** Bölüm içindeki sırayı 0..n olarak yeniden numaralar. */
function renumber(cards: BeatCard[], episode: number) {
  cards
    .filter((c) => c.episode === episode)
    .sort((a, b) => a.order - b.order)
    .forEach((c, i) => (c.order = i));
}

export type BeatOp =
  | { op: "add"; episode: number; title: string; note?: string; owner?: string }
  | { op: "update"; id: string; title?: string; note?: string; owner?: string; scene?: number | null }
  | { op: "move"; id: string; episode: number; index: number }
  | { op: "delete"; id: string };

export async function applyBeatOp(projectId: string, author: string, o: BeatOp): Promise<BeatCard[]> {
  return serial(projectId, () => {
    const cards = listBeats(projectId);
    let summary = "";
    let episode: number | null = null;
    if (o.op === "add") {
      const title = (o.title ?? "").trim();
      if (!title) throw new UserError("Kartın bir başlığı olmalı.");
      const order = cards.filter((c) => c.episode === o.episode).length;
      cards.push({ id: newId(), episode: o.episode, order, title, note: (o.note ?? "").trim(), owner: o.owner || OWNER_SHARED, scene: null, createdBy: author, updatedAt: now() });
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
        summary = parts.length ? `Beat düzenlendi (${parts.join(", ")}): ${c.title}` : "";
      } else if (o.op === "move") {
        const from = c.episode;
        c.episode = o.episode;
        const sibs = cards.filter((x) => x.episode === o.episode && x.id !== c.id).sort((a, b) => a.order - b.order);
        sibs.splice(Math.max(0, Math.min(o.index, sibs.length)), 0, c);
        sibs.forEach((x, i) => (x.order = i));
        if (from !== o.episode) renumber(cards, from);
        c.updatedAt = now();
        summary = from !== o.episode ? `Beat ${from}. bölümden ${o.episode}. bölüme taşındı: ${c.title}` : "";
        episode = o.episode;
      } else {
        cards.splice(cards.indexOf(c), 1);
        renumber(cards, c.episode);
        summary = `Beat silindi: ${c.title}`;
      }
    }
    save(projectId, cards);
    // Bölüm içi sıralama defteri kalabalıklaştırmasın: yalnızca anlamlı işlemler yazılır
    if (summary) {
      addContribution(projectId, { episode, scene: null, author, action_type: "beat_sheet", lines_added: 0, lines_modified: 0, summary });
      emit({ type: "writers_room", projectId, what: "contrib" });
    }
    emit({ type: "writers_room", projectId, what: "beats", by: author });
    return listBeats(projectId);
  });
}
