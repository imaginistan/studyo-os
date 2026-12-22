/**
 * Yaratıcı Evrim Motoru
 *
 * 1) Evrim Hafızası (Usta-Çırak Döngüsü): kurucu bir çıktıyı onaylayınca, düzeltince, revize isteyince,
 *    reddedince ya da bir mutasyon seçince arka planda hafif bir analiz çalışır; kurucunun estetik tercihi
 *    o ajana özgü tek cümlelik somut bir ilkeye dönüşür. İlke SQLite'a (agent_principles) ve
 *    data/memory/agents/<ajan-id>.md dosyasına yazılır; ajan her yeni görevde bunları okur.
 * 2) Yaratıcı Kısıt Kartları: config/yaratici-kisitlar.json destesinden rastgele kart çekme.
 *
 * Model yoksa sistem çökmez: geri bildirim notu varsa ilke olarak o yazılır, yoksa öğrenme atlanır.
 */
import fs from "node:fs";
import path from "node:path";
import { generateText } from "ai";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { paths } from "@/lib/paths";
import { resolveModel, withModel } from "@/lib/llm/router";
import { claudeCost, recordCost } from "./costs";
import { emit } from "./events";

type Principle = typeof schema.agentPrinciples.$inferSelect;
export type PrincipleSource = Principle["source"];

const db = () => getDb();
const now = () => new Date().toISOString();

/** Bir ajanın bağlamına girecek en fazla ilke sayısı (en yeniler) */
const CONTEXT_LIMIT = 14;
const MAX_LEN = 280;

const SOURCE_LABEL: Record<PrincipleSource, string> = {
  approved: "onay",
  edited: "düzeltme",
  revision: "revize",
  rejected: "red",
  mutation: "mutasyon seçimi",
  reader: "okuyucu notu",
  manual: "elle",
};

/* ---------------- okuma ---------------- */

export function listPrinciples(agentId: string): Principle[] {
  return db()
    .select()
    .from(schema.agentPrinciples)
    .where(eq(schema.agentPrinciples.agentId, agentId))
    .orderBy(desc(schema.agentPrinciples.createdAt))
    .all();
}

/** Ajanın sistem bağlamı için: etkin ilkelerin en yenileri, madde madde. */
export function principlesText(agentId: string): string {
  try {
    const rows = db()
      .select({ p: schema.agentPrinciples.principle })
      .from(schema.agentPrinciples)
      .where(and(eq(schema.agentPrinciples.agentId, agentId), eq(schema.agentPrinciples.isActive, true)))
      .orderBy(desc(schema.agentPrinciples.createdAt))
      .limit(CONTEXT_LIMIT)
      .all();
    return rows.map((r) => `- ${r.p}`).join("\n");
  } catch {
    return ""; // tablo henüz yoksa (ilk açılış) bağlam eksik kalır, çökmez
  }
}

export function principleCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of db().select({ a: schema.agentPrinciples.agentId }).from(schema.agentPrinciples).where(eq(schema.agentPrinciples.isActive, true)).all())
    out[r.a] = (out[r.a] ?? 0) + 1;
  return out;
}

/* ---------------- dosya aynası: data/memory/agents/<id>.md ---------------- */

function safeId(agentId: string) {
  return agentId.replace(/[^a-z0-9_-]/gi, "_");
}

export function agentMemoryFile(agentId: string): string {
  return path.join(paths.agentMemory, `${safeId(agentId)}.md`);
}

/** Veritabanındaki ilkeleri ajanın hafıza dosyasına yazar (veritabanı asıl kaynaktır). */
export function writeAgentMemoryFile(agentId: string): void {
  const agent = db().select().from(schema.agents).where(eq(schema.agents.id, agentId)).get();
  const rows = listPrinciples(agentId);
  fs.mkdirSync(paths.agentMemory, { recursive: true });
  const file = agentMemoryFile(agentId);
  if (!rows.length) {
    fs.rmSync(file, { force: true });
    return;
  }
  const lines = rows.map(
    (r) => `- ${r.isActive ? "" : "~~"}${r.principle}${r.isActive ? "" : "~~ (kapalı)"}  \n  <sub>${r.createdAt.slice(0, 10)} · ${SOURCE_LABEL[r.source]}${r.taskTitle ? ` · ${r.taskTitle}` : ""}</sub>`,
  );
  fs.writeFileSync(
    file,
    `# Evrim Hafızası: ${agent?.name ?? agentId}\n\n> Kurucunun onay, düzeltme, red ve mutasyon seçimlerinden öğrenilen ilkeler. Ajan her görevde etkin olanların en yeni ${CONTEXT_LIMIT} tanesini okur.\n> Bu dosya Ajan Stüdyosu → Öğrenilen İlkeler sekmesinden yönetilir; elle değiştirirsen bir sonraki kayıtta yeniden yazılır.\n\n${lines.join("\n")}\n`,
    "utf8",
  );
}

