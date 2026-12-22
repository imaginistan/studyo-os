/**
 * Harcama defteri: ücretli API çağrıları (Claude, fal.ai) tahmini dolar karşılığıyla
 * data/harcama.jsonl dosyasına yazılır. Ücretsiz motorlar (Ollama, Hugging Face, Edge-TTS, FFmpeg) yazılmaz.
 * Fiyatlar Aralık 2026 liste fiyatlarıdır; faturanın kesin hali sağlayıcının panelindedir.
 */
import fs from "node:fs";
import path from "node:path";
import { paths } from "@/lib/paths";

const FILE = path.join(path.dirname(paths.db), "harcama.jsonl");

/** Milyon token başına dolar: [girdi, çıktı] */
const CLAUDE_PRICES: Record<string, [number, number]> = {
  "claude-opus-5-6": [4, 20],
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export interface CostEntry {
  at: string;
  kind: "llm" | "image" | "video";
  model: string;
  usd: number;
  detail?: string;
  projectId?: string | null;
}

export function claudeCost(modelId: string, inputTokens = 0, outputTokens = 0): number | null {
  const p = CLAUDE_PRICES[modelId];
  if (!p) return null;
  return (inputTokens * p[0] + outputTokens * p[1]) / 1_000_000;
}

export function recordCost(e: Omit<CostEntry, "at">) {
  try {
    fs.appendFileSync(FILE, JSON.stringify({ at: new Date().toISOString(), ...e }) + "\n");
  } catch (err) {
    console.warn("[Stüdyo OS] Harcama defterine yazılamadı:", (err as Error).message);
  }
}

export function costSummary() {
  let rows: CostEntry[] = [];
  try {
    rows = fs
      .readFileSync(FILE, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as CostEntry);
  } catch {
    return { month: 0, total: 0, llm: 0, image: 0, video: 0, count: 0, last: [] as CostEntry[] };
  }
  const ym = new Date().toISOString().slice(0, 7);
  const month = rows.filter((r) => r.at.startsWith(ym));
  const sum = (xs: CostEntry[]) => Math.round(xs.reduce((s, r) => s + r.usd, 0) * 10000) / 10000;
  return {
    month: sum(month),
    total: sum(rows),
    llm: sum(month.filter((r) => r.kind === "llm")),
    image: sum(month.filter((r) => r.kind === "image")),
    video: sum(month.filter((r) => r.kind === "video")),
    count: month.length,
    last: rows.slice(-8).reverse(),
  };
}
