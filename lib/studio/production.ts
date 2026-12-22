/**
 * Çekim Planı → Tek tıkla üretim.
 *
 * Serbest ajan sohbetinden çıkan dağınık parçalar (rastgele sırada görseller, beş ayrı seslendirme, yanlış
 * süreler) yerine: Baş Yönetmen kurucunun brifinden TEK bir kilitli plan çıkarır. Plan; sahne sırasını,
 * saniye saniye süreleri, ortak görsel stili, karakterlerin sabit tarifini, her sahnenin kare istemini ve
 * kamera hareketini, dış ses satırlarını ve zamanlarını, müzik ve efekt tarifini ve kapanış kartını içerir.
 *
 * Üretim tek onayla, sırayla yürür: kareler (önceki karelere referansla, aynı kadın aynı mutfak) → klipler
 * (sahne süresi kadar) → dış ses → müzik / efekt → animatik plan sırasına ve sürelerine birebir göre kurulur.
 *
 * Planlar taşınabilir kalsın diye dosyadadır: data/exports/planlar/<id>.json
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { generateText } from "ai";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { paths } from "@/lib/paths";
import { resolveModel, withModel } from "@/lib/llm/router";
import { claudeCost, recordCost } from "@/lib/studio/costs";
import { StopError, emit, setAgentStatus } from "./events";
import { UserError } from "./service";
import { DOCUMENTARY_ONLY, isDocumentary } from "@/lib/documentary/store";
import { generateImage, imagePath, findImage, IMAGE_DIR, type ImageMeta } from "@/lib/media/images";
import { heroProvider } from "@/lib/media/hero";
import { higgsClip, higgsCliReady, higgsImageRef, higgsMusic, higgsSfx, higgsSpeech } from "@/lib/media/higgsfield";
import { generateMusic } from "@/lib/media/music";
import { synthesizeVoice } from "@/lib/media/tts";
import { durationOf, escFilter, ffmpeg, hasFfmpeg, titleFont } from "@/lib/media/ffmpeg";
import { MEDIA_DIRS, findMedia, mediaFilePath, newMediaId, saveMeta, type MediaMeta } from "@/lib/media/store";

const PLAN_DIR = path.join(paths.exports, "planlar");
const DIRECTOR_ID = "director";

/* ---------------- plan şeması ---------------- */

const Scene = z.object({
  title: z.string().min(1).max(80),
  durSec: z.number().min(2).max(15),
  /** Türkçe: ölçek, açı, ne görüyoruz */
  shot: z.string().max(300).default(""),
  /** İngilizce, tek kare için tam istem (karakter tarifleri dahil) */
  imagePrompt: z.string().min(10).max(1500),
  /** İngilizce: kamera + özne hareketi (klip için) */
  motion: z.string().max(500).default("slow subtle camera push in, natural movement"),
  /** Sahnede görünen karakterlerin adları (characters[].name) */
  cast: z.array(z.string()).max(6).default([]),
  /** İngilizce ortam/efekt sesi tarifi; yoksa boş */
  sfx: z.string().max(300).default(""),
});

const PlanSchema = z.object({
  title: z.string().min(1).max(80),
  aspect: z.enum(["16:9", "9:16"]).default("16:9"),
  /** İngilizce, bütün karelere eklenen ortak görsel dil */
  style: z.string().min(5).max(600),
  characters: z.array(z.object({ name: z.string().min(1).max(40), look: z.string().min(5).max(500) })).max(6).default([]),
  scenes: z.array(Scene).min(1).max(10),
  voiceover: z
    .array(z.object({ text: z.string().min(1).max(300), startSec: z.number().min(0), voice: z.enum(["female", "male"]).default("female") }))
    .max(8)
    .default([]),
  music: z.object({ prompt: z.string().max(600).default("") }).default({ prompt: "" }),
  endCard: z.object({ brand: z.string().max(60).default(""), tagline: z.string().max(120).default(""), durSec: z.number().min(0).max(8).default(3) }).default({ brand: "", tagline: "", durSec: 3 }),
  subtitles: z.boolean().default(true),
});

export type ShotPlan = z.infer<typeof PlanSchema>;

type StepState = "bekliyor" | "üretiliyor" | "hazır" | "hata";

export interface PlanRecord {
  id: string;
  projectId: string;
  messageId: string;
  brief: string;
  plan: ShotPlan;
  totalSec: number;
  status: "taslak" | "onayda" | "üretiliyor" | "hazır" | "hata";
  /** "hero" = Higgsfield/fal klipleri, "free" = ücretsiz kareler + Ken Burns */
  route: "hero" | "free";
  estimate: string;
  scenes: { imageId?: string; clipId?: string; sfxId?: string; image: StepState; clip: StepState; error?: string }[];
  voiceIds: string[];
  musicId?: string;
  filmId?: string;
  log: string[];
  error?: string;
  createdAt: string;
  updatedAt: string;
}

/* ---------------- depolama ---------------- */

function planFile(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new UserError("Geçersiz plan kimliği.");
  return path.join(PLAN_DIR, `${id}.json`);
}

export function readPlan(id: string): PlanRecord | null {
  try {
    return JSON.parse(fs.readFileSync(planFile(id), "utf8")) as PlanRecord;
  } catch {
    return null;
  }
}

