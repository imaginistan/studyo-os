/**
 * Profesyonel çıktılar için projenin malzemesini toplar ve ayrıştırır:
 * mühürlü işler (yoksa ajanların son uzun metinleri), görseller, son çekim planı;
 * senaryo → sahne listesi / Fountain, araştırma → kronoloji / kaynaklar, dergi → alıntılar.
 */
import fs from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { generateText } from "ai";
import { getDb, schema } from "@/lib/db";
import { paths } from "@/lib/paths";
import { works } from "@/lib/studio/orchestrator";
import { IMAGE_DIR, listImages, findImage, type ImageMeta } from "@/lib/media/images";
import { resolveModel, withModel } from "@/lib/llm/router";
import type { PlanRecord } from "@/lib/studio/production";

export interface TextItem {
  title: string;
  agentId: string;
  agentName: string;
  department: string;
  content: string;
  sealed: boolean;
  at: string;
}

export interface ProjectMaterial {
  project: typeof schema.projects.$inferSelect;
  texts: TextItem[];
  images: ImageMeta[];
  plan: PlanRecord | null;
  /** Plan sahnelerinin görselleri (sırayla, varsa) */
  planImages: (ImageMeta | null)[];
}

const WELCOME = "**Hoş geldin, masan hazır.**";

export function gather(projectId: string): ProjectMaterial | null {
  const db = getDb();
  const project = db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project) return null;
  const agents = new Map(db.select().from(schema.agents).all().map((a) => [a.id, a]));

  const sealed: TextItem[] = works(projectId).map((w) => ({
    title: w.title,
    agentId: w.agentId ?? "",
    agentName: w.agent,
    department: w.department,
    content: w.content,
    sealed: true,
    at: w.sealedAt ?? "",
  }));
  // Mühürlenmemiş ama tamamlanmış uzun ajan yanıtları da malzemedir (taslak olarak işaretlenir)
  const msgs = db
    .select()
    .from(schema.messages)
    .where(and(eq(schema.messages.projectId, projectId), eq(schema.messages.senderType, "agent")))
    .orderBy(asc(schema.messages.createdAt))
    .all();
  const drafts: TextItem[] = [];
  for (const m of msgs) {
    const att = (m.attachmentsJson ?? {}) as { kind?: string; streaming?: boolean };
    if (att.streaming || (att.kind && att.kind !== "report")) continue;
    const c = m.content.trim();
    if (c.length < 280 || c.startsWith(WELCOME)) continue;
    if (sealed.some((s) => s.content.trim() === c)) continue;
    const a = agents.get(m.senderId ?? "");
    drafts.push({
      title: firstHeading(c) ?? `${a?.name ?? "Ajan"} notu`,
      agentId: m.senderId ?? "",
      agentName: a?.name ?? "Stüdyo",
      department: a?.department ?? "",
      content: c,
      sealed: false,
      at: m.createdAt,
    });
  }
  const plan = latestPlan(projectId);
  const planImages = plan ? plan.scenes.map((s) => (s.imageId ? findImage(s.imageId) : null)) : [];
  return { project, texts: [...sealed, ...drafts], images: listImages(projectId).reverse(), plan, planImages };
}

function latestPlan(projectId: string): PlanRecord | null {
  const dir = path.join(paths.exports, "planlar");
  let best: PlanRecord | null = null;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as PlanRecord;
        if (r.projectId !== projectId) continue;
        const score = (r.status === "hazır" ? 2e13 : 0) + Date.parse(r.updatedAt || r.createdAt);
        const bestScore = best ? (best.status === "hazır" ? 2e13 : 0) + Date.parse(best.updatedAt || best.createdAt) : -1;
        if (score > bestScore) best = r;
      } catch {}
    }
  } catch {}
  return best;
}

export const imageFile = (m: ImageMeta) => path.join(IMAGE_DIR, m.file);

/* ---------------- seçiciler ---------------- */

/** Belirli ajanların / departmanların metinleri; mühürlüler önce, sonra en yeniler */
export function pick(mat: ProjectMaterial, agentIds: string[], depts: string[] = []): TextItem[] {
  return mat.texts
    .filter((t) => agentIds.includes(t.agentId) || depts.includes(t.department))
    .sort((a, b) => Number(b.sealed) - Number(a.sealed) || b.at.localeCompare(a.at));
}

const SCENE_RE = /^\s*(?:\*\*)?\.?((?:İÇ|IÇ|DIŞ|DIS|INT|EXT|EST|İÇ\/DIŞ|I\/E)[.\s/][^\n]*?)(?:\*\*)?\s*$/gimu;

export function looksLikeScreenplay(text: string): boolean {
  return (text.match(SCENE_RE) ?? []).length >= 1;
}

export function screenplayText(mat: ProjectMaterial): { text: string; source: TextItem } | null {
  const cands = pick(mat, ["head_writer", "dialogue_doctor", "short_form_writer", "storyboard_animator"], ["writers"]);
  for (const t of cands) {
    const block = t.content.match(/```\s*(?:fountain|senaryo)?\s*\n([\s\S]*?)```/i)?.[1];
    if (block && looksLikeScreenplay(block)) return { text: block, source: t };
    if (looksLikeScreenplay(t.content)) return { text: t.content, source: t };
  }
  return null;
}

