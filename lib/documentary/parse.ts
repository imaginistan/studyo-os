/**
 * Ajan metninden yapılandırılmış bloklar: ```iddialar, ```kurgu, ```denetim, ```renk.
 * Küçük yerel modeller kalıbı şaşırabilir; iddialar için Markdown tablosu da kabul edilir.
 */
import { z } from "zod";
import type { Cue, SourceKind } from "./types";

function jsonBlocks(text: string, name: string): unknown[] {
  const out: unknown[] = [];
  for (const re of [new RegExp("```\\s*" + name + "\\s*\\n([\\s\\S]*?)```", "gi"), /```(?:json)?\s*\n([\s\S]*?)```/gi]) {
    for (const m of text.matchAll(re)) {
      try {
        out.push(JSON.parse(m[1]));
      } catch {
        /* bozuk blok: sıradakini dene */
      }
    }
    if (out.length) return out;
  }
  return out;
}

const str = (n: number) => z.coerce.string().transform((s) => s.trim().slice(0, n));
const kindOf = (s: string): SourceKind => (/birincil|primary/i.test(s) ? "birincil" : /üçüncül|ucuncul|tertiary/i.test(s) ? "ucuncul" : "ikincil");

const ClaimIn = z.object({
  iddia: str(600).pipe(z.string().min(5)),
  not: str(600).catch(""),
  kaynaklar: z
    .array(z.object({ baslik: str(300).catch(""), yayinci: str(200).catch(""), adres: str(1000).catch(""), tur: str(40).catch("ikincil") }))
    .catch([]),
});

export interface ParsedClaim {
  text: string;
  note: string;
  sources: { title: string; publisher: string; ref: string; kind: SourceKind }[];
}

/** Dizideki tek bozuk satır bütün tabloyu düşürmesin */
function rows<T>(value: unknown, schema: z.ZodType<T>): T[] {
  return Array.isArray(value) ? value.flatMap((v) => (schema.safeParse(v).data ? [schema.parse(v)] : [])) : [];
}

export function parseClaims(text: string): ParsedClaim[] {
  const found = jsonBlocks(text, "iddialar").flatMap((b) => rows(b, ClaimIn));
  if (found.length)
    return found.slice(0, 40).map((c) => ({
      text: c.iddia,
      note: c.not,
      sources: c.kaynaklar.filter((k) => k.baslik || k.adres).slice(0, 8).map((k) => ({ title: k.baslik, publisher: k.yayinci, ref: k.adres, kind: kindOf(k.tur) })),
    }));
  // | # | İddia | Kaynak | Kaynak türü | Teyit | Güven |
  const lines = text.split("\n").filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim()));
  // "İddia" başlığı /iddia/i ile eşleşmez (noktalı büyük İ); önce Türkçe küçük harfe çevrilir
  const plain = (x: string) => x.replace(/\*/g, "").toLocaleLowerCase("tr").trim();
  const head = lines.findIndex((l) => l.some((x) => /^(iddia|claim)$/.test(plain(x))));
  if (head < 0) return [];
  const col = (re: RegExp) => lines[head].findIndex((x) => re.test(plain(x)));
  const [ci, si, ki] = [col(/^(iddia|claim)$/), col(/^(kaynak|kaynaklar|sources?)$/), col(/tür|type/)];
  return lines
    .slice(head + 1)
    .filter((l) => (l[ci] ?? "").length >= 5 && !/^:?-+:?$/.test(l[ci]))
    .slice(0, 40)
    .map((l) => ({
      text: l[ci].slice(0, 600),
      note: "",
      sources: (si >= 0 ? (l[si] ?? "") : "")
        .split(/;|<br\s*\/?>/)
        .map((x) => x.trim())
        .filter((x) => x.length > 2)
        .map((x) => {
          const link = /\[([^\]]+)\]\((https?:[^)]+)\)/.exec(x);
          const url = link?.[2] ?? /https?:\/\/\S+/.exec(x)?.[0] ?? "";
          return { title: (link?.[1] ?? x.replace(url, "").trim()).slice(0, 300) || url, publisher: "", ref: url, kind: kindOf(l[ki] ?? "") };
        }),
    }));
}

const no = z.coerce.string().transform((s) => parseInt(s.replace(/\D/g, ""), 10)).pipe(z.number().int().positive());
const SegIn = z.object({
  gorunum: str(20),
  bas: z.coerce.number().min(0).catch(0),
  sure: z.coerce.number().min(1).max(300).catch(8),
  anlatim: str(1500).catch(""),
  yazi: str(300).catch(""),
  iddialar: z.array(no).catch([]),
  yorum: z.boolean().catch(false),
});
export type ParsedSegment = z.infer<typeof SegIn>;

export const parseCut = (text: string): ParsedSegment[] => jsonBlocks(text, "kurgu").flatMap((b) => rows(b, SegIn)).slice(0, 200);

const FactIn = z.object({ bolum: no, sonuc: str(30), not: str(600).catch("") });
export const parseFacts = (text: string) => jsonBlocks(text, "denetim").flatMap((b) => rows(b, FactIn)).map((r) => ({ no: r.bolum, ok: /^uygun[.!]?$/i.test(r.sonuc), note: r.not }));

const clamp = (a: number, b: number, d: number) => z.coerce.number().transform((n) => Math.min(b, Math.max(a, n))).catch(d);
const ColorIn = z.object({ kontrast: clamp(0.7, 1.4, 1), doygunluk: clamp(0, 1.6, 1), parlaklik: clamp(-0.15, 0.15, 0), sicaklik: clamp(-0.3, 0.3, 0) });
export function parseColor(text: string) {
  for (const b of jsonBlocks(text, "renk")) {
    const r = b && typeof b === "object" && !Array.isArray(b) && "kontrast" in b ? ColorIn.safeParse(b).data : null;
    if (r) return { contrast: r.kontrast, saturation: r.doygunluk, brightness: r.parlaklik, warmth: r.sicaklik };
  }
  return null;
}

const time = (s: string) => s.replace(",", ".").split(":").reduce((a, x) => a * 60 + parseFloat(x), 0);

/** Elle deşifre: SRT/VTT ya da "[01:23] metin" satırları; zaman yoksa bütün kayda yayılan tek parça. */
export function parseTranscript(text: string, duration: number | null): Cue[] {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return [];
  const cues: Cue[] = [];
  for (const block of clean.split(/\n\s*\n/)) {
    const m = /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)[^\n]*\n([\s\S]+)/.exec(block);
    if (m) cues.push({ start: time(m[1]), end: time(m[2]), text: m[3].replace(/\s+/g, " ").trim() });
  }
  if (cues.length) return cues;
  const marks = clean.split("\n").map((l) => /^\s*[[(]?(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)[\])]?\s*[-–:]?\s*(.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m);
  if (marks.length)
    return marks.map((m, i) => ({ start: time(m[1]), end: marks[i + 1] ? time(marks[i + 1][1]) : Math.max(time(m[1]) + 5, duration ?? 0), text: m[2].trim() }));
  return [{ start: 0, end: duration ?? 5, text: clean.replace(/\s+/g, " ") }];
}
