/**
 * Sahne dosyaları ve iyimser kilitleme.
 *
 * - Her kayıt, yazarın düzenlemeye başladığı sürümün `version_hash`'ini taşır. Dosyadaki hash farklıysa
 *   (bu arada öbür yazar kaydetmiş) kayıt reddedilir (409) ve arayüz yan yana birleştirme ekranını açar.
 * - `active_editor` yumuşak bir kilittir: düzenleyen yazar 30 sn'de bir nabız gönderir; 90 sn nabız gelmezse
 *   kilit kendiliğinden düşer (kapanan sekme ya da çekilen USB sahneyi kilitli bırakmaz).
 */
import fs from "node:fs";
import path from "node:path";
import { emit } from "@/lib/studio/events";
import { UserError } from "@/lib/studio/service";
import { lineStats } from "./diff";
import { addContribution, WRITE_ACTIONS, type ActionType } from "./contributions";
import {
  OWNER_SHARED,
  hashScene,
  newId,
  now,
  readJson,
  roomDir,
  sceneFile,
  serial,
  writeJson,
  type NoteKind,
  type Scene,
  type SceneStatus,
} from "./store";

export const LEASE_MS = 90_000;

const scenesDir = (projectId: string) => path.join(roomDir(projectId), "sahneler");
const fileOf = (projectId: string, ep: number, sc: number) => path.join(scenesDir(projectId), sceneFile(ep, sc));

export function leaseAlive(s: Pick<Scene, "active_editor">): boolean {
  return !!s.active_editor && Date.now() - Date.parse(s.active_editor.heartbeat_at) < LEASE_MS;
}

function normalize(s: Scene): Scene {
  s.notes ??= [];
  s.continuity ??= { state: "bekliyor", warnings: [] };
  s.status ??= "taslak";
  s.owner ??= OWNER_SHARED;
  if (s.active_editor && !leaseAlive(s)) s.active_editor = null;
  return s;
}

export function readScene(projectId: string, ep: number, sc: number): Scene | null {
  const s = readJson<Scene | null>(fileOf(projectId, ep, sc), null);
  return s ? normalize(s) : null;
}

function mustRead(projectId: string, ep: number, sc: number): Scene {
  const s = readScene(projectId, ep, sc);
  if (!s) throw new UserError("Sahne bulunamadı. Silinmiş ya da başka bir klasöre taşınmış olabilir.", 404);
  return s;
}

function write(projectId: string, s: Scene): void {
  writeJson(fileOf(projectId, s.episode, s.scene), s);
}

export type SceneSummary = Omit<Scene, "content" | "notes"> & { lines: number; openNotes: number; preview: string };

export function listScenes(projectId: string): SceneSummary[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ scenesDir(projectId)).filter((f) => /^episode_\d+_scene_\d+\.json$/.test(f));
  } catch {
    return [];
  }
  const out: SceneSummary[] = [];
  for (const f of names) {
    const s = readJson<Scene | null>(path.join(scenesDir(projectId), f), null);
    if (!s) continue;
    const { content, notes, ...rest } = normalize(s);
    out.push({
      ...rest,
      lines: content.split("\n").filter((l) => l.trim()).length,
      openNotes: notes.filter((n) => n.status === "acik").length,
      preview: content.replace(/\s+/g, " ").slice(0, 160),
    });
  }
  return out.sort((a, b) => a.episode - b.episode || a.scene - b.scene);
}

const notify = (projectId: string, what: "scene" | "lock" | "continuity", s: Scene, by?: string) =>
  emit({ type: "writers_room", projectId, what, key: `${s.episode}_${s.scene}`, by });

/* ---------------- Oluşturma ---------------- */