function changed(agentId: string) {
  try {
    writeAgentMemoryFile(agentId);
  } catch (e) {
    console.warn("[Stüdyo OS] Evrim hafızası dosyası yazılamadı:", (e as Error).message);
  }
  emit({ type: "principles_changed", agentId });
}

/* ---------------- yazma (arayüz) ---------------- */

const norm = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_LEN);
}

export function addPrinciple(input: {
  agentId: string;
  principle: string;
  source?: PrincipleSource;
  projectId?: string | null;
  taskTitle?: string | null;
  evidence?: string | null;
}): Principle | null {
  const principle = clean(input.principle);
  if (principle.length < 8) return null;
  // Aynı ilke ikinci kez yazılmasın
  const dup = listPrinciples(input.agentId).find((r) => norm(r.principle) === norm(principle));
  if (dup) return dup;
  const row = db()
    .insert(schema.agentPrinciples)
    .values({
      agentId: input.agentId,
      principle,
      source: input.source ?? "manual",
      projectId: input.projectId ?? null,
      taskTitle: input.taskTitle?.slice(0, 120) ?? null,
      evidence: input.evidence?.slice(0, 400) ?? null,
    })
    .returning()
    .get();
  changed(input.agentId);
  return row;
}

export function updatePrinciple(id: string, patch: { principle?: string; isActive?: boolean }): Principle {
  const set: Partial<Principle> = { updatedAt: now() };
  if (patch.principle !== undefined) {
    const p = clean(patch.principle);
    if (p.length < 8) throw new Error("İlke en az bir anlamlı cümle olmalı.");
    set.principle = p;
  }
  if (patch.isActive !== undefined) set.isActive = patch.isActive;
  const row = db().update(schema.agentPrinciples).set(set).where(eq(schema.agentPrinciples.id, id)).returning().get();
  if (!row) throw new Error("İlke bulunamadı.");
  changed(row.agentId);
  return row;
}

export function deletePrinciple(id: string): void {
  const row = db().delete(schema.agentPrinciples).where(eq(schema.agentPrinciples.id, id)).returning().get();
  if (row) changed(row.agentId);
}

export function resetPrinciples(agentId: string): number {
  const rows = db().delete(schema.agentPrinciples).where(eq(schema.agentPrinciples.agentId, agentId)).returning().all();
  changed(agentId);
  return rows.length;
}

/* ---------------- öğrenme (arka plan analizi) ---------------- */

const clip = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

const KIND_TEXT: Record<Exclude<PrincipleSource, "manual">, string> = {
  approved: "Kurucu bu çıktıyı ONAYLADI.",
  edited: "Kurucu çıktıyı kendi eliyle DÜZELTİP onayladı. Ajanın yazdığı ile kurucunun düzelttiği hâl arasındaki fark, kurucunun zevkini en net gösteren kanıttır.",
  revision: "Kurucu çıktıyı beğenmedi ve REVİZYON istedi.",
  rejected: "Kurucu çıktıyı REDDETTİ.",
  mutation: "Kurucu aynı fikrin üç radikal mutasyonu arasından birini SEÇTİ, diğer ikisini bıraktı.",
  reader: "Kurucu, eseri okuyan dış bir okuyucunun (yapımcı, editör ya da davetli) paragraf notlarını bu ajana DERS olarak aktardı. Notlardan ajanın bir sonraki işinde uygulayacağı ilkeyi çıkar.",
};

/**
 * Kurucunun bir kararını ajana özgü tek cümlelik somut ilkeye dönüştürür ve kaydeder.
 * Arka planda çağrılır; hata fırlatmaz.
 */
