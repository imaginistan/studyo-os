/**
 * Üç yollu birleştirme: ortak taban (yazarın düzenlemeye başladığı sürüm), benim metnim ve
 * bu arada kaydedilmiş metin (öbür yazarın). Yalnızca bir tarafın değiştirdiği parçalar kendiliğinden
 * seçilir; iki tarafın da değiştirdiği parçalar "çakışma" olarak işaretlenir ve yazar seçer.
 */
import { diffLines, type DiffOp } from "@/lib/writers-room/diff";

export type Choice = "mine" | "theirs" | "both";
export interface MergeHunk {
  theirs: string[];
  mine: string[];
  conflict: boolean;
  choice: Choice;
  /** parçadan önceki birkaç ortak satır (bağlam) */
  context: string[];
}
export type MergeItem = { kind: "eq"; line: string } | { kind: "hunk"; i: number };

export function buildMerge(base: string, mine: string, theirs: string): { items: MergeItem[]; hunks: MergeHunk[] } {
  const theirsChanged = new Set(diffLines(base, theirs).filter((o) => o.t === "ins").map((o) => o.b!));
  const mineChanged = new Set(diffLines(base, mine).filter((o) => o.t === "ins").map((o) => o.b!));
  const ops = diffLines(theirs, mine);
  const items: MergeItem[] = [];
  const hunks: MergeHunk[] = [];
  let cur: { del: DiffOp[]; ins: DiffOp[] } | null = null;
  const recent: string[] = [];
  const flush = () => {
    if (!cur) return;
    const theirSide = cur.del.some((o) => theirsChanged.has(o.a!)) || cur.ins.some((o) => !mineChanged.has(o.b!));
    const mySide = cur.ins.some((o) => mineChanged.has(o.b!)) || cur.del.some((o) => !theirsChanged.has(o.a!));
    const conflict = theirSide && mySide;
    hunks.push({
      theirs: cur.del.map((o) => o.line),
      mine: cur.ins.map((o) => o.line),
      conflict,
      choice: conflict ? "both" : theirSide ? "theirs" : "mine",
      context: recent.slice(-2),
    });
    items.push({ kind: "hunk", i: hunks.length - 1 });
    cur = null;
  };
  for (const op of ops) {
    if (op.t === "eq") {
      flush();
      items.push({ kind: "eq", line: op.line });
      recent.push(op.line);
      continue;
    }
    cur ??= { del: [], ins: [] };
    (op.t === "del" ? cur.del : cur.ins).push(op);
  }
  flush();
  return { items, hunks };
}

export function applyMerge(items: MergeItem[], hunks: MergeHunk[]): string {
  const out: string[] = [];
  for (const it of items) {
    if (it.kind === "eq") out.push(it.line);
    else {
      const h = hunks[it.i];
      if (h.choice === "theirs" || h.choice === "both") out.push(...h.theirs);
      if (h.choice === "mine" || h.choice === "both") out.push(...h.mine);
    }
  }
  return out.join("\n");
}