function writePlan(rec: PlanRecord) {
  fs.mkdirSync(PLAN_DIR, { recursive: true });
  rec.updatedAt = new Date().toISOString();
  fs.writeFileSync(planFile(rec.id), JSON.stringify(rec, null, 2));
  // Sohbetteki plan kartı canlı güncellensin
  const m = getDb()
    .update(schema.messages)
    .set({ content: planMarkdown(rec), attachmentsJson: { kind: "plan", planId: rec.id, shot: publicPlan(rec) } })
    .where(eq(schema.messages.id, rec.messageId))
    .returning()
    .get();
  if (m) emit({ type: "message_update", projectId: m.projectId, message: m });
}

/** Sohbet kartının ihtiyaç duyduğu özet (dosya yolları yok). */
export function publicPlan(rec: PlanRecord) {
  return {
    id: rec.id,
    title: rec.plan.title,
    totalSec: rec.totalSec,
    aspect: rec.plan.aspect,
    status: rec.status,
    route: rec.route,
    estimate: rec.estimate,
    filmId: rec.filmId ?? null,
    error: rec.error ?? null,
    log: rec.log.slice(-4),
    voiceover: rec.plan.voiceover.map((v) => ({ text: v.text, startSec: v.startSec })),
    endCard: rec.plan.endCard,
    scenes: rec.plan.scenes.map((s, i) => {
      const at = rec.plan.scenes.slice(0, i).reduce((a, x) => a + x.durSec, 0);
      return { n: i + 1, title: s.title, startSec: at, durSec: s.durSec, shot: s.shot, image: rec.scenes[i]?.image ?? "bekliyor", clip: rec.scenes[i]?.clip ?? "bekliyor", imageId: rec.scenes[i]?.imageId ?? null, clipId: rec.scenes[i]?.clipId ?? null };
    }),
  };
}

function planMarkdown(rec: PlanRecord): string {
  const p = rec.plan;
  let t = 0;
  const rows = p.scenes
    .map((s, i) => {
      const a = t;
      t += s.durSec;
      return `| ${i + 1} | ${a}-${t} sn | ${s.title} | ${s.shot.replace(/\|/g, "/")} |`;
    })
    .join("\n");
  const vo = p.voiceover.map((v) => `- ${v.startSec} sn: "${v.text}" (${v.voice === "female" ? "kadın" : "erkek"} sesi)`).join("\n");
  return `## Çekim planı: ${p.title} (${rec.totalSec} sn, ${p.aspect})\n\n| # | Zaman | Sahne | Çekim |\n|---|---|---|---|\n${rows}\n\n**Dış ses**\n${vo || "- yok"}\n\n**Müzik:** ${p.music.prompt || "yok"}\n\n**Kapanış:** ${[p.endCard.brand, p.endCard.tagline].filter(Boolean).join(" · ") || "yok"}`;
}

/* ---------------- plan yazımı (Baş Yönetmen) ---------------- */

/** Kurucunun mesajı bir prodüksiyon brifi mi? ("Sahne 1 … Sahne 2 …" ya da açıkça çekim planı) */
export function isProductionBrief(text: string): boolean {
  const t = text.toLocaleLowerCase("tr");
  const scenes = t.match(/sahne\s*\d/g)?.length ?? 0;
  if (scenes >= 2 || /çekim planı|tek tıkla|storyboard|baştan sona üret|filmi üret|filmini üret/.test(t)) return true;
  // "30 saniyelik reklam filmi yap", "Mahabad için 20 sn tanıtım videosu üret" gibi bitmiş film istekleri
  const timed = /\d{1,3}\s*(sn|saniye|saniyelik|dk|dakika|dakikalık)(\s|[.,!?]|$)/.test(t);
  const film = /(reklam|film|video|klip|animasyon|tanıtım|spot|teaser|fragman)/.test(t);
  const make = /(yap|üret|çek|hazırla|oluştur|çıkar|istiyorum|lazım)/.test(t);
  return timed && film && make;
}

function readText(file: string, max: number): string {
  try {
    return fs.readFileSync(file, "utf8").slice(0, max);
  } catch {
    return "";
  }
}

const PLAN_SYSTEM = `Sen bağımsız bir film ve reklam stüdyosunun Baş Yönetmenisin. Kurucunun brifini, yapay zekâ ile üretilecek KİLİTLİ bir çekim planına çevirirsin.
Kurallar:
- Yalnızca geçerli JSON döndür, başka metin yazma.
- Brifteki sahne sırasına, sürelere, dış ses metnine ve marka adına SADIK kal; kendi fikrini yalnızca görsel anlatımı güçlendirmek için ekle.
- Brif sahneleri vermiyorsa (ör. "Mahabad için 30 sn reklam yap") sen 3-6 sahnelik, başı-ortası-sonu olan tek bir hikâye kur; süre verilmemişse 30 sn kabul et.
- Sahne süreleri toplamı istenen toplam süreye birebir eşit olsun; her sahne 3-15 sn arasında tam sayı.
- "style": bütün karelerde ortak İngilizce görsel dil (kamera/lens, ışık, renk paleti, grain, dönem). Tek bir tutarlı dünya.
- "characters": her karakter için İngilizce, kare kare değişmeyecek kadar somut görünüş tarifi (yaş, yüz, saç, kıyafet ve renkleri, ayırt edici detay).
- "title" ve "shot": Türkçe (shot: ölçek, açı, kamera hareketi, kısa).
- "imagePrompt": İngilizce, tek bir duran kareyi tarif et; sahnedeki karakterlerin look tarifini AYNEN içine yaz, mekânı her sahnede aynı kelimelerle tarif et. Metin, logo, yazı, altyazı isteme.
- "motion": İngilizce, o karenin videoya dönüşürken kamera ve özne hareketi (tek, sade bir hareket).
- "sfx": İngilizce ortam/efekt sesi (ör. "soft birdsong at dawn, distant"), gerekmiyorsa boş.
- "voiceover": Türkçe satırlar, saniye cinsinden başlangıç; satır sahnenin bitişinden önce sığmalı (Türkçe ~2,5 kelime/sn).
- "music": İngilizce müzik tarifi (tür, enstrüman, tempo, duygu; vokalsiz).
- "endCard": marka adı ve kısa slogan; durSec son sahnenin üzerine bindirilecek süre.
Şema:
{"title":string,"aspect":"16:9"|"9:16","style":string,"characters":[{"name":string,"look":string}],"scenes":[{"title":string,"durSec":number,"shot":string,"imagePrompt":string,"motion":string,"cast":[string],"sfx":string}],"voiceover":[{"text":string,"startSec":number,"voice":"female"|"male"}],"music":{"prompt":string},"endCard":{"brand":string,"tagline":string,"durSec":number},"subtitles":boolean}`;

