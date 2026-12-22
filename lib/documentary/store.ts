/**
 * Belgesel Masası durumunun saklandığı yer (SQLite, proje başına tek satır) ve malzeme klasörü.
 */
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { DATA_DIR } from "@/lib/paths";
import { emit } from "@/lib/studio/events";
import type { DeskState } from "./types";

/** Tek tıkla film yolları kaynak ve olgu kapılarını atlardı; belgeselde kapalıdır. */
export const DOCUMENTARY_ONLY = "Belgesel projesinde film Belgesel Masası'ndan kurulur: kaynak, rıza ve olgu kapıları orada denetlenir.";

export function isDocumentary(projectId: string): boolean {
  return getDb().select({ t: schema.projects.type }).from(schema.projects).where(eq(schema.projects.id, projectId)).get()?.t === "documentary";
}

const empty = (): DeskState => ({
  topic: "",
  tasks: {},
  card: null,
  claims: [],
  materials: [],
  noMaterial: false,
  gates: { kaynak: null, haklar: null },
  skipExtra: false,
  segments: [],
  facts: { results: {}, asked: [], approvedHash: null },
  color: null,
  musicId: null,
  film: null,
  finalApproval: null,
  render: null,
  parsed: {},
  parseError: {},
});

export function readState(projectId: string): DeskState {
  const row = getDb().select().from(schema.documentaries).where(eq(schema.documentaries.projectId, projectId)).get();
  return { ...empty(), ...((row?.stateJson as Partial<DeskState>) ?? {}) };
}

/** Oku-değiştir-yaz tek eşzamanlı adımdır: arada başka bir istek araya giremez. */
export function mutate(projectId: string, fn: (s: DeskState) => void): DeskState {
  const s = readState(projectId);
  fn(s);
  getDb()
    .insert(schema.documentaries)
    .values({ projectId, stateJson: s })
    .onConflictDoUpdate({ target: schema.documentaries.projectId, set: { stateJson: s, updatedAt: new Date().toISOString() } })
    .run();
  emit({ type: "documentary", projectId });
  return s;
}

export function materialDir(projectId: string): string {
  return path.join(DATA_DIR, "belgesel", path.basename(projectId));
}
export const materialPath = (projectId: string, file: string) => path.join(materialDir(projectId), path.basename(file));
