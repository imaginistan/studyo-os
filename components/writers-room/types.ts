/** Yazı Odası istemci tipleri (sunucudaki lib/writers-room ile aynı biçim). */
export interface Writer {
  id: string;
  name: string;
}
export interface RoomConfig {
  writers: Writer[];
  episodes: { n: number; title: string }[];
  autoContinuity: boolean;
}
export type SceneStatus = "taslak" | "cila" | "onayli";
export type NoteKind = "yorum" | "alternatif" | "tempo";
export interface SceneNote {
  id: string;
  author: string;
  kind: NoteKind;
  line: number;
  anchor: string;
  text: string;
  suggestion?: string;
  status: "acik" | "kabul" | "kapandi";
  createdAt: string;
  resolvedBy?: string;
}
export interface ContinuityWarning {
  kind: "karakter" | "mekan" | "obje" | "zaman" | "diger";
  line?: number | null;
  issue: string;
  suggestion?: string;
  verdict?: "hakli" | "yanlis";
  verdict_by?: string;
}
export interface Continuity {
  state: "bekliyor" | "denetleniyor" | "tamam" | "hata" | "kapali";
  checked_hash?: string;
  checked_at?: string;
  model?: string;
  warnings: ContinuityWarning[];
  error?: string;
}
export interface Editor {
  name: string;
  since: string;
  heartbeat_at: string;
}
export interface Scene {
  episode: number;
  scene: number;
  title: string;
  beat_id?: string | null;
  owner: string;
  status: SceneStatus;
  content: string;
  version: number;
  version_hash: string;
  active_editor: Editor | null;
  updated_by: string | null;
  updated_at: string;
  notes: SceneNote[];
  continuity: Continuity;
}
export type SceneSummary = Omit<Scene, "content" | "notes"> & { lines: number; openNotes: number; preview: string };
export interface BeatCard {
  id: string;
  episode: number;
  order: number;
  title: string;
  note: string;
  owner: string;
  scene?: number | null;
  createdBy: string;
  updatedAt: string;
}
export interface Overview {
  config: RoomConfig;
  bible: string;
  bibleIsTemplate: boolean;
  scenes: SceneSummary[];
  beats: BeatCard[];
  leaseMs: number;
  conflicts: SyncConflict[];
  roomId: string;
  otherRooms: { roomId: string; title: string; scenes: number }[];
  lanUrls: string[];
}
export interface SyncConflict {
  file: string;
  kind: "scene" | "beat" | "bible" | "other";
  episode?: number;
  scene?: number;
  modifiedAt: string;
}
export interface Contribution {
  id: string;
  timestamp: string;
  episode: number | null;
  scene: number | null;
  author: string;
  action_type: string;
  lines_added: number;
  lines_modified: number;
  lines_removed?: number;
  summary: string;
}
export interface AuthorTotals {
  author: string;
  actions: number;
  lines_added: number;
  lines_modified: number;
  scenes: number;
  byAction: Record<string, number>;
}

export const sceneKey = (ep: number, sc: number) => `${ep}_${sc}`;

/** Sahiplik renkleri: 1. yazar kil, 2. yazar adaçayı, ortak hardal, ajanlar soluk. */
export function ownerTone(owner: string, writers: Writer[]): { chip: string; bar: string; label: string } {
  const i = writers.findIndex((w) => w.id === owner || w.name === owner);
  if (i === 0) return { chip: "border-accent/60 text-accent", bar: "bg-accent", label: writers[0].name };
  if (i === 1) return { chip: "border-sage/60 text-sage", bar: "bg-sage", label: writers[1].name };
  if (i > 1) return { chip: "border-ink/40 text-ink", bar: "bg-ink/70", label: writers[i].name };
  if (owner === "ortak") return { chip: "border-ochre/60 text-ochre", bar: "bg-ochre", label: "" };
  return { chip: "border-line text-ink-muted", bar: "bg-ink-muted/60", label: owner };
}