function wantedTotal(brief: string): number | null {
  // En büyük süre ifadesi toplamdır ("Sahne 4 (24-30 sn)" ya da "30 saniyelik"); dakika da olur
  const secs = [...brief.matchAll(/(\d{1,3})\s*(saniye|sn|s\b|dakika|dk)/gi)].map((m) => parseInt(m[1], 10) * (/^d/i.test(m[2]) ? 60 : 1));
  const n = secs.length ? Math.max(...secs) : /sahne\s*\d/i.test(brief) ? 0 : 30;
  return n >= 5 && n <= 180 ? n : null;
}

/** Süreleri istenen toplama birebir oturtur (tam sayı, her sahne 3-15 sn). */
function fitDurations(plan: ShotPlan, total: number | null): number {
  const durs = plan.scenes.map((s) => Math.min(15, Math.max(3, Math.round(s.durSec))));
  if (total) {
    let diff = total - durs.reduce((a, b) => a + b, 0);
    for (let guard = 0; diff !== 0 && guard < 200; guard++) {
      const i = guard % durs.length;
      if (diff > 0 && durs[i] < 15) (durs[i]++, diff--);
      else if (diff < 0 && durs[i] > 3) (durs[i]--, diff++);
    }
  }
  plan.scenes.forEach((s, i) => (s.durSec = durs[i]));
  return durs.reduce((a, b) => a + b, 0);
}

function extractJson(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, "").trim();
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Plan JSON bulunamadı");
  return JSON.parse(t.slice(a, b + 1));
}

async function draftPlan(brief: string, projectId: string): Promise<ShotPlan> {
  const m = await resolveModel({ modelTier: "tier_auteur", modelId: null });
  const taste = readText(paths.lessons, 2500);
  const manifesto = readText(paths.manifesto, 2600);
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await withModel(m, () =>
      generateText({
        model: m.model,
        providerOptions: m.providerOptions,
        maxOutputTokens: 6000,
        maxRetries: 1,
        system: `${PLAN_SYSTEM}\n\nStüdyo manifestosu (kısaltılmış):\n${manifesto}\n\nKurucunun zevkinden çıkarılmış dersler:\n${taste}`,
        prompt: attempt === 0 ? `Brif:\n${brief}` : `Brif:\n${brief}\n\nÖnceki denemen şemaya uymadı (${String((lastErr as Error)?.message ?? lastErr).slice(0, 200)}). Yalnızca şemaya uygun JSON döndür.`,
      }),
    );
    if (m.provider === "anthropic" && r.usage) {
      const usd = claudeCost(m.modelId, r.usage.inputTokens ?? 0, r.usage.outputTokens ?? 0);
      if (usd != null) recordCost({ kind: "llm", model: m.modelId, usd, detail: "Çekim planı", projectId });
    }
    try {
      return PlanSchema.parse(extractJson(r.text));
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`Baş Yönetmen geçerli bir plan yazamadı: ${String((lastErr as Error)?.message ?? lastErr).slice(0, 160)}`);
}

async function estimate(plan: ShotPlan, total: number): Promise<{ route: "hero" | "free"; text: string }> {
  const hero = await heroProvider();
  const cli = await higgsCliReady();
  if (cli) {
    const credits = plan.scenes.length * 1.5 + total * 1.5 + (plan.music.prompt ? total * 0.0625 : 0) + plan.scenes.filter((s) => s.sfx).reduce((a, s) => a + s.durSec * 0.25, 0) + plan.voiceover.length * 0.15;
    return { route: "hero", text: `≈${Math.ceil(credits)} Higgsfield kredisi` };
  }
  if (hero.id) return { route: "hero", text: `${plan.scenes.length} kare (${hero.imageCost}) + ${plan.scenes.length} klip (${hero.clipCost})` };
  return { route: "free", text: "Ücretsiz (kareler + Ken Burns kamera hareketi)" };
}

