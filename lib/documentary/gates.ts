/**
 * Belgesel kapıları: saf kurallar. Durum saklanmaz, her okumada yeniden hesaplanır;
 * bir iddia sonradan açılırsa geçilmiş kapı da kendiliğinden kapanır.
 */
import type { Claim, ClaimStatus, DeskState, Problem, Segment, Source } from "./types";

const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]/gu, "");

function host(ref: string): string {
  try {
    return new URL(ref.trim()).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** Görülmüş ve künyesi olan bağımsız kaynak sayısı: aynı yayıncı ya da aynı site tek kaynaktır. */
export function independentSources(sources: Source[]): number {
  const groups: Set<string>[] = [];
  for (const s of sources) {
    if (!s.seen || !s.ref.trim()) continue;
    const keys = [norm(s.publisher) && `y:${norm(s.publisher)}`, host(s.ref) && `s:${host(s.ref)}`].filter(Boolean) as string[];
    if (!keys.length) keys.push(`r:${norm(s.ref)}`);
    const merged = new Set(keys);
    for (let i = groups.length - 1; i >= 0; i--) {
      if ([...groups[i]].some((k) => merged.has(k))) for (const k of groups.splice(i, 1)[0]) merged.add(k);
    }
    groups.push(merged);
  }
  return groups.length;
}

export function claimStatus(c: Claim): ClaimStatus {
  if (c.resolution === "cikar") return "cikarildi";
  const n = independentSources(c.sources);
  if (c.resolution === "atif") return n >= 1 ? "atif" : "acik";
  return n >= 2 ? "dogrulandi" : "acik";
}

export function sourceProblems(s: DeskState): Problem[] {
  if (!s.claims.some((c) => c.resolution !== "cikar")) return [{ code: "iddia_yok" }];
  return s.claims.filter((c) => claimStatus(c) === "acik").map((c) => ({ code: "iddia_acik", no: c.no, id: c.id }));
}

export function rightsProblems(s: DeskState): Problem[] {
  const used = s.materials.filter((m) => !m.excluded);
  if (!used.length) return s.noMaterial ? [] : [{ code: "malzeme_yok" }];
  const out: Problem[] = [];
  for (const m of used) {
    if ((m.kind === "roportaj" || m.person.trim()) && !(m.consent && m.consentRef.trim())) out.push({ code: "riza_eksik", no: m.no, id: m.id });
    if (m.license === "bekliyor" || (m.license !== "kendi" && !m.licenseRef.trim())) out.push({ code: "lisans_eksik", no: m.no, id: m.id });
  }
  return out;
}

/** Atıflı iddia kesin bilgi gibi okunamaz: metinde kime dayandığı ya da iddia olduğu söylenmeli. */
const HEDGE = /iddia|öne sür|ileri sür|söylen|anlat[ıa]|rivayet|göre(\s|[.,;:!?]|$)|belirtil|doğrulanama|kesin değil|bilinmiyor|alleged|claim|according to|reported|said to/;
export const hedged = (text: string) => HEDGE.test(text.toLocaleLowerCase("tr"));

/** Bölümde kelime var mı: anlatım, yazı ya da konuşan kişi */
export function speaks(seg: Segment, s: DeskState): boolean {
  if (seg.narration.trim() || seg.caption.trim()) return true;
  return seg.kind === "malzeme" && s.materials.find((m) => m.id === seg.ref)?.kind === "roportaj";
}

/** cyrb53: güvenlik için değil, değişikliği yakalamak için kısa parmak izi */
function digest(value: unknown): string {
  const text = JSON.stringify(value);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Bölümün, dayandığı iddiaların ve malzemenin parmak izi: biri değişince o bölümün denetimi düşer. */
export function segmentHash(g: Segment, s: DeskState): string {
  const m = s.materials.find((x) => x.id === g.ref);
  return digest([
    g.kind, g.ref, g.in, g.durSec, g.narration, g.caption, g.opinion,
    m ? [m.person, m.aiGenerated, m.transcript] : null,
    g.claims.map((id) => {
      const c = s.claims.find((x) => x.id === id);
      return c ? [c.text, claimStatus(c)] : null;
    }),
  ]);
}

/** Bütün kurgu: bölümlerin sırası da sayılır. */
export const cutHash = (s: DeskState) => digest(s.segments.map((g) => [g.id, segmentHash(g, s)]));
/** Kurulan film: kurguya ek olarak renk ve müzik */
export const filmHash = (s: DeskState) => digest([cutHash(s), s.color, s.musicId]);

/** Kurgudaki yapısal sorunlar (denetimden önce de görünür). */
export function cutProblems(s: DeskState): Problem[] {
  if (!s.segments.length) return [{ code: "kurgu_bos" }];
  const out: Problem[] = [];
  s.segments.forEach((g, i) => {
    const at = { no: i + 1, id: g.id };
    if (g.kind === "malzeme") {
      const m = s.materials.find((x) => x.id === g.ref);
      if (!m || m.excluded) out.push({ code: "bolum_malzeme", ...at });
    }
    if (speaks(g, s) && !g.opinion && !g.claims.length) out.push({ code: "bolum_iddiasiz", ...at });
    const st = g.claims.map((id) => s.claims.find((c) => c.id === id)).map((c) => (c ? claimStatus(c) : "acik"));
    if (st.some((x) => x === "acik" || x === "cikarildi")) out.push({ code: "bolum_acik_iddia", ...at });
    // Röportajda söz zaten konuşan kişiye aittir; anlatım ve yazıda atıf aranır
    if (st.includes("atif") && (g.narration + g.caption).trim() && !hedged(`${g.narration} ${g.caption}`)) out.push({ code: "bolum_atifsiz", ...at });
  });
  return out;
}

/** Olgu kapısı: yapısal sorunlar + güncel kurgu üzerinde bölüm bölüm yeniden denetim. */
export function factProblems(s: DeskState): Problem[] {
  const out = cutProblems(s);
  if (!s.segments.length) return out;
  s.segments.forEach((g, i) => {
    const r = s.facts.results[g.id];
    if (speaks(g, s) && !(r?.ok && r.hash === segmentHash(g, s))) out.push({ code: "bolum_denetim", no: i + 1, id: g.id });
  });
  return out;
}

export function filmProblems(s: DeskState): Problem[] {
  const out = [...sourceProblems(s), ...rightsProblems(s), ...factProblems(s)];
  if (!s.film || s.film.hash !== filmHash(s) || s.film.qc.some((q) => q.level === "hata")) out.push({ code: "teknik" });
  return out;
}
