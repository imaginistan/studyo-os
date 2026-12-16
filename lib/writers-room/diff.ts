/**
 * Satır bazlı fark (LCS). Katkı sayımı (eklenen / değiştirilen satır) ve
 * çakışma birleştirme ekranı (yan yana parçalar) bu modülü kullanır. Bağımlılıksız.
 */

export type DiffOp = { t: "eq" | "del" | "ins"; a?: number; b?: number; line: string };

/** a → b dönüşümünün satır işlemleri. Büyük metinlerde baş/son ortak kısım kırpılır. */
export function diffLines(aText: string, bText: string): DiffOp[] {
  const a = aText.split("\n");
  const b = bText.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const ops: DiffOp[] = [];
  for (let i = 0; i < start; i++) ops.push({ t: "eq", a: i, b: i, line: a[i] });

  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const n = A.length;
  const m = B.length;
  if (n * m > 4_000_000) {
    // Çok büyük fark: kaba yol (hepsi sil + ekle)
    A.forEach((line, i) => ops.push({ t: "del", a: start + i, line }));
    B.forEach((line, j) => ops.push({ t: "ins", b: start + j, line }));
  } else {
    const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) {
        ops.push({ t: "eq", a: start + i, b: start + j, line: A[i] });
        i++;
        j++;
      } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) {
        ops.push({ t: "ins", b: start + j, line: B[j] });
        j++;
      } else {
        ops.push({ t: "del", a: start + i, line: A[i] });
        i++;
      }
    }
  }
  for (let k = 0; k < a.length - endA; k++) ops.push({ t: "eq", a: endA + k, b: endB + k, line: a[endA + k] });
  return ops;
}

export interface Hunk {
  /** a tarafındaki ilk satır (0 tabanlı) ve silinen satırlar */
  aStart: number;
  del: string[];
  /** b tarafındaki ilk satır ve eklenen satırlar */
  bStart: number;
  ins: string[];
}

/** Ardışık sil/ekle işlemlerini parçalara (hunk) toplar. */
export function hunks(ops: DiffOp[]): Hunk[] {
  const out: Hunk[] = [];
  let cur: Hunk | null = null;
  let aPos = 0;
  let bPos = 0;
  for (const op of ops) {
    if (op.t === "eq") {
      if (cur) out.push(cur);
      cur = null;
      aPos = (op.a ?? aPos) + 1;
      bPos = (op.b ?? bPos) + 1;
      continue;
    }
    cur ??= { aStart: aPos, del: [], bStart: bPos, ins: [] };
    if (op.t === "del") {
      cur.del.push(op.line);
      aPos++;
    } else {
      cur.ins.push(op.line);
      bPos++;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Katkı sayımı: bir parçada eşleşen sil+ekle "değiştirilmiş", fazla ekleme "eklenmiş", fazla silme "silinmiş". Boş satırlar sayılmaz. */
export function lineStats(before: string, after: string): { added: number; modified: number; removed: number } {
  let added = 0;
  let modified = 0;
  let removed = 0;
  for (const h of hunks(diffLines(before, after))) {
    const d = h.del.filter((l) => l.trim()).length;
    const i = h.ins.filter((l) => l.trim()).length;
    const mod = Math.min(d, i);
    modified += mod;
    added += i - mod;
    removed += d - mod;
  }
  return { added, modified, removed };
}