export async function createScene(
  projectId: string,
  input: { episode: number; title: string; author: string; owner?: string; beatId?: string | null; content?: string },
): Promise<Scene> {
  if (!Number.isInteger(input.episode) || input.episode < 1 || input.episode > 200) throw new UserError("Geçersiz bölüm numarası.");
  return serial(projectId, () => {
    const existing = listScenes(projectId).filter((s) => s.episode === input.episode);
    const scene = existing.reduce((m, s) => Math.max(m, s.scene), 0) + 1;
    const title = input.title.trim() || `Sahne ${scene}`;
    const content = input.content ?? "";
    const t = now();
    const s: Scene = {
      episode: input.episode,
      scene,
      title,
      beat_id: input.beatId ?? null,
      owner: input.owner || OWNER_SHARED,
      status: "taslak",
      content,
      version: 1,
      version_hash: hashScene({ title, content }),
      active_editor: null,
      updated_by: input.author,
      updated_at: t,
      created_at: t,
      notes: [],
      continuity: { state: "bekliyor", warnings: [] },
    };
    write(projectId, s);
    if (content.trim()) {
      const st = lineStats("", content);
      addContribution(projectId, {
        episode: s.episode,
        scene: s.scene,
        author: input.author,
        action_type: "draft",
        lines_added: st.added,
        lines_modified: 0,
        summary: `Sahne açıldı: ${title}`,
        version_hash: s.version_hash,
      });
      emit({ type: "writers_room", projectId, what: "contrib" });
    }
    notify(projectId, "scene", s, input.author);
    return s;
  });
}

/* ---------------- Kayıt (iyimser kilit) ---------------- */

export class ConflictError extends UserError {
  constructor(public current: Scene) {
    super("Bu sahne sen düzenlerken kaydedildi. Farkları birleştirip yeniden kaydet.", 409);
  }
}

export async function saveScene(
  projectId: string,
  ep: number,
  sc: number,
  input: { author: string; baseHash: string; content: string; title?: string; actionType?: ActionType; summary?: string },
): Promise<{ scene: Scene; contribution: unknown | null }> {
  return serial(projectId, () => {
    const cur = mustRead(projectId, ep, sc);
    if (cur.version_hash !== input.baseHash) throw new ConflictError(cur);
    const title = (input.title ?? cur.title).trim() || cur.title;
    const content = input.content.replace(/\r\n/g, "\n");
    const hash = hashScene({ title, content });
    if (hash === cur.version_hash) return { scene: cur, contribution: null };

    const st = lineStats(cur.content, content);
    const action: ActionType =
      input.actionType && WRITE_ACTIONS.includes(input.actionType) ? input.actionType : cur.content.trim() ? "structural_edit" : "draft";
    const next: Scene = {
      ...cur,
      title,
      content,
      version: cur.version + 1,
      version_hash: hash,
      updated_by: input.author,
      updated_at: now(),
      // Metin değişti: onaylı sahne yeniden cilaya döner, süreklilik yeniden denetlenecek
      status: cur.status === "onayli" ? "cila" : cur.status,
      continuity: { ...cur.continuity, state: cur.continuity.state === "kapali" ? "kapali" : "bekliyor" },
      notes: reanchor(cur.notes, content),
    };
    write(projectId, next);
    const contribution =
      st.added || st.modified || st.removed || title !== cur.title
        ? addContribution(projectId, {
            episode: ep,
            scene: sc,
            author: input.author,
            action_type: action,
            lines_added: st.added,
            lines_modified: st.modified,
            lines_removed: st.removed,
            summary: (input.summary ?? "").trim() || autoSummary(action, title, st),
            version_hash: hash,
          })
        : null;
    notify(projectId, "scene", next, input.author);
    if (contribution) emit({ type: "writers_room", projectId, what: "contrib" });
    return { scene: next, contribution };
  });
}