/** Brif → plan mesajı. Ajanlara serbest iş dağıtmaz; tek, kilitli plan çıkar. */
export async function createPlanFromBrief(projectId: string, brief: string): Promise<PlanRecord> {
  const db = getDb();
  if (isDocumentary(projectId)) throw new UserError(DOCUMENTARY_ONLY);
  const pending = db
    .insert(schema.messages)
    .values({ projectId, senderType: "agent", senderId: DIRECTOR_ID, content: "Çekim planını yazıyorum: sahneler, süreler, ortak görsel dil, dış ses ve müzik tek bir planda.", attachmentsJson: { kind: "plan_pending" } })
    .returning()
    .get();
  emit({ type: "message", projectId, message: pending });
  setAgentStatus(DIRECTOR_ID, "thinking", projectId);
  try {
    const plan = await draftPlan(brief, projectId);
    const totalSec = fitDurations(plan, wantedTotal(brief));
    plan.voiceover = plan.voiceover.map((v) => ({ ...v, startSec: Math.min(Math.max(0, v.startSec), Math.max(0, totalSec - 1.5)) }));
    plan.endCard.durSec = Math.min(plan.endCard.durSec, plan.scenes[plan.scenes.length - 1].durSec);
    const est = await estimate(plan, totalSec);
    const rec: PlanRecord = {
      id: randomUUID(),
      projectId,
      messageId: pending.id,
      brief,
      plan,
      totalSec,
      status: "taslak",
      route: est.route,
      estimate: est.text,
      scenes: plan.scenes.map(() => ({ image: "bekliyor", clip: "bekliyor" })),
      voiceIds: [],
      log: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    writePlan(rec);
    setAgentStatus(DIRECTOR_ID, "done", projectId);
    setTimeout(() => setAgentStatus(DIRECTOR_ID, "idle", projectId), 5000);
    return rec;
  } catch (e) {
    const m = db
      .update(schema.messages)
      .set({ content: `Çekim planı yazılamadı. ${(e as Error).message}`, attachmentsJson: { kind: "service", retryTaskId: null, resolved: null } })
      .where(eq(schema.messages.id, pending.id))
      .returning()
      .get();
    if (m) emit({ type: "message_update", projectId, message: m });
    setAgentStatus(DIRECTOR_ID, "idle", projectId);
    throw e;
  }
}

/* ---------------- onay ---------------- */

export function requestPlanRun(planId: string): { queuedForApproval: boolean } {
  const rec = readPlan(planId);
  if (!rec) throw new UserError("Plan bulunamadı.");
  if (isDocumentary(rec.projectId)) throw new UserError(DOCUMENTARY_ONLY);
  if (rec.status === "üretiliyor") throw new UserError("Bu plan zaten üretiliyor.");
  // Ücretsiz yol ya da ücretli her şey zaten üretilmişse (ör. yalnızca kurgu yarım kaldıysa) onaysız sürer
  const paidLeft =
    rec.scenes.some((st) => !st.imageId || !findImage(st.imageId) || !st.clipId || !findMedia(st.clipId)) ||
    (rec.plan.voiceover.length > 0 && !rec.voiceIds.length) ||
    (!!rec.plan.music.prompt && !rec.musicId);
  if (rec.route === "free" || !paidLeft) {
    void runPlan(planId, { paid: false });
    return { queuedForApproval: false };
  }
  getDb()
    .insert(schema.approvals)
    .values({
      agentId: DIRECTOR_ID,
      title: `Çekim planı: ${rec.plan.title} (${rec.plan.scenes.length} sahne, ${rec.totalSec} sn)`.slice(0, 120),
      summary: `**Tek tıkla üretim.** ${rec.plan.scenes.length} kare, ${rec.plan.scenes.length} klip, dış ses, müzik ve efektler üretilip ${rec.totalSec} saniyelik animatikte plan sırasına göre birleştirilir.\n\nTahmini ücret: **${rec.estimate}**.`,
      payloadJson: { kind: "plan_run", projectId: rec.projectId, planId: rec.id, agentId: DIRECTOR_ID },
    })
    .run();
  emit({ type: "approvals_changed" });
  rec.status = "onayda";
  rec.log.push("Onay Merkezi'nde onayını bekliyor.");
  writePlan(rec);
  return { queuedForApproval: true };
}

export function onPlanApproval(planId: string, approved: boolean) {
  const rec = readPlan(planId);
  if (!rec) return;
  if (!approved) {
    rec.status = "taslak";
    rec.log.push("Üretim onaylanmadı.");
    writePlan(rec);
    return;
  }
  void runPlan(planId);
}

/* ---------------- üretim ---------------- */

const running = new Set<string>();
const cancelled = new Set<string>();

/** Projede üretimi süren plan var mı? */
export function planRunning(projectId: string): boolean {
  return [...running].some((id) => readPlan(id)?.projectId === projectId);
}

/** "Durdur": projede süren plan üretimlerini bir sonraki adımda keser. Kaç plan durdurulduğunu döndürür. */
export function cancelPlans(projectId: string): number {
  let n = 0;
  for (const id of running) {
    if (readPlan(id)?.projectId !== projectId) continue;
    cancelled.add(id);
    n++;
  }
  return n;
}

function sceneImagePrompt(plan: ShotPlan, i: number, hasRefs: boolean): string {
  const s = plan.scenes[i];
  const looks = plan.characters.filter((c) => s.cast.some((n) => n.toLocaleLowerCase("tr") === c.name.toLocaleLowerCase("tr"))).map((c) => `${c.name}: ${c.look}`);
  return [
    s.imagePrompt,
    looks.length ? `Characters (keep exactly): ${looks.join("; ")}.` : "",
    hasRefs ? "Same world as the reference frames: keep the same characters, wardrobe, location, props and color grade." : "",
    `Style: ${plan.style}.`,
    "No text, no letters, no logos, no watermark.",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 1800);
}

async function saveAudio(bytes: Buffer, kind: "music" | "voice", meta: Omit<MediaMeta, "id" | "kind" | "file" | "durationSec" | "createdAt">): Promise<MediaMeta> {
  const id = newMediaId();
  fs.mkdirSync(MEDIA_DIRS[kind], { recursive: true });
  const raw = path.join(MEDIA_DIRS[kind], `${id}.src`);
  const out = path.join(MEDIA_DIRS[kind], `${id}.mp3`);
  fs.writeFileSync(raw, bytes);
  try {
    await ffmpeg(["-y", "-i", raw, "-c:a", "libmp3lame", "-b:a", "192k", out]);
  } finally {
    fs.rmSync(raw, { force: true });
  }
  return saveMeta({ ...meta, id, kind, file: `${id}.mp3`, durationSec: Math.round((await durationOf(out)) * 10) / 10, createdAt: new Date().toISOString() });
}

function voiceIdFor(v: "female" | "male"): { id: string; type: "preset" | "element" } {
  const env = process.env[v === "female" ? "HIGGSFIELD_VOICE_FEMALE" : "HIGGSFIELD_VOICE_MALE"]?.trim();
  if (env) return { id: env.replace(/^element:/, ""), type: env.startsWith("element:") ? "element" : "preset" };
  // ElevenLabs çok dilli hazır sesler (Türkçe okur): Helena (kadın), Marcus (erkek)
  return { id: v === "female" ? "3c2b83c0-2e0a-5ae8-998a-a5fe71b7eccd" : "6f98d3dd-324f-4845-8c28-c1d1647a06cd", type: "preset" };
}

export async function runPlan(planId: string, opts: { paid?: boolean } = {}): Promise<void> {
  const paid = opts.paid !== false;
  if (running.has(planId)) return;
  const rec = readPlan(planId);
  if (!rec) return;
  running.add(planId);
  const { plan, projectId } = rec;
  cancelled.delete(planId);
  const log = (s: string) => {
    if (cancelled.has(planId)) throw new StopError();
    rec.log.push(s);
    writePlan(rec);
  };
  rec.status = "üretiliyor";
  rec.error = undefined;
  log("Üretim başladı.");
  setAgentStatus(DIRECTOR_ID, "working", projectId);
  const cli = await higgsCliReady();
  const hero = await heroProvider();
  const useHero = rec.route === "hero" && Boolean(hero.id);
  try {
    // 1) Kareler: sırayla, her biri önceki karelere referansla (tutarlılık)
    const done: ImageMeta[] = [];
    for (let i = 0; i < plan.scenes.length; i++) {
      const st = rec.scenes[i];
      const existing = st.imageId ? findImage(st.imageId) : null;
      if (existing) {
        done.push(existing);
        continue;
      }
      st.image = "üretiliyor";
      log(`Sahne ${i + 1} karesi üretiliyor.`);
      try {
        let img: ImageMeta;
        if (useHero && cli) {
          const refs = done.slice(-2).map((d) => imagePath(d));
          const prompt = sceneImagePrompt(plan, i, refs.length > 0);
          const out = await higgsImageRef(prompt, refs, plan.aspect);
          img = storeImage(out.bytes, prompt, "higgsfield", out.model, projectId, out.via);
          recordCost({ kind: "image", model: out.model, usd: 0, detail: `[abonelik kredisi] Plan "${plan.title}" sahne ${i + 1}`, projectId });
        } else {
          img = await generateImage({ prompt: sceneImagePrompt(plan, i, false), projectId, agentId: "dop", hero: useHero });
        }
        st.imageId = img.id;
        st.image = "hazır";
        done.push(img);
        emit({ type: "media_changed" });
      } catch (e) {
        st.image = "hata";
        st.error = (e as Error).message;
        throw new Error(`Sahne ${i + 1} karesi üretilemedi: ${(e as Error).message}`);
      }
      writePlan(rec);
    }

    // 2) Klipler: sahne süresi kadar, kareden başlayarak (paralel, en çok 2)
    if (useHero) {
      const jobs = plan.scenes.map((s, i) => async () => {
        const st = rec.scenes[i];
        if (st.clipId && findMedia(st.clipId)) return;
        if (cancelled.has(planId)) return;
        st.clip = "üretiliyor";
        writePlan(rec);
        const img = done[i];
        const prompt = `${s.motion}. ${plan.style}`.slice(0, 900);
        try {
          const out = hero.id === "higgsfield" ? await higgsClip(prompt, imagePath(img), s.durSec) : null;
          if (!out) throw new Error("Sahne süresinde klip yalnızca Higgsfield ile üretilebiliyor; kare Ken Burns ile kullanılacak.");
          const id = newMediaId();
          fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
          const file = path.join(MEDIA_DIRS.video, `${id}.mp4`);
          fs.writeFileSync(file, out.bytes);
          const meta = saveMeta({
            id,
            kind: "video",
            file: `${id}.mp4`,
            title: `Sahne ${i + 1} — ${s.title}`,
            prompt,
            engine: "higgsfield",
            via: out.via,
            model: out.model,
            projectId,
            agentId: "storyboard_animator",
            sourceMessageId: rec.messageId,
            imageId: img.id,
            durationSec: Math.round((await durationOf(file)) * 10) / 10,
            createdAt: new Date().toISOString(),
          });
          recordCost({ kind: "video", model: out.model, usd: out.via === "cli" ? 0 : Math.round(s.durSec * 0.0839 * 1000) / 1000, detail: `${out.via === "cli" ? "[abonelik kredisi] " : ""}Plan "${plan.title}" sahne ${i + 1}`, projectId });
          st.clipId = meta.id;
          st.clip = "hazır";
          emit({ type: "media_changed" });
        } catch (e) {
          st.clip = "hata";
          st.error = (e as Error).message;
          log(`Sahne ${i + 1} klibi üretilemedi, kare kamera hareketiyle kullanılacak: ${(e as Error).message.slice(0, 120)}`);
        }
        writePlan(rec);
      });
      log("Klipler üretiliyor.");
      await pool(jobs, 2);
      if (cancelled.has(planId)) throw new StopError();
    }

    // 3) Dış ses: her satır ayrı dosya, plandaki saniyeye yerleşir
    if (!rec.voiceIds.length && plan.voiceover.length) {
      log("Dış ses kaydediliyor.");
      for (const v of plan.voiceover) {
        let meta: MediaMeta | null = null;
        if (cli) {
          try {
            const voice = voiceIdFor(v.voice);
            const bytes = await higgsSpeech(v.text, voice.id, voice.type);
            meta = await saveAudio(bytes, "voice", { title: `Dış ses — ${v.text.slice(0, 50)}`, prompt: v.text, engine: "higgsfield", via: "cli", model: "ElevenLabs (Higgsfield)", projectId, agentId: "sound_designer", sourceMessageId: rec.messageId });
          } catch (e) {
            log(`ElevenLabs dış ses olmadı, yerel Türkçe sesle devam: ${(e as Error).message.slice(0, 100)}`);
          }
        }
        if (!meta) meta = await synthesizeVoice({ script: `ANLATICI (${v.voice === "female" ? "kadın, sıcak, yavaş" : "erkek, sıcak, yavaş"}): ${v.text}`, title: `Dış ses — ${v.text.slice(0, 50)}`, projectId, agentId: "sound_designer", sourceMessageId: rec.messageId });
        rec.voiceIds.push(meta.id);
      }
      writePlan(rec);
    }

    // 4) Müzik (toplam süre) ve sahne efektleri
    if (!rec.musicId && plan.music.prompt) {
      log("Müzik üretiliyor.");
      let meta: MediaMeta | null = null;
      if (cli) {
        try {
          const bytes = await higgsMusic(plan.music.prompt, rec.totalSec);
          meta = await saveAudio(bytes, "music", { title: `Müzik — ${plan.title}`, prompt: plan.music.prompt, engine: "higgsfield", via: "cli", model: "Sonilo Music (Higgsfield)", projectId, agentId: "composer", sourceMessageId: rec.messageId });
        } catch (e) {
          log(`Higgsfield müzik olmadı: ${(e as Error).message.slice(0, 100)}`);
        }
      }
      if (!meta) meta = await generateMusic({ block: `${plan.music.prompt}\nsüre: ${rec.totalSec}`, projectId, agentId: "composer", sourceMessageId: rec.messageId });
      rec.musicId = meta.id;
      writePlan(rec);
    }
    if (cli && useHero && paid) {
      for (let i = 0; i < plan.scenes.length; i++) {
        const s = plan.scenes[i];
        const st = rec.scenes[i];
        if (!s.sfx || (st.sfxId && findMedia(st.sfxId))) continue;
        try {
          const bytes = await higgsSfx(s.sfx, s.durSec);
          const meta = await saveAudio(bytes, "music", { title: `Efekt — sahne ${i + 1}`, prompt: s.sfx, engine: "higgsfield", via: "cli", model: "Mirelo SFX (Higgsfield)", projectId, agentId: "sound_designer", sourceMessageId: rec.messageId });
          st.sfxId = meta.id;
        } catch (e) {
          log(`Sahne ${i + 1} efekti olmadı: ${(e as Error).message.slice(0, 100)}`);
        }
      }
      writePlan(rec);
    }

    // 5) Kurgu: plan sırası ve süreleri birebir
    log("Animatik plan sırasına göre kuruluyor.");
    const film = await assemblePlan(rec);
    rec.filmId = film.id;
    rec.status = "hazır";
    log(`Animatik hazır (${Math.round(film.durationSec ?? rec.totalSec)} sn).`);
    // Film sohbetin en altına da düşsün (plan kartı yukarıda kalmış olabilir)
    const finalMsg = getDb()
      .insert(schema.messages)
      .values({
        projectId,
        senderType: "agent",
        senderId: DIRECTOR_ID,
        content: `**${plan.title}** hazır: ${plan.scenes.length} sahne, ${Math.round(film.durationSec ?? rec.totalSec)} sn. Eserler'de de duruyor.`,
        attachmentsJson: { kind: "video", mediaId: film.id, mediaKind: "film", model: film.model, subtitles: Boolean(film.subtitles) },
      })
      .returning()
      .get();
    emit({ type: "message", projectId, message: finalMsg });
    emit({ type: "media_changed" });
    setAgentStatus(DIRECTOR_ID, "done", projectId);
    setTimeout(() => setAgentStatus(DIRECTOR_ID, "idle", projectId), 5000);
  } catch (e) {
    const stopped = e instanceof StopError || cancelled.has(planId);
    rec.status = stopped ? "taslak" : "hata";
    rec.error = stopped ? undefined : (e as Error).message;
    rec.scenes.forEach((st) => {
      if (st.image === "üretiliyor") st.image = "bekliyor";
      if (st.clip === "üretiliyor") st.clip = "bekliyor";
    });
    rec.log.push(stopped ? "Durduruldu. Hazır olan kareler ve klipler saklandı; yeniden başlatınca kaldığı yerden sürer." : `Durdu: ${(e as Error).message.slice(0, 200)}`);
    writePlan(rec);
    setAgentStatus(DIRECTOR_ID, "idle", projectId);
  } finally {
    running.delete(planId);
    cancelled.delete(planId);
  }
}

async function pool(jobs: (() => Promise<void>)[], n: number) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, jobs.length) }, async () => {
      while (next < jobs.length) await jobs[next++]();
    }),
  );
}

