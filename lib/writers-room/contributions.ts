/**
 * Katkı Defteri (Attribution Ledger): iki senaristin ve ajanların emeği satır satır görünür.
 * data/yazi-odasi/<proje>/contributions.json — kayıtlar yalnızca eklenir, hiç silinmez.
 */
import path from "node:path";
import { newId, now, readJson, roomDir, writeJson } from "./store";

export type ActionType =
  | "draft"
  | "dialogue_polish"
  | "structural_edit"
  | "continuity_fix"
  /** Beat Sheet kartı ekleme / taşıma / düzenleme */
  | "beat_sheet"
  /** Çapraz cila notu (yorum, alternatif diyalog, tempo) */
  | "review_note"
  /** Sahnenin onaylanması */
  | "approval"
  /** @continuity_supervisor denetimi (satır değiştirmez) */
  | "continuity_check";

export const ACTION_TYPES: ActionType[] = [
  "draft",
  "dialogue_polish",
  "structural_edit",
  "continuity_fix",
  "beat_sheet",
  "review_note",
  "approval",
  "continuity_check",
];
/** Yazarın kayıt sırasında seçebileceği türler */
export const WRITE_ACTIONS: ActionType[] = ["draft", "dialogue_polish", "structural_edit", "continuity_fix"];

export interface Contribution {
  id: string;
  timestamp: string;
  episode: number | null;
  scene: number | null;
  /** "Esat" | "Argiş" | "@head_writer" … */
  author: string;
  action_type: ActionType;
  lines_added: number;
  lines_modified: number;
  lines_removed?: number;
  summary: string;
  /** Kaydın ait olduğu sahne sürümü (varsa) */
  version_hash?: string;
}

const file = (projectId: string) => path.join(roomDir(projectId), "contributions.json");

export function listContributions(projectId: string): Contribution[] {
  const d = readJson<Contribution[] | { contributions?: Contribution[] }>(file(projectId), []);
  return Array.isArray(d) ? d : (d.contributions ?? []);
}

/** Çağıran, store.serial() içinde olmalı (aynı anda iki ekleme birbirini ezmesin). */
export function addContribution(projectId: string, c: Omit<Contribution, "id" | "timestamp">): Contribution {
  const row: Contribution = { id: `contrib_${newId()}`, timestamp: now(), ...c };
  const all = listContributions(projectId);
  all.push(row);
  writeJson(file(projectId), all);
  return row;
}

export interface AuthorTotals {
  author: string;
  actions: number;
  lines_added: number;
  lines_modified: number;
  scenes: number;
  byAction: Partial<Record<ActionType, number>>;
}

export function summarize(rows: Contribution[]) {
  const by = new Map<string, AuthorTotals & { sceneSet: Set<string> }>();
  /** bölüm → yazar → satır (eklenen + değiştirilen) */
  const episodes = new Map<number, Record<string, number>>();
  for (const r of rows) {
    const a = by.get(r.author) ?? { author: r.author, actions: 0, lines_added: 0, lines_modified: 0, scenes: 0, byAction: {}, sceneSet: new Set() };
    a.actions++;
    a.lines_added += r.lines_added || 0;
    a.lines_modified += r.lines_modified || 0;
    a.byAction[r.action_type] = (a.byAction[r.action_type] ?? 0) + 1;
    if (r.episode != null && r.scene != null && (r.lines_added || r.lines_modified)) a.sceneSet.add(`${r.episode}.${r.scene}`);
    by.set(r.author, a);
    if (r.episode != null) {
      const e = episodes.get(r.episode) ?? {};
      e[r.author] = (e[r.author] ?? 0) + (r.lines_added || 0) + (r.lines_modified || 0);
      episodes.set(r.episode, e);
    }
  }
  return {
    authors: [...by.values()]
      .map(({ sceneSet, ...a }) => ({ ...a, scenes: sceneSet.size }))
      .sort((x, y) => y.lines_added + y.lines_modified - (x.lines_added + x.lines_modified) || y.actions - x.actions),
    episodes: [...episodes.entries()].sort((a, b) => a[0] - b[0]).map(([n, lines]) => ({ episode: n, lines })),
  };
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Sektörde açılabilir CSV döküm (Excel Türkçe karakterler için UTF-8 BOM ile). */
export function toCsv(rows: Contribution[]): string {
  const head = ["id", "timestamp", "episode", "scene", "author", "action_type", "lines_added", "lines_modified", "lines_removed", "summary", "version_hash"];
  const lines = rows.map((r) => head.map((h) => csvCell((r as unknown as Record<string, unknown>)[h])).join(","));
  return "﻿" + [head.join(","), ...lines].join("\r\n") + "\r\n";
}