function autoSummary(action: ActionType, title: string, st: { added: number; modified: number; removed: number }): string {
  const verb: Record<string, string> = {
    draft: "Taslak yazıldı",
    dialogue_polish: "Diyalog cilalandı",
    structural_edit: "Yapı düzenlendi",
    continuity_fix: "Süreklilik düzeltildi",
  };
  return `${verb[action] ?? "Düzenlendi"}: ${title} (+${st.added} / ~${st.modified}${st.removed ? ` / −${st.removed}` : ""})`;
}

/** Satırlar kaydıysa notların bağlandığı satırı metninden yeniden bul (en yakın eşleşme). */
function reanchor(notes: Scene["notes"], content: string): Scene["notes"] {
  const lines = content.split("\n");
  return notes.map((n) => {
    if (lines[n.line] === n.anchor) return n;
    let best = -1;
    for (let i = 0; i < lines.length; i++)
      if (lines[i] === n.anchor && (best < 0 || Math.abs(i - n.line) < Math.abs(best - n.line))) best = i;
    return best >= 0 ? { ...n, line: best } : { ...n, line: Math.min(n.line, Math.max(0, lines.length - 1)) };
  });
}

/* ---------------- Yumuşak kilit (active_editor) ---------------- */

export async function lease(projectId: string, ep: number, sc: number, author: string, op: "acquire" | "beat" | "release", force = false) {
  return serial(projectId, () => {
    const cur = mustRead(projectId, ep, sc);
    const held = leaseAlive(cur) ? cur.active_editor : null;
    if (op === "release") {
      if (held?.name === author) {
        cur.active_editor = null;
        write(projectId, cur);
        notify(projectId, "lock", cur, author);
      }
      return { scene: cur, holder: cur.active_editor };
    }
    if (held && held.name !== author && !force) return { scene: cur, holder: held, blocked: true };
    const t = now();
    const changed = !held || held.name !== author;
    cur.active_editor = { name: author, since: changed ? t : held!.since, heartbeat_at: t };
    write(projectId, cur);
    if (changed) notify(projectId, "lock", cur, author);
    return { scene: cur, holder: cur.active_editor };
  });
}

/* ---------------- Çapraz cila notları ---------------- */

export async function addNote(
  projectId: string,
  ep: number,
  sc: number,
  input: { author: string; kind: NoteKind; line: number; text: string; suggestion?: string },
) {
  if (!["yorum", "alternatif", "tempo"].includes(input.kind)) throw new UserError("Geçersiz not türü.");
  if (!input.text.trim() && !input.suggestion?.trim()) throw new UserError("Not boş olamaz.");
  return serial(projectId, () => {
    const cur = mustRead(projectId, ep, sc);
    const lines = cur.content.split("\n");
    const line = Math.max(0, Math.min(Math.floor(input.line), Math.max(0, lines.length - 1)));
    const note = {
      id: newId(),
      author: input.author,
      kind: input.kind,
      line,
      anchor: lines[line] ?? "",
      text: input.text.trim(),
      suggestion: input.kind === "alternatif" ? (input.suggestion ?? "").replace(/\r\n/g, "\n") : undefined,
      status: "acik" as const,
      createdAt: now(),
    };
    cur.notes.push(note);
    // Notlar metni değiştirmez: version_hash aynı kalır, düzenleyen yazarın kaydı çakışmaz
    write(projectId, cur);
    addContribution(projectId, {
      episode: ep,
      scene: sc,
      author: input.author,
      action_type: "review_note",
      lines_added: 0,
      lines_modified: 0,
      summary: `${input.kind === "alternatif" ? "Alternatif diyalog önerisi" : input.kind === "tempo" ? "Tempo notu" : "Cila notu"}: ${(note.text || note.suggestion || "").slice(0, 90)}`,
    });
    notify(projectId, "scene", cur, input.author);
    emit({ type: "writers_room", projectId, what: "contrib" });
    return cur;
  });
}

/**
 * Notu kapat ya da (alternatif öneriyse) kabul et. Kabul, satırı önerilen metinle değiştirir;
 * katkı öneriyi yazana "dialogue_polish" olarak yazılır: kelimeler onun.
 */