export async function learnPrinciple(input: {
  agentId: string | null | undefined;
  kind: Exclude<PrincipleSource, "manual">;
  projectId?: string | null;
  taskTitle?: string | null;
  brief?: string | null;
  /** Kurucunun benimsediği metin (onaylanan, düzeltilmiş ya da seçilen) */
  chosen?: string | null;
  /** Ajanın önceki / bırakılan metinleri */
  rejected?: string[];
  feedback?: string | null;
}): Promise<Principle | null> {
  const agentId = input.agentId;
  if (!agentId) return null;
  const agent = db().select().from(schema.agents).where(eq(schema.agents.id, agentId)).get();
  if (!agent) return null;
  const feedback = (input.feedback ?? "").replace(/\s+/g, " ").trim();
  // Sade onayda karşılaştıracak bir şey yoksa ve not da yoksa öğrenilecek fark azdır; yine de içerikten ilke çıkarılır.
  const existing = principlesText(agentId);

  const parts = [
    `Ajan: ${agent.name} (${agent.roleTitle})`,
    input.taskTitle ? `Görev: ${input.taskTitle}` : "",
    input.brief ? `Görev tarifi: ${clip(input.brief, 600)}` : "",
    KIND_TEXT[input.kind],
    feedback ? `Kurucunun notu: "${clip(feedback, 600)}"` : "",
    input.chosen ? `Kurucunun benimsediği metin:\n"""\n${clip(input.chosen, 2200)}\n"""` : "",
    ...(input.rejected ?? []).filter(Boolean).slice(0, 2).map((r, i) => `Bırakılan metin ${i + 1}:\n"""\n${clip(r, 1400)}\n"""`),
    existing ? `Bu ajanın zaten bildiği ilkeler (bunları tekrar etme):\n${existing}` : "",
  ].filter(Boolean);

  let principle = "";
  try {
    const m = await resolveModel({ modelTier: "tier_fast", modelId: null });
    const r = await withModel(m, () =>
      generateText({
        model: m.model,
        providerOptions: m.providerOptions,
        maxOutputTokens: 1200,
        maxRetries: 0,
        system:
          "Sen bağımsız bir sanat stüdyosunda usta-çırak ilişkisini kayda geçiren bir arşivcisin. Türkçe yazarsın. Görevin, kurucunun kararından bu ajanın bir sonraki işinde uygulayacağı TEK cümlelik, somut ve gözlemlenebilir bir estetik ilke çıkarmak.",
        prompt: `${parts.join("\n\n")}\n\nKurallar:\n- Tek cümle yaz, en fazla 30 kelime. "Kurucu …" ile başla.\n- Somut ol: neyi tercih ettiğini ve neyi istemediğini adlandır (ör. "Kurucu açıklayıcı diyaloglar yerine sessizliği ve görsel alt metni tercih ediyor.").\n- "Kaliteli", "güzel", "etkileyici" gibi boş sıfatlar kullanma.\n- Bu karardan anlamlı bir ilke çıkmıyorsa ya da bilinen bir ilkenin tekrarıysa yalnızca YOK yaz.\n- Yalnızca cümleyi yaz.`,
      }),
    );
    if (m.provider === "anthropic" && r.usage) {
      const usd = claudeCost(m.modelId, r.usage.inputTokens ?? 0, r.usage.outputTokens ?? 0);
      if (usd != null) recordCost({ kind: "llm", model: m.modelId, usd, detail: "Evrim Hafızası ilkesi", projectId: input.projectId ?? null });
    }
    principle =
      r.text
        .split("\n")
        .map((x) => x.replace(/^["'“”\-\s*•]+|["'“”\s]+$/g, "").trim())
        .find((x) => x.length > 10) ?? "";
    if (/^YOK\b/i.test(principle)) return null;
  } catch (e) {
    console.warn("[Stüdyo OS] Evrim ilkesi çıkarılamadı:", (e as Error).message);
  }
  // Model yoksa: not varsa onu ilke olarak koru, yoksa atla
  if (!principle && feedback) principle = `Kurucu şunu bekliyor: ${feedback}`;
  if (!principle) return null;

  return addPrinciple({
    agentId,
    principle,
    source: input.kind,
    projectId: input.projectId ?? null,
    taskTitle: input.taskTitle ?? null,
    evidence: feedback || (input.kind === "mutation" ? clip(input.chosen, 200) : null),
  });
}

/* ---------------- Yaratıcı Kısıt Kartları ---------------- */

const Deck = z.object({
  kartlar: z.array(z.object({ no: z.number(), alan: z.string().default("hepsi"), kart: z.string().min(5) })).min(1),
});
export type ConstraintCard = z.infer<typeof Deck>["kartlar"][number];

export function constraintDeck(): ConstraintCard[] {
  try {
    return Deck.parse(JSON.parse(fs.readFileSync(paths.constraints, "utf8"))).kartlar;
  } catch (e) {
    console.warn("[Stüdyo OS] Yaratıcı kısıt kartları okunamadı:", (e as Error).message);
    return [];
  }
}

/** Proje türüne uygun kartlardan rastgele n tane (tekrarsız). */
export function drawConstraints(projectType: string, n = 2): ConstraintCard[] {
  const area = projectType === "magazine" ? "edebiyat" : "film";
  const deck = constraintDeck().filter((c) => c.alan === "hepsi" || c.alan === area || (area === "film" && c.alan === "belgesel"));
  // Belgeselde önce belgesel kartları çekilir; kalan yer öteki kartlarla dolar
  const first = projectType === "documentary" ? deck.filter((c) => c.alan === "belgesel") : [];
  const pool = [...deck];
  const out: ConstraintCard[] = [];
  if (first.length && n > 0) {
    const [card] = first.splice(Math.floor(Math.random() * first.length), 1);
    out.push(card);
    pool.splice(pool.indexOf(card), 1);
  }
  while (pool.length && out.length < n) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}