/* ---------------- Fountain ---------------- */

export function stripMd(s: string): string {
  return s
    .replace(/```[a-zçğıöşü]*\n?/gi, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1$2")
    .replace(/^>\s?/gm, "")
    .replace(/^---+$/gm, "")
    .trim();
}

/** Ajanın yazdığı senaryoyu endüstri standardı Fountain biçimine getirir (Türkçe İÇ./DIŞ. başlıkları "." ile zorlanır). */
export function toFountain(title: string, raw: string, author: string): string {
  const lines = stripMd(raw).split("\n");
  const out: string[] = [];
  for (let l of lines) {
    const t = l.trim();
    if (/^(İÇ|IÇ|DIŞ|DIS|İÇ\/DIŞ)[.\s/]/iu.test(t)) l = "." + t.toLocaleUpperCase("tr-TR");
    else if (/^(INT|EXT|EST|I\/E)[.\s/]/i.test(t)) l = t.toUpperCase();
    else if (/^[A-ZÇĞİÖŞÜ\s]{3,}:$/u.test(t) && !/^[A-ZÇĞİÖŞÜ\s]+ TO:$/.test(t)) l = ">" + t; // KESME: → geçiş
    else if (/^-\s/.test(t)) l = t.slice(2);
    else {
      // "LEYLA (20'ler, gölgede):" / "HÜSREV: Replik" → Fountain karakter + parantez + diyalog
      const cue = t.match(/^([A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ .'’-]{1,28}?)\s*(\([^)]*\))?\s*:\s*(.*)$/u);
      if (cue && !/^(KESME|GEÇİŞ|SON|FADE|CUT)/.test(cue[1])) {
        if (out.length && out.at(-1)!.trim()) out.push("");
        out.push(cue[1].trim());
        if (cue[2]) out.push(cue[2]);
        if (cue[3]) out.push(cue[3]);
        continue;
      }
    }
    out.push(l.replace(/\s+$/, ""));
  }
  const date = new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  return [`Title: ${title}`, "Credit: Yazan", `Author: ${author}`, `Draft date: ${date}`, "", "", ...out.join("\n").replace(/\n{3,}/g, "\n\n").split("\n")].join("\n") + "\n";
}

export interface SceneRow {
  no: number;
  heading: string;
  intExt: string;
  location: string;
  time: string;
  characters: string[];
  eighths: number;
  summary: string;
}

/** Senaryodan sahne dökümü: başlık, iç/dış, mekan, zaman, karakterler, 1/8 sayfa uzunluğu, ilk eylem satırı */
export function parseScenes(raw: string): SceneRow[] {
  const lines = stripMd(raw).split("\n");
  const rows: SceneRow[] = [];
  let cur: (SceneRow & { body: string[] }) | null = null;
  const flush = () => {
    if (!cur) return;
    // Bir senaryo sayfası ≈ 55 satır; 1/8'e yuvarla, en az 1/8
    const n = cur.body.filter((x) => x.trim()).length + 1;
    cur.eighths = Math.max(1, Math.round((n / 55) * 8));
    const action = cur.body.find((x) => x.trim() && !/^[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ\s.()'’-]{1,30}$/u.test(x.trim()) && !/^\(/.test(x.trim()));
    cur.summary = (action ?? "").trim().slice(0, 160);
    const { body: _b, ...row } = cur;
    rows.push(row);
  };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim().replace(/^\./, "");
    if (/^(İÇ|IÇ|DIŞ|DIS|İÇ\/DIŞ|INT|EXT|EST|I\/E)[.\s/]/iu.test(t)) {
      flush();
      const up = t.toLocaleUpperCase("tr-TR");
      const ie = up.match(/^(İÇ\/DIŞ|I\/E|İÇ|IÇ|DIŞ|DIS|INT|EXT|EST)/u)?.[1] ?? "";
      const rest = up.slice(ie.length).replace(/^[.\s/]+/, "");
      const parts = rest.split(/\s+[-–—]\s+/);
      cur = {
        no: rows.length + 1,
        heading: up,
        intExt: /DIŞ|DIS|EXT/.test(ie) && !/İÇ|INT|I\//.test(ie) ? "DIŞ" : /\/|I\/E/.test(ie) ? "İÇ/DIŞ" : "İÇ",
        location: parts.length > 1 ? parts.slice(0, -1).join(" - ") : parts[0] ?? "",
        time: parts.length > 1 ? parts.at(-1)! : "",
        characters: [],
        eighths: 1,
        summary: "",
        body: [],
      };
      continue;
    }
    if (!cur) continue;
    cur.body.push(lines[i]);
    // Karakter satırı: tamamı büyük harf, ardından diyalog
    const cue = t.replace(/\s*\((?:V\.O\.|O\.S\.|D\.S\.|devam)\)\s*$/i, "").replace(/:$/, "");
    if (/^[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ\s.'’-]{1,28}$/u.test(cue) && lines[i + 1]?.trim() && !/^(KESME|GEÇİŞ|SON|CUT TO|FADE)/.test(cue))
      if (!cur.characters.includes(cue)) cur.characters.push(cue);
  }
  flush();
  return rows;
}

export function eighthsLabel(n: number): string {
  const w = Math.floor(n / 8);
  const r = n % 8;
  return w ? (r ? `${w} ${r}/8` : String(w)) : `${r}/8`;
}

/* ---------------- araştırma ---------------- */

export function chronology(text: string): { date: string; event: string }[] {
  const out: { date: string; event: string }[] = [];
  const seen = new Set<string>();
  for (const raw of stripMd(text).split("\n")) {
    const l = raw.replace(/^\s*[-*•|]\s*/, "").trim();
    const m = l.match(/^(?:~?\s*)((?:\d{1,2}\s+[A-Za-zÇĞİÖŞÜçğıöşü]+\s+)?(?:1[5-9]\d\d|20\d\d)(?:[-./]\d{1,2}(?:[-./]\d{1,2})?)?(?:'?l[ae]r)?)\s*[—:–|-]\s*(.{6,})$/u);
    if (!m) continue;
    const key = m[1] + m[2].slice(0, 30);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date: m[1], event: m[2].replace(/\s*\|\s*$/, "").trim() });
  }
  const year = (d: string) => Number(d.match(/(1[5-9]\d\d|20\d\d)/)?.[1] ?? 0);
  return out.sort((a, b) => year(a.date) - year(b.date));
}

export function sources(text: string): string[] {
  const out = new Set<string>();
  for (const raw of stripMd(text).split("\n")) {
    const l = raw.replace(/^\s*[-*•\d.)]+\s*/, "").trim();
    if (/https?:\/\/\S+/.test(l) || /^(kaynak|source)\s*[:：]/i.test(l) || /\((?:19|20)\d\d\)/.test(l)) out.add(l.slice(0, 300));
  }
  return [...out];
}

/** Paylaşılabilir alıntı: 60-200 karakterlik, kendi başına anlamlı cümleler */
export function quotes(text: string, n = 4): string[] {
  const sents = stripMd(text)
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 60 && s.length <= 200 && !/[|#*]|https?:/.test(s) && /^[A-ZÇĞİÖŞÜ"“]/u.test(s));
  const scored = sents.map((s) => ({ s, k: (/[,;—–]/.test(s) ? 2 : 0) + (/\b(her|hiç|asla|bazen|belki|çünkü)\b/i.test(s) ? 1 : 0) - Math.abs(s.length - 120) / 60 }));
  return scored
    .sort((a, b) => b.k - a.k)
    .slice(0, n)
    .map((x) => x.s);
}

export const noEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").replace(/\s{2,}/g, " ").trim();

export function firstHeading(text: string): string | null {
  const h = text.match(/^#{1,3}\s+(.+)$/m)?.[1];
  return h ? noEmoji(stripMd(h)).slice(0, 90) : null;
}

export function firstSentences(text: string, n: number, max = 600): string {
  const s = stripMd(text)
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .slice(0, n)
    .join(" ");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/* ---------------- yapay zekâ ile yapılandırma (isteğe bağlı) ---------------- */

/**
 * Proje metinlerinden yapılandırılmış alanlar çıkarmayı dener (ör. pitch deck bölümleri).
 * Model yoksa, zaman aşımına uğrarsa ya da JSON bozuksa null döner: çağıran taraf sezgisel yedeğe geçer.
 */
export async function aiJson<T>(system: string, prompt: string, validate: (v: unknown) => T): Promise<T | null> {
  try {
    const m = await resolveModel({ modelTier: "tier_balanced", modelId: null });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 120_000);
    try {
      const r = await withModel(m, () =>
        generateText({
          model: m.model,
          providerOptions: m.providerOptions,
          maxOutputTokens: 5000,
          maxRetries: 1,
          abortSignal: ctl.signal,
          system: `${system}\n\nYalnızca geçerli JSON döndür; açıklama, kod bloğu ya da ek metin yazma. Tüm metinler Türkçe.`,
          prompt,
        }),
      );
      const t = r.text;
      const a = t.indexOf("{");
      const b = t.lastIndexOf("}");
      if (a < 0 || b <= a) return null;
      return validate(JSON.parse(t.slice(a, b + 1)));
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.warn("[Stüdyo OS] Yapılandırma için model kullanılamadı, sezgisel yedek:", (e as Error).message?.slice(0, 160));
    return null;
  }
}

/** Modele verilecek malzeme özeti (bütçeli) */
export function digest(items: TextItem[], budget = 14_000): string {
  let left = budget;
  const parts: string[] = [];
  for (const t of items) {
    if (left <= 400) break;
    const body = stripMd(t.content).slice(0, Math.min(left, 6000));
    parts.push(`### ${t.title} (${t.agentName}${t.sealed ? ", onaylı" : ", taslak"})\n${body}`);
    left -= body.length;
  }
  return parts.join("\n\n");
}