export async function resolveNote(projectId: string, ep: number, sc: number, input: { author: string; noteId: string; accept: boolean }) {
  return serial(projectId, () => {
    const cur = mustRead(projectId, ep, sc);
    const n = cur.notes.find((x) => x.id === input.noteId);
    if (!n) throw new UserError("Not bulunamadı.", 404);
    if (n.status !== "acik") return cur;
    n.resolvedBy = input.author;
    n.resolvedAt = now();
    if (!input.accept || n.kind !== "alternatif" || n.suggestion == null) {
      n.status = input.accept ? "kabul" : "kapandi";
      write(projectId, cur);
      notify(projectId, "scene", cur, input.author);
      return cur;
    }
    if (leaseAlive(cur) && cur.active_editor!.name !== input.author)
      throw new UserError(`${cur.active_editor!.name} şu an bu sahneyi düzenliyor; öneriyi o bitirince kabul et.`, 423);
    const lines = cur.content.split("\n");
    const idx = lines[n.line] === n.anchor ? n.line : lines.indexOf(n.anchor);
    if (idx < 0) throw new UserError("Önerinin bağlı olduğu satır değişmiş. Öneriyi elle uygula ve notu kapat.", 409);
    const before = cur.content;
    lines.splice(idx, 1, ...n.suggestion.split("\n"));
    cur.content = lines.join("\n");
    cur.version += 1;
    cur.version_hash = hashScene(cur);
    cur.updated_by = n.author;
    cur.updated_at = now();
    cur.continuity = { ...cur.continuity, state: cur.continuity.state === "kapali" ? "kapali" : "bekliyor" };
    n.status = "kabul";
    cur.notes = reanchor(cur.notes, cur.content);
    write(projectId, cur);
    const st = lineStats(before, cur.content);
    addContribution(projectId, {
      episode: ep,
      scene: sc,
      author: n.author,
      action_type: "dialogue_polish",
      lines_added: st.added,
      lines_modified: st.modified,
      lines_removed: st.removed,
      summary: `Alternatif diyalog kabul edildi (${input.author} onayladı): ${n.suggestion.split("\n")[0].slice(0, 80)}`,
      version_hash: cur.version_hash,
    });
    notify(projectId, "scene", cur, input.author);
    emit({ type: "writers_room", projectId, what: "contrib" });
    return cur;
  });
}

/* ---------------- Durum: taslak → cila → onaylı ---------------- */

export async function setStatus(projectId: string, ep: number, sc: number, author: string, status: SceneStatus, owner?: string) {
  if (!["taslak", "cila", "onayli"].includes(status)) throw new UserError("Geçersiz durum.");
  return serial(projectId, () => {
    const cur = mustRead(projectId, ep, sc);
    const was = cur.status;
    cur.status = status;
    if (owner) cur.owner = owner;
    write(projectId, cur);
    if (status === "onayli" && was !== "onayli") {
      addContribution(projectId, {
        episode: ep,
        scene: sc,
        author,
        action_type: "approval",
        lines_added: 0,
        lines_modified: 0,
        summary: `Sahne onaylandı: ${cur.title} (sürüm ${cur.version})`,
        version_hash: cur.version_hash,
      });
      emit({ type: "writers_room", projectId, what: "contrib" });
    }
    notify(projectId, "scene", cur, author);
    return cur;
  });
}

/** Süreklilik sonucunu yaz (yalnızca metin hâlâ aynı sürümdeyse). */
export async function patchContinuity(projectId: string, ep: number, sc: number, fn: (s: Scene) => Scene["continuity"] | null) {
  return serial(projectId, () => {
    const cur = readScene(projectId, ep, sc);
    if (!cur) return null;
    const c = fn(cur);
    if (!c) return cur;
    cur.continuity = c;
    write(projectId, cur);
    notify(projectId, "continuity", cur);
    return cur;
  });
}