function storeImage(bytes: Buffer, prompt: string, engine: "higgsfield", model: string, projectId: string, via?: string): ImageMeta {
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  const id = randomUUID();
  const head = bytes.subarray(0, 12);
  const ext = head.subarray(0, 4).toString("hex") === "89504e47" ? "png" : head.subarray(8, 12).toString() === "WEBP" ? "webp" : "jpg";
  const meta: ImageMeta = { id, file: `${id}.${ext}`, prompt: prompt.slice(0, 1500), engine, model, ...(via ? { via } : {}), projectId, agentId: "dop", taskId: null, sourceMessageId: null, createdAt: new Date().toISOString() };
  fs.writeFileSync(path.join(IMAGE_DIR, meta.file), bytes);
  fs.writeFileSync(path.join(IMAGE_DIR, `${id}.json`), JSON.stringify(meta, null, 2));
  return meta;
}

/* ---------------- plan kurgusu ---------------- */

const FPS = 30;

function srtTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor((ms % 3_600_000) / 60_000))}:${p(Math.floor((ms % 60_000) / 1000))},${p(ms % 1000, 3)}`;
}

export async function assemblePlan(rec: PlanRecord): Promise<MediaMeta> {
  if (!(await hasFfmpeg())) throw new Error("FFmpeg kurulu değil; kurgu yapılamıyor.");
  const { plan } = rec;
  const [W, H] = plan.aspect === "9:16" ? [720, 1280] : [1280, 720];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-plan-"));
  try {
    const font = titleFont();
    const fontArg = font ? `fontfile='${escFilter(font)}':` : "";
    // 1) Her sahne: tam süresi kadar, aynı biçimde
    const parts: string[] = [];
    let t = 0;
    for (let i = 0; i < plan.scenes.length; i++) {
      const s = plan.scenes[i];
      const st = rec.scenes[i];
      const d = s.durSec;
      const f = path.join(tmp, `s${i}.mp4`);
      const first = i === 0;
      const last = i === plan.scenes.length - 1;
      const fades = `fade=t=in:st=0:d=${first ? 0.8 : 0.25}${last ? `,fade=t=out:st=${(d - 0.8).toFixed(2)}:d=0.8` : ""}`;
      const clip = st.clipId ? findMedia(st.clipId) : null;
      const clipFile = clip ? mediaFilePath("video", clip.file) : null;
      const img = st.imageId ? findImage(st.imageId) : null;
      if (clipFile && fs.existsSync(clipFile)) {
        // Klip kısaysa son karede bekler, uzunsa kesilir: sahne süresi kayamaz
        await ffmpeg(["-y", "-i", clipFile, "-an", "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},tpad=stop_mode=clone:stop_duration=${d},trim=duration=${d},setpts=PTS-STARTPTS,${fades},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-r", String(FPS), f]);
      } else if (img) {
        const frames = Math.round(d * FPS);
        const zoom = i % 2 ? `z='max(1.12-0.12*on/${frames},1)'` : `z='min(1+0.12*on/${frames},1.12)'`;
        await ffmpeg(["-y", "-loop", "1", "-i", imagePath(img), "-vf", `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=${zoom}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS},${fades},format=yuv420p`, "-frames:v", String(frames), "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", f]);
      } else throw new Error(`Sahne ${i + 1} için kare yok.`);
      parts.push(f);
      t += d;
    }
    const total = t;
    const list = path.join(tmp, "list.txt");
    fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
    const joined = path.join(tmp, "joined.mp4");
    await ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);

    // 2) Kapanış kartı (son sahnenin üstüne) + dış ses altyazısı
    const vf: string[] = [];
    const ec = plan.endCard;
    if (font && (ec.brand || ec.tagline) && ec.durSec > 0) {
      const st = (total - ec.durSec).toFixed(2);
      const en = `enable='gte(t,${st})'`;
      const a = `alpha='min(max((t-${st})/0.7,0),1)'`;
      vf.push(`drawbox=x=0:y=0:w=iw:h=ih:color=black@0.35:t=fill:${en}`);
      if (ec.brand) {
        fs.writeFileSync(path.join(tmp, "brand.txt"), ec.brand);
        vf.push(`drawtext=${fontArg}textfile='${escFilter(path.join(tmp, "brand.txt"))}':fontcolor=0xF6E7C8:fontsize=${Math.round(H * 0.11)}:x=(w-text_w)/2:y=(h-text_h)/2-${Math.round(H * 0.03)}:${a}:${en}`);
      }
      if (ec.tagline) {
        fs.writeFileSync(path.join(tmp, "tag.txt"), ec.tagline);
        vf.push(`drawtext=${fontArg}textfile='${escFilter(path.join(tmp, "tag.txt"))}':fontcolor=0xE2C08D:fontsize=${Math.round(H * 0.036)}:x=(w-text_w)/2:y=(h/2)+${Math.round(H * 0.08)}:${a}:${en}`);
      }
    }
    const voices = rec.voiceIds.map((id) => findMedia(id)).filter((m): m is MediaMeta => !!m);
    let srtName: string | undefined;
    if (plan.subtitles && voices.length) {
      const cues = voices.map((v, i) => {
        const start = plan.voiceover[i]?.startSec ?? 0;
        return { start, end: Math.min(total, start + (v.durationSec ?? 2.5) + 0.2), text: plan.voiceover[i]?.text ?? "" };
      });
      const srt = cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n");
      const tmpSrt = path.join(tmp, "dis-ses.srt");
      fs.writeFileSync(tmpSrt, srt);
      srtName = `${newMediaId()}.srt`;
      fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
      fs.writeFileSync(path.join(MEDIA_DIRS.video, srtName), srt);
      // Kapanış kartıyla çakışmasın diye altyazı altta
      vf.push(`subtitles='${escFilter(tmpSrt)}':force_style='FontName=DejaVu Serif,FontSize=${plan.aspect === "9:16" ? 14 : 18},PrimaryColour=&H00F0F6FA,OutlineColour=&H00101418,BorderStyle=1,Outline=1.2,Shadow=0,MarginV=${plan.aspect === "9:16" ? 120 : 30}'`);
    }

    // 3) Ses ayrı bir adımda, sonlu bir WAV olarak karılır (döngülü girişler -t ile sınırlı: kurgu asla takılmaz)
    const T = total.toFixed(2);
    const aArgs: string[] = [];
    const af: string[] = [];
    const mixIn: string[] = [];
    let idx = 0;
    const music = rec.musicId ? findMedia(rec.musicId) : null;
    let musicLabel = "";
    if (music) {
      aArgs.push("-stream_loop", "-1", "-t", T, "-i", mediaFilePath("music", music.file));
      af.push(`[${idx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.55,afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, total - 2.5)}:d=2.5[mus]`);
      musicLabel = "[mus]";
      idx++;
    }
    plan.scenes.forEach((s, i) => {
      const sfx = rec.scenes[i].sfxId ? findMedia(rec.scenes[i].sfxId!) : null;
      if (!sfx) return;
      const at = plan.scenes.slice(0, i).reduce((a, x) => a + x.durSec, 0);
      const ms = Math.round(at * 1000);
      aArgs.push("-t", String(s.durSec), "-i", mediaFilePath("music", sfx.file));
      af.push(`[${idx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.7,afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, s.durSec - 0.6)}:d=0.6,adelay=${ms}|${ms}[fx${i}]`);
      mixIn.push(`[fx${i}]`);
      idx++;
    });
    const voLabels: string[] = [];
    voices.forEach((v, i) => {
      const ms = Math.round((plan.voiceover[i]?.startSec ?? 0) * 1000);
      aArgs.push("-t", T, "-i", mediaFilePath("voice", v.file));
      af.push(`[${idx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.15,adelay=${ms}|${ms}[vo${i}]`);
      voLabels.push(`[vo${i}]`);
      idx++;
    });
    if (voLabels.length) {
      af.push(`${voLabels.join("")}amix=inputs=${voLabels.length}:normalize=0:duration=longest,asplit=2[vox][vsc]`);
      if (musicLabel) {
        af.push(`${musicLabel}[vsc]sidechaincompress=threshold=0.03:ratio=6:attack=30:release=500[duck]`);
        mixIn.push("[duck]");
      } else af.push(`[vsc]anullsink`);
      mixIn.push("[vox]");
    } else if (musicLabel) mixIn.push(musicLabel);
    let mixFile: string | null = null;
    if (mixIn.length) {
      mixFile = path.join(tmp, "karisim.wav");
      af.push(`${mixIn.join("")}amix=inputs=${mixIn.length}:normalize=0:duration=longest,alimiter=limit=0.95,apad=whole_dur=${T},atrim=0:${T}[aout]`);
      await ffmpeg([...aArgs, "-filter_complex", af.join(";"), "-map", "[aout]", "-t", T, "-c:a", "pcm_s16le", mixFile], 5 * 60_000);
    }

    // 4) Görüntü + ses birleştirme
    const id = newMediaId();
    fs.mkdirSync(MEDIA_DIRS.video, { recursive: true });
    const outFile = path.join(MEDIA_DIRS.video, `${id}.mp4`);
    const final = ["-t", T, "-i", joined];
    if (mixFile) final.push("-i", mixFile);
    if (vf.length) final.push("-filter_complex", `[0:v]${vf.join(",")}[vout]`, "-map", "[vout]");
    else final.push("-map", "0:v");
    if (mixFile) final.push("-map", "1:a", "-c:a", "aac", "-b:a", "192k");
    final.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-t", T, "-movflags", "+faststart", outFile);
    await ffmpeg(final, 10 * 60_000);
    return saveMeta({
      id,
      kind: "video",
      file: `${id}.mp4`,
      subtitles: srtName,
      title: `Animatik — ${plan.title}`,
      prompt: `Çekim planından: ${plan.scenes.length} sahne, ${total} sn`,
      engine: "ffmpeg",
      model: "Çekim planı kurgusu (FFmpeg)",
      projectId: rec.projectId,
      agentId: "editor",
      sourceMessageId: rec.messageId,
      durationSec: Math.round((await durationOf(outFile)) * 10) / 10,
      createdAt: new Date().toISOString(),
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
