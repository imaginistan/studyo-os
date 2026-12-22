/**
 * Orkestratör (Faz 3)
 * - Baş Yönetmen kurucunun mesajını değerlendirir, gerekirse işi departman ajanlarına alt görev olarak böler.
 * - Alt görevler paralel çalışır; her ajanın yanıtı SSE ile kelime kelime akar.
 * - Onay gerektiren ajanların çıktıları Onay Merkezi'ne düşer.
 * - Onay / Revize / Red kararları Zevk Motoru'na (taste_feedback + preferences.jsonl + lessons_learned.md) yazılır.
 * - Aynı görevde revizyon sınırı aşılınca Yapımcı (Gatekeeper) sohbete girer.
 */
import fs from "node:fs";
import path from "node:path";
import { generateText, stepCountIs, streamText, type ToolSet } from "ai";
import { claudeCost, recordCost } from "@/lib/studio/costs";
import { callApproved, toolsForAgent } from "@/lib/mcp/manager";
import { readSettings } from "@/lib/llm/settings";
import { and, desc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { bootstrap } from "@/lib/bootstrap";
import { paths } from "@/lib/paths";
import { buildSystem, transcript } from "@/lib/llm/context";
import {
  NoProviderError,
  friendlyModelError,
  isLocalModel,
  isRetryable,
  resolveModel,
  withModel,
  type ResolvedModel,
} from "@/lib/llm/router";
import type { ProviderId } from "@/lib/llm/settings";
import { SECURITY_ID, TECH_ID, reportMarkdown, securityReport, serviceReport } from "./diagnostics";
import { UserError } from "./service";
import { DOCUMENTARY_ONLY } from "@/lib/documentary/store";
import { engineStatus, extractImagePrompts, findImage, generateImage, imagePath } from "@/lib/media/images";
import { heroClipUsd, heroImageUsd, heroProvider, lastHero, type HeroInfo } from "@/lib/media/hero";
import { extractVoiceBlocks, synthesizeVoice } from "@/lib/media/tts";
import { extractMusicBlocks, generateMusic } from "@/lib/media/music";
import { assembleFilm, extractVideoBlocks, generateClip } from "@/lib/media/video";
import { extractSceneBlocks } from "@/lib/animation/sahne";
import { generateCodeClip } from "@/lib/animation/klip";
import { SCENE_CAPABILITY, SCENE_GUIDE } from "@/lib/animation/rehber";
import { hfToken } from "@/lib/media/hf";
import { StopError, abortProject, emit, releaseAgents, setAgentStatus, trackRun } from "./events";
import { cancelPlans, createPlanFromBrief, isProductionBrief, onPlanApproval, planRunning } from "./production";
import { agentStatusesFor } from "./events";
import { drawConstraints, learnPrinciple } from "./evolution";
import { parseAntithesis, recordLineage } from "./lineage";

type Agent = typeof schema.agents.$inferSelect;
type Task = typeof schema.tasks.$inferSelect;
type Approval = typeof schema.approvals.$inferSelect;

export const DIRECTOR_ID = "director";
export const PRODUCER_ID = "producer_gatekeeper";
export const CRITIC_ID = "philosopher_critic";
export const PREFERENCE_TARGET = 200;

interface Version {
  n: number;
  content: string;
  messageId: string;
  model: string;
  at: string;
}
interface TaskOutput {
  brief: string;
  versions: Version[];
  approvalId?: string;
  pendingFeedback?: string;
  gatekeeperMessageId?: string;
  gatekeeperWaivedAt?: number;
  sealedAt?: string;
  lockedBy?: "approval" | "gatekeeper";
  /** Belgesel Masası'ndan başlatılan işlerin ayarı; revizyonda ve yeniden denemede de geçerli kalır */
  desk?: DeskOptions;
}

export interface DeskOptions {
  /** Ajanın kendi ayarı yerine: çıktı Onay Merkezi'ne düşsün mü */
  approval?: boolean;
  /** Bu iş için model katmanı (ör. kaynak ve olgu denetimi derin modelle) */
  tier?: "tier_auteur";
  /** false: tez-antitez-sentez turu atlanır (masada itiraz ayrı bir adımdır) */
  dialectic?: boolean;
}

/* ---------------- yardımcılar ---------------- */

const db = () => getDb();
const now = () => new Date().toISOString();

function agentById(id: string): Agent | undefined {
  return db().select().from(schema.agents).where(eq(schema.agents.id, id)).get();
}
function projectById(id: string) {
  return db().select().from(schema.projects).where(eq(schema.projects.id, id)).get();
}
function taskById(id: string): Task | undefined {
  return db().select().from(schema.tasks).where(eq(schema.tasks.id, id)).get();
}
function out(t: Task): TaskOutput {
  const o = (t.outputJson ?? {}) as Partial<TaskOutput>;
  return { brief: o.brief ?? t.title, versions: o.versions ?? [], ...o } as TaskOutput;
}
function saveTask(id: string, patch: Partial<Task> & { outputJson?: TaskOutput }) {
  db().update(schema.tasks).set(patch).where(eq(schema.tasks.id, id)).run();
}
function maxRevisions(mode: string): number {
  const s = bootstrap();
  const base = s.ok ? s.result.config.agents.gatekeeper_max_revisions : 3;
  return mode === "YAYIN" ? Math.min(2, base) : base;
}

function insertMessage(v: typeof schema.messages.$inferInsert) {
  const m = db().insert(schema.messages).values(v).returning().get();
  emit({ type: "message", projectId: m.projectId, message: m });
  return m;
}
function updateMessage(id: string, patch: Partial<typeof schema.messages.$inferInsert>) {
  const m = db().update(schema.messages).set(patch).where(eq(schema.messages.id, id)).returning().get();
  if (m) emit({ type: "message_update", projectId: m.projectId, message: m });
  return m;
}
/** Mesajın ek bilgisine alan ekler (var olanları korur). */
function tagMessage(id: string, extra: Record<string, unknown>) {
  const m = db().select({ a: schema.messages.attachmentsJson }).from(schema.messages).where(eq(schema.messages.id, id)).get();
  return updateMessage(id, { attachmentsJson: { ...((m?.a as Record<string, unknown>) ?? {}), ...extra } });
}
function systemNote(projectId: string, content: string, senderId: string | null = null, attachments?: unknown) {
  return insertMessage({ projectId, senderType: "system", senderId, content, attachmentsJson: attachments ?? null });
}

/** Ajan bittiğinde kısa bir "tamam" parıltısı, sonra masa sakinleşir. */
function settle(agentId: string, projectId: string, status: "done" | "idle" = "done") {
  setAgentStatus(agentId, status, projectId);
  if (status === "done") setTimeout(() => setAgentStatus(agentId, "idle", projectId), 6000);
}

/* ---------------- canlı akış ---------------- */

/** Modelden bu kadar saniye hiç parça gelmezse akış kesilir (STUDYO_MODEL_TIMEOUT_SEC ile değişir). */
const IDLE_TIMEOUT_MS = Math.max(10, Number(process.env.STUDYO_MODEL_TIMEOUT_SEC) || 45) * 1000;

class StallError extends Error {
  constructor(label: string) {
    super(`${Math.round(IDLE_TIMEOUT_MS / 1000)} saniye boyunca yanıt gelmedi (${label}).`);
    this.name = "StallError";
  }
}
const isStop = (e: unknown) => e instanceof StopError || (e as Error)?.name === "StopError" || (e as { cause?: unknown })?.cause instanceof StopError;
const isStall = (e: unknown) => e instanceof StallError || (e as Error)?.name === "StallError" || (e as { cause?: unknown })?.cause instanceof StallError;

interface StreamResult {
  text: string;
  messageId: string;
  label: string;
}

/**
 * Bir ajanın yanıtını sohbete canlı akıtır.
 * `visible` verilirse yalnızca metnin görünür kısmı akar (ör. Baş Yönetmen'in görev bloğu gizlenir).
 */
async function streamReply(opts: {
  projectId: string;
  agent: Agent;
  system: string;
  prompt: string;
  maxOutputTokens: number;
  taskId?: string;
  visible?: (full: string) => string;
  /** Seçilen modele göre ajanın MCP araçları (yoksa araçsız) */
  toolsFor?: (r: ResolvedModel) => Promise<ToolSet | undefined>;
}): Promise<StreamResult | null> {
  const { projectId, agent } = opts;
  setAgentStatus(agent.id, "thinking", projectId);

  let resolved: ResolvedModel;
  try {
    resolved = await resolveModel(agent);
  } catch (e) {
    const text = e instanceof NoProviderError ? e.message : friendlyModelError(e);
    await serviceNote(projectId, agent, text, { kind: "no_provider", retryTaskId: opts.taskId ?? null });
    settle(agent.id, projectId, "idle");
    return null;
  }

  const msg = insertMessage({
    projectId,
    senderType: "agent",
    senderId: agent.id,
    content: "",
    attachmentsJson: { streaming: true, model: resolved.label, taskId: opts.taskId ?? null },
  });
  const view = opts.visible ?? ((s: string) => s);

  /** Tek deneme: yerel modelse sıraya girer, akışı sohbete yansıtır. */
  const attempt = async (r: ResolvedModel, noTools = false): Promise<{ full: string; error: unknown; usd?: number | null }> => {
    let usd: number | null = null;
    const tools = noTools || !opts.toolsFor ? undefined : await opts.toolsFor(r).catch(() => undefined);
    let full = "";
    let shown = 0;
    let error: unknown = null;
    const ctrl = new AbortController();
    const untrack = trackRun(projectId, ctrl);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const kick = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(new StallError(r.label)), IDLE_TIMEOUT_MS);
    };
    await withModel(
      r,
      async () => {
        if (ctrl.signal.aborted) {
          error = ctrl.signal.reason;
          return;
        }
        updateMessage(msg.id, { attachmentsJson: { streaming: true, model: r.label, taskId: opts.taskId ?? null } });
        kick();
        try {
          const result = streamText({
            abortSignal: ctrl.signal,
            onChunk: () => kick(),
            model: r.model,
            system: opts.system,
            messages: [{ role: "user", content: opts.prompt }],
            maxOutputTokens: opts.maxOutputTokens,
            providerOptions: r.providerOptions,
            maxRetries: 0, // yeniden denemeyi aşağıda biz yönetiyoruz
            ...(tools && Object.keys(tools).length ? { tools, stopWhen: stepCountIs(4) } : {}),
            onError: ({ error: err }) => {
              error = err;
            },
          });
          let first = true;
          for await (const chunk of result.textStream) {
            kick();
            if (first) {
              first = false;
              setAgentStatus(agent.id, "working", projectId);
            }
            full += chunk;
            // Görünür kısmın sonundan birkaç karakter tutulur: gizli blok işaretinin yarısı sızmasın.
            const visibleNow = view(full);
            const safeEnd = opts.visible ? Math.max(shown, visibleNow.length - 12) : visibleNow.length;
            if (safeEnd > shown) {
              emit({ type: "message_delta", projectId, messageId: msg.id, delta: visibleNow.slice(shown, safeEnd) });
              shown = safeEnd;
            }
          }
          if (r.provider === "anthropic") {
            const u = await Promise.resolve(result.totalUsage).catch(() => null);
            usd = u ? claudeCost(r.modelId, u.inputTokens ?? 0, u.outputTokens ?? 0) : null;
            if (usd != null) recordCost({ kind: "llm", model: r.modelId, usd, detail: `${agent.name} · ${u?.inputTokens ?? 0} girdi / ${u?.outputTokens ?? 0} çıktı token`, projectId });
          }
        } catch (e) {
          error = e;
        } finally {
          if (timer) clearTimeout(timer);
        }
        // Kesilen akış kimi zaman hata fırlatmadan biter: nedeni iptal sinyalinden al
        if (ctrl.signal.aborted) error = ctrl.signal.reason ?? error;
      },
      (position) =>
        updateMessage(msg.id, {
          attachmentsJson: { streaming: true, queued: position, model: r.label, taskId: opts.taskId ?? null },
        }),
    );
    untrack();
    if (timer) clearTimeout(timer);
    return { full, error, usd };
  };

  // 1. deneme → (geçici hataysa) aynı modelle 2. deneme → başka hazır sağlayıcı varsa onunla.
  const tried: string[] = [];
  let current: ResolvedModel | null = resolved;
  let last: { full: string; error: unknown; usd?: number | null } = { full: "", error: null };
  for (let round = 0; current && round < 3; round++) {
    tried.push(current.label);
    last = await attempt(current);
    if (isStop(last.error)) break;
    // Model araç çağırmayı desteklemiyorsa (ya da araçla boş döndüyse) araçsız bir kez daha
    if (opts.toolsFor && !isStall(last.error) && (last.error ? /tool|function/i.test(String((last.error as Error)?.message ?? last.error)) : !last.full.trim()))
      last = await attempt(current, true);
    if (!last.error && last.full.trim()) break;
    console.warn(`[Stüdyo OS] ${agent.name} · ${current.label} denemesi başarısız:`, last.error ?? "boş yanıt");
    // Yarım kalan metni temizle; yeni deneme baştan yazar.
    updateMessage(msg.id, { content: "", attachmentsJson: { streaming: true, retrying: true, model: current.label, taskId: opts.taskId ?? null } });
    const retrySame = round === 0 && !isStall(last.error) && (last.error ? isRetryable(last.error) : true);
    if (retrySame) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    const failedProvider: ProviderId = current.provider;
    current = await resolveModel(agent, { exclude: [failedProvider] }).catch(() => null);
  }

  if (isStop(last.error)) {
    const kept = view(last.full).trim();
    if (kept) updateMessage(msg.id, { content: `${kept}\n\n*(Durduruldu)*`, attachmentsJson: { model: tried.at(-1), taskId: opts.taskId ?? null, stopped: true } });
    else {
      db().delete(schema.messages).where(eq(schema.messages.id, msg.id)).run();
      emit({ type: "message_removed", projectId, messageId: msg.id });
    }
    settle(agent.id, projectId, "idle");
    return null;
  }
  if (last.error || !last.full.trim()) {
    const reason = isStall(last.error)
      ? `${(last.error as Error).message} Model takıldı ya da çok yavaş; başka hazır sağlayıcı da denendi.`
      : last.error ? friendlyModelError(last.error, tried.at(-1)) : `Model boş yanıt döndü (${tried.at(-1)}).`;
    db().delete(schema.messages).where(eq(schema.messages.id, msg.id)).run();
    emit({ type: "message_removed", projectId, messageId: msg.id });
    await serviceNote(projectId, agent, reason, { kind: "service", retryTaskId: opts.taskId ?? null, tried });
    settle(agent.id, projectId, "idle");
    return null;
  }

  const label = tried.at(-1)!;
  updateMessage(msg.id, {
    content: view(last.full).trim(),
    attachmentsJson: { model: label, taskId: opts.taskId ?? null, ...(last.usd != null ? { costUsd: Math.round(last.usd * 10000) / 10000 } : {}) },
  });
  return { text: last.full, messageId: msg.id, label };
}

/**
 * Bir ajan yanıt veremeyince Teknik Servis Şefi sohbete girer: ne denendiğini, olası nedeni
 * ve çözümü söyler; "Yeniden dene" düğmesi sunar. Model gerekmez (bozukken de çalışsın).
 */
async function serviceNote(
  projectId: string,
  agent: Agent,
  reason: string,
  attachments: { kind: "service" | "no_provider"; retryTaskId: string | null; tried?: string[] },
) {
  const tech = agentById(TECH_ID);
  let content = `**${agent.name}** yanıtı tamamlayamadı. ${reason}`;
  if (attachments.tried?.length)
    content += `\n\nDenediklerim: ${attachments.tried.map((t, i) => `${i + 1}) ${t}`).join(" · ")}.`;
  if (tech?.isActive) {
    try {
      const r = await serviceReport();
      // Yalnızca yanıtı etkileyenler: model bağlantıları ve depolama arızası (MCP uyarıları burada gürültü olur)
      const relevant = r.items.filter(
        (i) => i.area === "Yerel model" || i.area === "Bulut modeller" || (i.area === "Depolama" && i.status === "fail"),
      );
      let problems = relevant.filter((i) => i.status === "fail" || i.status === "warn");
      if (!problems.length) problems = relevant.filter((i) => i.status === "info" && !/sırası|Bağlam penceresi/.test(i.title));
      if (problems.length)
        content +=
          "\n\n**Kısa kontrol:**\n" +
          problems
            .slice(0, 5)
            .map((i) => `- ${i.title}${i.detail && i.status === "info" ? ` ${i.detail}` : ""}${i.fix ? ` *Çözüm:* ${i.fix}` : ""}`)
            .join("\n");
      else content += "\n\nKısa kontrolde kalıcı bir arıza görmedim; büyük ihtimalle geçici bir aksaklık. Yeniden denemek yeterli olabilir.";
    } catch {
      /* kontrol de başarısızsa yalnızca neden yazılır */
    }
    setAgentStatus(TECH_ID, "done", projectId);
    setTimeout(() => setAgentStatus(TECH_ID, "idle", projectId), 6000);
    return insertMessage({ projectId, senderType: "agent", senderId: TECH_ID, content, attachmentsJson: { ...attachments, resolved: null } });
  }
  return systemNote(projectId, content, agent.id, { ...attachments, resolved: null });
}

/** Teknik Servis kartındaki "Yeniden dene": başarısız görevi aynı brif ile yeniden başlatır. */
export async function retryTask(taskId: string, messageId?: string): Promise<void> {
  const t = taskById(taskId);
  if (!t) throw new UserError("Görev bulunamadı.");
  if (messageId) {
    const m = db().select().from(schema.messages).where(eq(schema.messages.id, messageId)).get();
    const a = (m?.attachmentsJson ?? {}) as Record<string, unknown>;
    if (m) updateMessage(m.id, { attachmentsJson: { ...a, resolved: "retry" } });
  }
  const o = out(t);
  const run =
    t.assignedAgentId === DIRECTOR_ID
      ? runDirector(t.projectId, o.brief, t.id)
      : runAgentTask({ projectId: t.projectId, agentId: t.assignedAgentId ?? DIRECTOR_ID, title: t.title, brief: o.brief, parentTaskId: t.parentTaskId ?? undefined, retryOf: t.id });
  run.catch((e) => console.error("[Stüdyo OS] Yeniden deneme hatası:", e));
}

/** Teknik Servis / Güvenlik masalarına yazılınca: modelsiz, anında rapor. */
async function runServiceDesk(projectId: string, agentId: string) {
  const agent = agentById(agentId)!;
  setAgentStatus(agentId, "working", projectId);
  const r = agentId === SECURITY_ID ? securityReport() : await serviceReport();
  insertMessage({ projectId, senderType: "agent", senderId: agentId, content: reportMarkdown(r), attachmentsJson: { kind: "report", report: r.kind } });
  settle(agent.id, projectId);
}

/**
 * Stüdyonun o anki GERÇEK yetenekleri. Ajanlar olmayan bir şeyi varmış gibi anlatmasın,
 * pratik sorulara (sonuç nerede, görsel nerede, neden olmadı) düz cevap versin diye.
 */
async function capabilitiesText(agent: Agent): Promise<string> {
  const img = await engineStatus();
  const token = Boolean(hfToken());
  const imageLine = img.active
    ? `- Görsel üretimi: BAĞLI (${img.active === "fal" || img.active === "higgsfield" ? `${img.hero.name}, ücretli, her görsel önce onaya düşer` : img.active === "comfyui" ? "yerel ComfyUI, ücretsiz" : "ücretsiz bulut açık kaynak: Hugging Face FLUX"}). Görsel, \`\`\`gorsel bloğuyla önerilir; kurucu "Görseli üret" düğmesine basınca oluşur ve Eserler'e düşer.`
    : `- Görsel üretimi: ŞU AN KAPALI (${img.summary}). İstem yine \`\`\`gorsel bloğuyla hazırlanabilir; motor açılınca tek tuşla üretilir.`;
  const lines = [
    "# Stüdyonun şu anki gerçek durumu (uydurma yok)",
    "- Metin üretimi: çalışıyor.",
    imageLine,
    "- Seslendirme/dublaj: BAĞLI (Edge-TTS, ücretsiz, iki Türkçe ses: Emel kadın, Ahmet erkek; perde ve hızla karakterler ayrışır). \`\`\`seslendirme bloğundaki replikler gerçek .mp3 olur.",
    `- Müzik: BAĞLI (açık kaynak ACE-Step, Hugging Face${token ? "" : "; anahtarsız kota çok küçük, olmazsa geçici yerel ambiyans çıkar"}). \`\`\`muzik bloğuyla tarif edilir, "Müziği üret" düğmesiyle oluşur.`,
    `- Üretken video klip: BAĞLI (LTX-Video, Hugging Face, ${token ? "4" : "2"} saniyelik klipler; ${img.hero.id ? `daha iyisi için onaylı ${img.hero.name} ${img.hero.clipModel}, 5 sn ${img.hero.clipCost}` : "daha iyisi için onaylı Hero API bağlanabilir: Higgsfield ya da fal.ai"}). Görsellerin altındaki "Klibe dönüştür" düğmesi bir görseli klibe çevirir. \`\`\`video bloğuyla tarif edilir.`,
    SCENE_CAPABILITY,
    "- Kurgu: BAĞLI (FFmpeg). Eserler → 'Animatik / Film oluştur' projedeki görselleri Ken Burns hareketi, geçişler, başlık kartı, seslendirme, müzik ve altyazıyla .mp4 yapar.",
    "- Sonuçlar nerede: onay bekleyenler 'Onay Merkezi'nde; onaylanan metinler, görseller, sesler, müzikler ve videolar 'Eserler'de (telefonda Stüdyo → Eserler).",
    "",
    "# Pratik sorular",
    "Kurucu sistemle ilgili pratik bir şey sorarsa (sonuç nerede, neden çalışmadı, ne yapabilirsin): ROL YAPMA. 2-4 cümlede düz, dürüst ve somut cevap ver; sonraki adımı (hangi düğme, hangi ekran) yaz. Bu tür sorularda masalara iş dağıtma.",
  ];
  const blocks: string[] = [];
  if (agent.department === "visuals" || agent.id === "layout_designer")
    blocks.push("Çıktın bir görüntü tarif ediyorsa en sona en fazla 2 adet şu blok ekle (istem İngilizce, tek paragraf, somut: konu, kompozisyon, ışık, renk, doku, kamera):\n```gorsel\n<English image prompt>\n```");
  if (agent.id === "storyboard_animator" || agent.id === "dop" || agent.id === "editor")
    blocks.push("Hareketli bir çekim öneriyorsan en fazla 1 adet şu blok ekle (İngilizce, kamera hareketi + konu + ışık, tek cümle):\n```video\n<English motion prompt>\n```");
  if (agent.id === "storyboard_animator" || agent.id === "editor") blocks.push(SCENE_GUIDE);
  if (agent.id === "sound_designer" || agent.id === "dialogue_doctor" || agent.department === "writers")
    blocks.push("Seslendirilecek replik ya da anlatım varsa en sona şu blok ekle; her satır 'KARAKTER (kadın/erkek, yaş, ton): replik' biçiminde, anlatım için ANLATICI. Bu blok otomatik olarak gerçek Türkçe ses dosyasına dönüşür:\n```seslendirme\nANLATICI: ...\nHÜSREV (erkek, yaşlı, yorgun): ...\n```");
  if (agent.id === "composer" || agent.id === "sound_designer")
    blocks.push("Sahneye müzik öneriyorsan en fazla 1 adet şu blok ekle (İngilizce anahtar kelimeler: tür, enstrümanlar, duygu, tempo; isteğe bağlı 'süre: 30'):\n```muzik\nmelancholic chamber music, solo cello, soft piano, 70 BPM\nsüre: 30\n```");
  if (blocks.length) lines.push("", "# Üretim blokları", ...blocks);
  return lines.join("\n");
}

/* ---------------- giriş noktası ---------------- */

/** Kurucunun mesajı geldiğinde: Baş Yönetmen'e ise orkestrasyon, başka ajana ise doğrudan görev. */
/** Projede süren kullanıcı işleri: hepsi bitince takılı kalan masalar boşaltılır. */
const inflight = new Map<string, number>();

export function handleUserMessage(projectId: string, agentId: string, content: string): void {
  inflight.set(projectId, (inflight.get(projectId) ?? 0) + 1);
  const run =
    agentId === DIRECTOR_ID && isPracticalQuestion(content)
      ? runHelpDesk(projectId, content)
      : agentId === DIRECTOR_ID && isProductionBrief(content) && projectById(projectId)?.type !== "documentary"
      ? createPlanFromBrief(projectId, content).then(() => undefined)
      : agentId === DIRECTOR_ID
      ? runDirector(projectId, content)
      : agentId === TECH_ID || agentId === SECURITY_ID
        ? runServiceDesk(projectId, agentId)
        : runAgentTask({ projectId, agentId, title: content, brief: content });
  run
    .catch((e) => {
      if (isStop(e)) return;
      console.error("[Stüdyo OS] Orkestratör hatası:", e);
      systemNote(projectId, `Beklenmeyen bir aksilik oldu: ${(e as Error)?.message?.slice(0, 200) || "bilinmeyen hata"}. Mesajını yeniden gönderebilirsin.`, null, { kind: "error" });
    })
    .finally(() => {
      // Ne olursa olsun bu işte "düşünüyor" ya da "çalışıyor"da kalan masa kalmasın
      // (onay bekleyenler ve sürmekte olan çekim planı hariç)
      const left = (inflight.get(projectId) ?? 1) - 1;
      if (left > 0) inflight.set(projectId, left);
      else {
        inflight.delete(projectId);
        setTimeout(() => !inflight.get(projectId) && releaseStuck(projectId), 7000);
      }
    });
}

/** İş bittiği halde düşünüyor/çalışıyor görünen ajanları boşa döndürür. */
function releaseStuck(projectId: string) {
  for (const id of busyAgentsIn(projectId)) setAgentStatus(id, "idle", projectId);
}
function busyAgentsIn(projectId: string): string[] {
  const st = agentStatusesFor(projectId);
  return Object.entries(st)
    .filter(([id, s]) => (s === "thinking" || s === "working") && !(id === DIRECTOR_ID && planRunning(projectId)))
    .map(([id]) => id);
}

/**
 * Durdur: projedeki bütün model akışlarını ve çekim planı üretimini keser, ajanları boşa döndürür.
 * Sıfırla (all=true): ayrıca yarım kalan "yazıyor" mesajlarını kapatır ve bütün masaları boşaltır.
 */
export function stopProject(projectId: string, opts: { reset?: boolean } = {}): { stopped: number; released: number; closed: number } {
  const stopped = abortProject(projectId) + cancelPlans(projectId);
  let closed = 0;
  // Akışı yarıda kalmış mesajları kapat (sunucu yeniden başladıysa da takılı kalmış olabilirler)
  const rows = db().select().from(schema.messages).where(eq(schema.messages.projectId, projectId)).all();
  for (const m of rows) {
    const a = (m.attachmentsJson ?? {}) as { streaming?: boolean; kind?: string; pending?: boolean };
    const stuck = a.streaming || a.kind === "plan_pending" || (opts.reset && a.pending);
    if (!stuck) continue;
    closed++;
    if ((m.content ?? "").trim()) updateMessage(m.id, { content: `${m.content.trim()}\n\n*(Durduruldu)*`, attachmentsJson: { ...a, streaming: false, pending: false, stopped: true } });
    else {
      db().delete(schema.messages).where(eq(schema.messages.id, m.id)).run();
      emit({ type: "message_removed", projectId, messageId: m.id });
    }
  }
  let released: number;
  if (opts.reset) released = releaseAgents().length;
  else {
    const ids = Object.entries(agentStatusesFor(projectId)).filter(([, st]) => st === "thinking" || st === "working").map(([id]) => id);
    ids.forEach((id) => setAgentStatus(id, "idle", projectId));
    released = ids.length;
  }
  systemNote(
    projectId,
    opts.reset
      ? `Stüdyo sıfırlandı: ${stopped} iş durduruldu, ${released} masa boşaltıldı${closed ? `, ${closed} yarım mesaj kapatıldı` : ""}.`
      : `Durduruldu: ${stopped} iş kesildi, ${released} masa boşa döndü.`,
  );
  return { stopped, released, closed };
}

/* ---------------- Pratik sorular ---------------- */

/**
 * "Sonuç nerede, görseller nerede, neden çalışmadı, ne yapabilirsin" gibi sistemle ilgili sorular.
 * Bunlar yaratıcı iş değildir: Baş Yönetmen rol yapmadan, masalara iş dağıtmadan düz cevap verir.
 */
export function isPracticalQuestion(text: string): boolean {
  const t = text.toLocaleLowerCase("tr").trim();
  if (t.length > 280) return false;
  return (
    // \b Türkçe harflerde (ı, ö, ü…) çalışmaz; sınırı boşluk/noktalama ile kuruyoruz
    /(^|\s)(nerede|nereden|nereye|nasıl göreceğim|nasıl görürüm|görebilirim|bulamıyorum|göremiyorum|anlamadım)(\s|[?.,!]|$)/.test(t) ||
    /(neden|niye)\s+(olmadı|çalışmıyor|gelmedi|üretmedi|görünmüyor|yok)/.test(t) ||
    /(ne yapabiliyorsun|neler yapabilirsin|ne yapabilirsin|görsel üretebiliyor|video üretebiliyor|müzik üretebiliyor)/.test(t) ||
    /(^|\s)(ollama|modele?|anahtar|ayarlar|mcp|comfyui|fal)(\s|[?.,!]|$).*\?/.test(t)
  );
}

/** Stüdyonun o anki somut durumu (modelsiz): pratik cevabın dayanağı ve model başarısız olursa yedeği. */
async function studioFacts(projectId: string) {
  const d = db();
  const sealed = works(projectId);
  const pending = d.select({ id: schema.approvals.id }).from(schema.approvals).where(eq(schema.approvals.status, "pending")).all().length;
  const { listImages } = await import("@/lib/media/images");
  const images = listImages(projectId).length;
  const img = await engineStatus(true);
  const { listMedia } = await import("@/lib/media/store");
  const all = listMedia(projectId);
  const media = { voice: all.filter((m) => m.kind === "voice").length, music: all.filter((m) => m.kind === "music").length, video: all.filter((m) => m.kind === "video").length };
  return { sealed: sealed.length, pending, images, img, media };
}

async function runHelpDesk(projectId: string, content: string) {
  const director = agentById(DIRECTOR_ID)!;
  const f = await studioFacts(projectId);
  const facts = [
    `- Bu projede mühürlenmiş (onaylanmış) iş sayısı: ${f.sealed}. Hepsi üst bardaki "Eserler" düğmesinde (telefonda Stüdyo → Eserler) okunur.`,
    `- Onay Merkezi'nde bekleyen iş: ${f.pending}. Ajanların teslim ettiği işler önce oraya düşer; onaylanınca Eserler'e geçer.`,
    `- Bu projede üretilmiş görsel: ${f.images}.`,
    f.img.active
      ? `- Görsel motoru açık: ${f.img.summary} Görsel ajanlarının yanıtlarındaki "Görsel istemi" kutusunda "Görseli üret" düğmesi var; Eserler'den de istem yazılabilir.`
      : `- Görsel motoru şu an kapalı: ${f.img.summary} Ayarlar → Medya Motorları'ndan yönlendirmeyi "Otomatik" yapmak yeterli.`,
    `- Bu projede ${f.media.voice} seslendirme, ${f.media.music} müzik, ${f.media.video} video var. Seslendirme (Edge-TTS) ücretsiz ve hep açık; müzik ve video klip ücretsiz Hugging Face ile üretilir (anahtarsız kota küçük, Ayarlar'a ücretsiz HF anahtarı girmek önerilir).`,
    `- Film/animatik: Eserler → "Animatik / Film oluştur" görselleri, seslendirmeyi, müziği ve altyazıyı FFmpeg ile .mp4 yapar.`,
    `- Projenin tamamı "Eserler → Vitrin Paketi Oluştur" ile data/exports/vitrin/ klasörüne paylaşılabilir paket olarak çıkarılır.`,
  ].join("\n");
  const fallback = `Kısa cevap:\n\n${facts}`;

  const res = await streamReply({
    projectId,
    agent: director,
    system: [
      `Sen Stüdyo OS'un Baş Yönetmeni'sin ama şu an kurucunun sistemle ilgili PRATİK bir sorusunu cevaplıyorsun.`,
      `Kurallar: Rol yapma, felsefe ve metafor yok, başlık yok. Türkçe, 2-5 kısa cümle ya da kısa madde. Yalnızca aşağıdaki gerçeklere dayan; olmayan bir şeyi varmış gibi anlatma. İlk cümlede sorunun doğrudan cevabını ver (ör. onaylanan işler "Eserler"de). Sonunda kurucunun basacağı düğmeyi/ekranı söyle. Görev dağıtma.`,
      `# Gerçekler\n${facts}`,
    ].join("\n\n"),
    prompt: content,
    maxOutputTokens: 600,
  });
  if (!res) {
    systemNote(projectId, fallback, DIRECTOR_ID);
    return;
  }
  settle(DIRECTOR_ID, projectId, "idle");
}

/* ---------------- Baş Yönetmen ---------------- */

const PLAN_MARK = "```gorevler";

interface PlanItem {
  ajan: string;
  baslik: string;
  brief: string;
}

/**
 * Görev bloğunun başladığı yer. Küçük yerel modeller kalıbı her zaman tam uygulamaz:
 * "```gorevler", çıplak "gorevler" satırı, "```json" ya da doğrudan [{"ajan":… dizisi yazabilirler.
 */
const PLAN_START = /```\s*(?:g\S{0,2}rev|json)|^\s*[#*\s]*g\S{0,2}revler[*:\s]*$|\[\s*\{\s*"ajan"/im;

function noteOf(full: string): string {
  const m = PLAN_START.exec(full);
  return m ? full.slice(0, m.index) : full;
}

function parsePlan(full: string, allowed: Set<string>): PlanItem[] {
  const m = PLAN_START.exec(full);
  if (!m) return [];
  const tail = full.slice(m.index);
  const items: Partial<PlanItem>[] = [];
  // Tek dizi ya da art arda birkaç dizi: her [ … ] parçasını ayrı ayrı dene
  for (const chunk of tail.match(/\[[\s\S]*?\](?=\s*(?:\[|```|$))/g) ?? []) {
    try {
      const v = JSON.parse(chunk) as unknown;
      if (Array.isArray(v)) items.push(...(v as Partial<PlanItem>[]));
    } catch {
      /* bozuk parça: atla */
    }
  }
  if (!items.length) {
    // Metin içinde "]" geçen brifler parçalamayı bozabilir: ilk "[" ile son "]" arasını bütün dene
    try {
      const v = JSON.parse(tail.slice(tail.indexOf("["), tail.lastIndexOf("]") + 1)) as unknown;
      if (Array.isArray(v)) items.push(...(v as Partial<PlanItem>[]));
    } catch {
      /* plan yok sayılır */
    }
  }
  const seen = new Set<string>();
  return items
    .filter((x) => x && typeof x.ajan === "string" && allowed.has(x.ajan.replace(/^@/, "")))
    .map((x) => ({ ajan: x.ajan!.replace(/^@/, ""), baslik: String(x.baslik ?? "Görev").slice(0, 120), brief: String(x.brief ?? x.baslik ?? "") }))
    .filter((x) => (seen.has(x.ajan) ? false : (seen.add(x.ajan), true)))
    .slice(0, 4);
}

async function runDirector(projectId: string, content: string, retryOf?: string) {
  const director = agentById(DIRECTOR_ID);
  const project = projectById(projectId);
  if (!director || !project) return;

  const roster = db()
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.isActive, true), ne(schema.agents.id, DIRECTOR_ID)))
    .all()
    .filter((a) => a.id !== TECH_ID && a.id !== SECURITY_ID); // servis masaları yaratıcı iş almaz
  const rosterText = roster.map((a) => `- ${a.id} — ${a.name} (${a.roleTitle})`).join("\n");

  const task = retryOf
    ? (saveTask(retryOf, { status: "working" }), taskById(retryOf)!)
    : db()
        .insert(schema.tasks)
        .values({ projectId, assignedAgentId: DIRECTOR_ID, title: content.slice(0, 120), status: "working", outputJson: { brief: content, versions: [] } })
        .returning()
        .get();

  const system =
    buildSystem(director, project, await capabilitiesText(director), content) +
    `\n\n# Orkestrasyon\nYanıtın iki bölümden oluşur:\n1) Kurucuya kısa yönetmen notu (en fazla ~170 kelime): fikri dramatik/estetik açıdan tart, nasıl ilerleyeceğini söyle.\n2) İş departmanlara dağıtılacaksa EN SONA tam olarak şu biçimde bir blok ekle (en fazla 4 görev, her ajana en fazla bir görev):\n${PLAN_MARK}\n[{"ajan":"kisa_ad","baslik":"kısa görev başlığı","brief":"ajanın tek başına çalışabileceği net, somut talimat"}]\n\`\`\`\nSadece sohbet, soru ya da fikir alışverişiyse blok koyma. Blok dışında JSON yazma.\n\n# Kullanılabilir ajanlar\n${rosterText}`;

  const prompt = `Son sohbet:\n${transcript(projectId)}\n\nKurucunun son mesajına Baş Yönetmen olarak yanıt ver.`;
  const res = await streamReply({
    projectId,
    agent: director,
    system,
    prompt,
    maxOutputTokens: 6000,
    taskId: task.id,
    visible: noteOf,
  });
  if (!res) {
    saveTask(task.id, { status: "failed" });
    return;
  }

  const plan = parsePlan(res.text, new Set(roster.map((a) => a.id)));
  const names = new Map(roster.map((a) => [a.id, a.name]));
  const note = noteOf(res.text).trim();
  if (plan.length) {
    const list = plan.map((p) => `- **${names.get(p.ajan)}** (@${p.ajan}) — ${p.baslik}`).join("\n");
    updateMessage(res.messageId, {
      content: `${note}\n\n**Masalara dağıtılan işler:**\n${list}`,
      attachmentsJson: { model: res.label, taskId: task.id, plan },
    });
  }
  saveTask(task.id, {
    status: "done",
    outputJson: { brief: content, versions: [{ n: 1, content: note, messageId: res.messageId, model: res.label, at: now() }] },
  });
  settle(DIRECTOR_ID, projectId);

  await Promise.allSettled(
    plan.map((p) =>
      runAgentTask({ projectId, agentId: p.ajan, title: p.baslik, brief: p.brief, parentTaskId: task.id }).catch((e) => {
        console.error("[Stüdyo OS] Alt görev hatası:", p.ajan, e);
        systemNote(projectId, `**${agentById(p.ajan)?.name ?? p.ajan}** görevi yarıda kaldı: ${(e as Error)?.message?.slice(0, 200) || "bilinmeyen hata"}. Mesajını yeniden gönderebilirsin.`, p.ajan, { kind: "error" });
        setAgentStatus(p.ajan, "idle", projectId);
      }),
    ),
  );
}

/* ---------------- Ajan görevi ---------------- */

interface AgentTaskInput {
  projectId: string;
  agentId: string;
  title: string;
  brief: string;
  parentTaskId?: string;
  /** Revizyon turu: var olan görev yeniden yazılır */
  revisionOf?: { taskId: string; feedback: string };
  /** Başarısız görevi aynı kayıtla yeniden dene */
  retryOf?: string;
  desk?: DeskOptions;
  /** Görev kaydı açılır açılmaz (ilk model çağrısından önce) çağrılır */
  onTask?: (taskId: string) => void;
}

/** Bu süreçte gerçekten çalışan görevler: kayıtta "çalışıyor" görünüp burada olmayan iş yarıda kalmıştır. */
const runningTasks: Set<string> = ((globalThis as { __studyoGorevler?: Set<string> }).__studyoGorevler ??= new Set());
export const isTaskRunning = (taskId: string) => runningTasks.has(taskId);

async function runAgentTask(opts: AgentTaskInput) {
  let id = "";
  try {
    await runTask({
      ...opts,
      onTask: (taskId) => {
        runningTasks.add((id = taskId));
        opts.onTask?.(taskId);
      },
    });
  } finally {
    runningTasks.delete(id);
  }
}

async function runTask(opts: AgentTaskInput) {
  const base = agentById(opts.agentId);
  const project = projectById(opts.projectId);
  if (!base || !project) return;

  let task: Task;
  if (opts.revisionOf || opts.retryOf) {
    task = taskById(opts.revisionOf?.taskId ?? opts.retryOf!)!;
    saveTask(task.id, { status: "working" });
  } else {
    task = db()
      .insert(schema.tasks)
      .values({
        projectId: opts.projectId,
        assignedAgentId: base.id,
        parentTaskId: opts.parentTaskId ?? null,
        title: opts.title.slice(0, 120),
        status: "working",
        outputJson: { brief: opts.brief, versions: [], ...(opts.desk ? { desk: opts.desk } : {}) },
      })
      .returning()
      .get();
  }
  opts.onTask?.(task.id);
  const o = out(task);
  const agent: Agent = o.desk?.tier ? { ...base, modelTier: o.desk.tier } : base;
  const last = o.versions.at(-1);
  if (!opts.revisionOf && !opts.retryOf)
    recordLineage({ projectId: project.id, taskId: task.id, agentId: agent.id, kind: "seed", title: task.title, content: o.brief ?? task.title });
  else if (opts.revisionOf)
    recordLineage({ projectId: project.id, taskId: task.id, agentId: agent.id, kind: "revision", title: `${task.revisionCount}. revizyon`, content: opts.revisionOf.feedback || "Kurucu revizyon istedi." });

  let prompt = `Son sohbet:\n${transcript(opts.projectId, 10)}\n\n# Görevin\n**${task.title}**\n${o.brief}`;
  if (opts.revisionOf && last) {
    prompt += `\n\n# Revizyon turu (${task.revisionCount}. revizyon)\nÖnceki versiyonun:\n"""\n${last.content}\n"""\n\nKurucunun notu: "${opts.revisionOf.feedback}"\n\nBu notu merkeze alarak işi baştan, daha iyi yaz. Notu tekrar etme; doğrudan yeni versiyonu ver.`;
  } else {
    prompt += `\n\nİşi doğrudan teslim et: önce kısa bir cümleyle yaklaşımını söyle, sonra çıktının kendisini yaz.`;
  }

  const system = buildSystem(agent, project, await capabilitiesText(agent), `${task.title}\n${o.brief}`);
  const dialectic = !opts.revisionOf && !opts.retryOf && o.desk?.dialectic !== false && dialecticFor(agent, project.mode);
  let res = await streamReply({
    projectId: opts.projectId,
    agent,
    system,
    prompt: dialectic ? `${prompt}\n\nBu ilk taslağın (Tez). Eleştirel Düşünce Danışmanı ardından onu klişe denetiminden geçirecek; sen yine de elindeki en iyi versiyonu yaz.` : prompt,
    maxOutputTokens: 8000,
    taskId: task.id,
    toolsFor: (r) => agentTools(agent, r, opts.projectId, task.id),
  });
  if (!res) {
    saveTask(task.id, { status: "failed" });
    return;
  }
  if (dialectic) res = (await runDialectic({ agent, project, task, prompt, system, thesis: res })) ?? res;

  const versions = [...o.versions, { n: o.versions.length + 1, content: res.text.trim(), messageId: res.messageId, model: res.label, at: now() }];

  if (o.desk?.approval ?? agent.requiresApproval) {
    const approval = db()
      .insert(schema.approvals)
      .values({
        taskId: task.id,
        agentId: agent.id,
        title: versions.length > 1 ? `${task.title} (v${versions.length})` : task.title,
        summary: res.text.trim(),
        payloadJson: { version: versions.length, messageId: res.messageId, model: res.label },
      })
      .returning()
      .get();
    saveTask(task.id, { status: "waiting_approval", outputJson: { ...o, versions, approvalId: approval.id, pendingFeedback: undefined } });
    tagMessage(res.messageId, { model: res.label, taskId: task.id, approvalId: approval.id, version: versions.length });
    setAgentStatus(agent.id, "waiting_approval", opts.projectId);
    emit({ type: "approvals_changed" });
  } else {
    saveTask(task.id, { status: "done", outputJson: { ...o, versions } });
    settle(agent.id, opts.projectId);
  }
  // Seslendirme ücretsiz ve hızlıdır: replik bloğu varsa kendiliğinden gerçek sese dönüşür.
  if (extractVoiceBlocks(res.text).length)
    await produceMedia({ projectId: opts.projectId, kind: "voice", messageId: res.messageId, index: 0 }).catch((e) =>
      console.warn("[Stüdyo OS] Otomatik seslendirme başlatılamadı:", (e as Error).message),
    );
}

/** Belgesel Masası gibi sıralı hatlar için: görevi başlatır, kaydın kimliğini hemen döndürür. */
export function startAgentTask(opts: { projectId: string; agentId: string; title: string; brief: string; desk?: DeskOptions }): string {
  const a = agentById(opts.agentId);
  if (!a?.isActive) throw new UserError(`Bu adım için gereken ajan (${a?.name ?? opts.agentId}) atölyede yok ya da pasif. Ajan Stüdyosu'ndan etkinleştir.`);
  let taskId = "";
  runAgentTask({ ...opts, onTask: (id) => (taskId = id) }).catch((e) => {
    setAgentStatus(opts.agentId, "idle", opts.projectId);
    if (taskId) saveTask(taskId, { status: "failed" });
    if (isStop(e)) return;
    console.error("[Stüdyo OS] Belgesel görevi hatası:", e);
    systemNote(opts.projectId, `**${a.name}** görevi yarıda kaldı: ${(e as Error)?.message?.slice(0, 200) || "bilinmeyen hata"}.`, a.id, { kind: "error" });
  });
  if (!taskId) throw new UserError("Görev başlatılamadı.");
  return taskId;
}

/* ---------------- Diyalektik: Tez → Antitez → Sentez (Auteur) ---------------- */

/** Auteur modunda yaratıcı ajanların işi Eleştirel Düşünce Danışmanı'ndan geçer. STUDYO_DIYALEKTIK=kapali ile kapanır. */
function dialecticFor(agent: Agent, mode: string): boolean {
  if (mode !== "AUTEUR") return false;
  if (/^(kapali|kapalı|off|0|false)$/i.test(process.env.STUDYO_DIYALEKTIK ?? "")) return false;
  if ([CRITIC_ID, DIRECTOR_ID, PRODUCER_ID, TECH_ID, SECURITY_ID].includes(agent.id)) return false;
  const critic = agentById(CRITIC_ID);
  return !!critic?.isActive;
}

const clipText = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n…(kısaltıldı)` : s);

async function runDialectic(d: {
  agent: Agent;
  project: NonNullable<ReturnType<typeof projectById>>;
  task: Task;
  prompt: string;
  system: string;
  thesis: StreamResult;
}): Promise<StreamResult | null> {
  const critic = agentById(CRITIC_ID);
  if (!critic) return null;
  const { project, task, agent } = d;
  tagMessage(d.thesis.messageId, { stage: "tez" });
  recordLineage({ projectId: project.id, taskId: task.id, agentId: agent.id, kind: "thesis", title: "Tez", content: d.thesis.text });
  const [card] = drawConstraints(project.type, 1);

  const antiSystem =
    buildSystem(critic, project, undefined, `${task.title}`) +
    `\n\n# Görevin: Antitez\nBir meslektaşın ilk taslağını (Tez) okuyacaksın. Nezaketen onaylamak, övmek ya da "güzel olmuş ama" diye başlamak yasak. Yanıtın üç kısa bölümden oluşur (toplam en fazla ~230 kelime):\n1. **Klişe denetimi:** Tezdeki 2-4 klişeyi, kolay yolu, açıklayıcı ya da didaktik anı somut olarak adlandır (alıntılayarak).\n2. **Kısıt kartı:** Masaya sürdüğün kartı aynen yaz ve bu işe nasıl uygulanacağını tek paragrafta göster.\n3. **Tek soru:** Sentezi derinleştirecek, cevabı kolay olmayan tek bir soru sor.\nYeni bir versiyon yazma; işi ${agent.name} yeniden yazacak.`;
  const antiPrompt = `# Görev\n**${task.title}**\n${out(task).brief}\n\n# ${agent.name} — Tez\n"""\n${clipText(d.thesis.text.trim(), 7000)}\n"""\n\n# Masaya süreceğin yaratıcı kısıt kartı\n${card ? `"${card.kart}"` : "Kart destesi okunamadı: kendi kısıtını öner."}`;

  const anti = await streamReply({ projectId: project.id, agent: critic, system: antiSystem, prompt: antiPrompt, maxOutputTokens: 3000, taskId: task.id });
  if (!anti) return null;
  tagMessage(anti.messageId, { stage: "antitez", card: card ? { no: card.no, kart: card.kart } : null });
  {
    const pa = parseAntithesis(anti.text);
    for (const c of pa.cliches) recordLineage({ projectId: project.id, taskId: task.id, agentId: critic.id, kind: "cliche", title: "Elenen klişe", content: c });
    if (card) recordLineage({ projectId: project.id, taskId: task.id, agentId: critic.id, kind: "constraint", title: `Kısıt kartı №${card.no}`, content: card.kart, meta: { no: card.no } });
    if (pa.question) recordLineage({ projectId: project.id, taskId: task.id, agentId: critic.id, kind: "question", title: "Danışmanın sorusu", content: pa.question });
  }
  settle(critic.id, project.id);

  const synPrompt = `${d.prompt}\n\n# Tezin (ilk taslağın)\n"""\n${clipText(d.thesis.text.trim(), 7000)}\n"""\n\n# Antitez — ${critic.name}\n"""\n${clipText(anti.text.trim(), 3000)}\n"""\n\n# Sentez\nAntitezdeki klişe eleştirisini ciddiye al ve kısıt kartını uygula; kartın bir kısmını bilerek uygulamıyorsan tek cümleyle nedenini söyle. Tezi savunmaya çalışma, eleştiriyi de kör uygulama: ikisinin üstüne çıkan üçüncü versiyonu yaz. Önce tek cümleyle neyi değiştirdiğini söyle, sonra işin son hâlini eksiksiz ver.`;
  const syn = await streamReply({
    projectId: project.id,
    agent,
    system: d.system,
    prompt: synPrompt,
    maxOutputTokens: 8000,
    taskId: task.id,
    toolsFor: (r) => agentTools(agent, r, project.id, task.id),
  });
  if (!syn) return null;
  tagMessage(syn.messageId, { stage: "sentez" });
  recordLineage({ projectId: project.id, taskId: task.id, agentId: agent.id, kind: "synthesis", title: "Sentez", content: syn.text });
  return syn;
}

/**
 * Ajanın MCP araçları. Yalnızca allowed_mcps listesindeki sunucular. Ayar "auto" ise yerel (Ollama)
 * modelde en fazla 6 araç verilir: işlemcide uzun araç tanımları yanıtı geciktirir.
 */
async function agentTools(agent: Agent, r: ResolvedModel, projectId: string, taskId: string | null): Promise<ToolSet | undefined> {
  const mode = readSettings().mcpTools;
  if (mode === "off" || !agent.allowedMcps?.length) return undefined;
  const { tools, names } = await toolsForAgent(
    agent.allowedMcps,
    {
      agentId: agent.id,
      projectId,
      taskId,
      requestApproval: (p) => requestToolApproval({ ...p, agentId: agent.id, projectId }),
      localImage: async (prompt) => {
        const res = await produceImage({ projectId, prompt, agentId: agent.id });
        return res.queuedForApproval ? "Onay Merkezi'ne düştü." : "Görsel üretimi başladı; sohbete ve Eserler'e düşecek.";
      },
    },
    isLocalModel(r) && mode === "auto" ? 6 : 16,
  );
  return names.length ? tools : undefined;
}

/** Ücretli/kritik araç çağrısı: önce Onay Merkezi. */
function requestToolApproval(p: { server: string; tool: string; args: Record<string, unknown>; title: string; agentId: string; projectId: string }, hero?: HeroInfo) {
  const h = hero ?? lastHero() ?? { name: "Hero API", imageModel: "", clipModel: "", imageCost: "?", clipCost: "?" };
  const summary =
    p.tool === "video_uret_bulut"
      ? `**Ücretli bulut video (${h.name} · ${h.clipModel}).** Onaylarsan ${p.args.gorsel ? "seçtiğin görselden başlayan " : ""}5 saniyelik bir klip üretilir. Tahmini ücret: **${h.clipCost}**.\n\nİstem: ${String(p.args.istem ?? "")}`
      : p.server === "fal_media" || p.tool.startsWith("gorsel")
      ? `**Ücretli bulut görsel (${h.name} · ${h.imageModel}).** Onaylarsan görsel üretilir. Tahmini ücret: **${h.imageCost}**.\n\nİstem: ${String(p.args.istem ?? p.args.prompt ?? "")}`
      : `**${p.server}** sunucusunun **${p.tool}** aracı çağrılmak isteniyor.\n\n\`\`\`\n${JSON.stringify(p.args, null, 2).slice(0, 1500)}\n\`\`\``;
  const row = db()
    .insert(schema.approvals)
    .values({
      agentId: p.agentId,
      title: p.title.slice(0, 120),
      summary,
      payloadJson:
        p.tool === "video_uret_bulut"
          ? { kind: "video", projectId: p.projectId, prompt: String(p.args.istem ?? ""), agentId: p.agentId, imageId: p.args.gorsel ? String(p.args.gorsel) : undefined }
          : p.server === "fal_media"
          ? { kind: "image", projectId: p.projectId, prompt: String(p.args.istem ?? p.args.prompt ?? ""), agentId: p.agentId }
          : { kind: "mcp_call", projectId: p.projectId, server: p.server, tool: p.tool, args: p.args, agentId: p.agentId },
    })
    .returning()
    .get();
  emit({ type: "approvals_changed" });
  return row.id;
}

/** Görevsiz onaylar (ücretli görsel, kritik MCP çağrısı) */
async function onPayloadApproval(approval: Approval) {
  const pl = (approval.payloadJson ?? {}) as { kind?: string; projectId?: string; prompt?: string; agentId?: string; imageId?: string; server?: string; tool?: string; args?: Record<string, unknown>; messageId?: string };
  if (!pl.projectId) return;
  if (pl.kind === "plan_run") {
    onPlanApproval(String((pl as { planId?: string }).planId ?? ""), approval.status === "approved");
    return;
  }
  if (pl.kind === "belgesel_final") {
    const { onFinalDecision } = await import("@/lib/documentary/desk");
    await onFinalDecision(approval);
    return;
  }
  if (approval.status !== "approved") {
    systemNote(pl.projectId, `**${approval.title}** onaylanmadı; çalıştırılmadı.`, pl.agentId ?? null);
    return;
  }
  if (pl.kind === "video" && pl.prompt) {
    await produceMedia({ projectId: pl.projectId, kind: "video", text: pl.prompt, agentId: pl.agentId, imageId: pl.imageId, hero: true, approved: true }).catch((e) =>
      systemNote(pl.projectId!, `Video üretilemedi: ${(e as Error).message}`),
    );
    return;
  }
  if (pl.kind === "image" && pl.prompt) {
    await produceImage({ projectId: pl.projectId, prompt: pl.prompt, agentId: pl.agentId, approved: true, hero: true }).catch((e) =>
      systemNote(pl.projectId!, `Görsel üretilemedi: ${(e as Error).message}`),
    );
    return;
  }
  if (pl.kind === "mcp_call" && pl.server && pl.tool) {
    try {
      const out = await callApproved(pl.server, pl.tool, pl.args ?? {});
      systemNote(pl.projectId, `**${pl.server} · ${pl.tool}** onayla çalıştırıldı.\n\n${out.slice(0, 1500)}`, pl.agentId ?? null);
    } catch (e) {
      systemNote(pl.projectId, `**${pl.server} · ${pl.tool}** çalıştırılamadı: ${(e as Error).message}`, pl.agentId ?? null);
    }
  }
}

/* ---------------- Zevk Motoru ---------------- */

function appendJsonl(record: Record<string, unknown>) {
  fs.mkdirSync(paths.dataset, { recursive: true });
  fs.appendFileSync(path.join(paths.dataset, "preferences.jsonl"), JSON.stringify(record) + "\n", "utf8");
}

export function preferenceCount(): number {
  try {
    return fs.readFileSync(path.join(paths.dataset, "preferences.jsonl"), "utf8").split("\n").filter((l) => l.trim()).length;
  } catch {
    return 0;
  }
}

/** Geri bildirimi tek cümlelik, genellenebilir bir derse çevirip lessons_learned.md'ye ekler. */
/** generateText çağrıları için: Claude kullanıldıysa harcamayı deftere yaz. */
function trackClaude(m: ResolvedModel, u: { inputTokens?: number; outputTokens?: number } | undefined, what: string, projectId?: string | null) {
  if (m.provider !== "anthropic" || !u) return;
  const usd = claudeCost(m.modelId, u.inputTokens ?? 0, u.outputTokens ?? 0);
  if (usd != null) recordCost({ kind: "llm", model: m.modelId, usd, detail: what, projectId });
}

async function addLesson(agent: Agent | undefined, taskTitle: string, feedback: string) {
  let lesson = feedback.replace(/\s+/g, " ").trim();
  try {
    const m = await resolveModel({ modelTier: "tier_fast", modelId: null });
    const r = await withModel(m, () => generateText({
      model: m.model,
      providerOptions: m.providerOptions,
      maxOutputTokens: 1500, // düşünen modeller bütçenin bir kısmını akıl yürütmeye harcar
      maxRetries: 0,
      system: "Sen bir sanat stüdyosunun hafıza arşivcisisin. Türkçe yazarsın.",
      prompt: `Kurucu, "${taskTitle}" işi için ${agent?.name ?? "bir ajan"}'a şu geri bildirimi verdi:\n"${feedback}"\n\nBundan, stüdyodaki tüm ajanların gelecekteki işlerde uygulayacağı TEK cümlelik, genellenebilir bir ders çıkar. Yalnızca cümleyi yaz.`,
    }));
    const t = r.text
      .split("\n")
      .map((x) => x.replace(/^["'\-\s*•]+|["'\s]+$/g, "").trim())
      .find((x) => x.length > 10);
    trackClaude(m, r.usage, "Ders özeti");
    if (t) lesson = t;
    else console.warn("[Stüdyo OS] Ders özeti boş döndü, ham not kullanılıyor:", JSON.stringify(r.text.slice(0, 200)));
  } catch (e) {
    // model yoksa ham geri bildirim ders olarak kalır
    console.warn("[Stüdyo OS] Ders özetlenemedi, ham not kullanılıyor:", (e as Error).message);
  }
  const line = `- ${now().slice(0, 10)} · ${agent?.name ?? "Stüdyo"} · ${lesson}\n`;
  fs.mkdirSync(paths.memory, { recursive: true });
  fs.appendFileSync(paths.lessons, line, "utf8");
  emit({ type: "journal_changed" });
}

function recordTaste(t: Task, kind: "approved" | "revision" | "rejected", feedback: string | null) {
  const o = out(t);
  const last = o.versions.at(-1);
  const earlier = o.versions.slice(0, -1).map((v) => v.content);
  const project = projectById(t.projectId);
  const prompt = `${t.title}\n\n${o.brief}`;

  db()
    .insert(schema.tasteFeedback)
    .values({
      projectId: t.projectId,
      mediaType: "text",
      prompt,
      chosenRef: kind === "approved" ? last?.content ?? null : null,
      rejectedRefsJson: kind === "approved" ? earlier : last ? [last.content] : [],
      notes: [kind, t.assignedAgentId, feedback].filter(Boolean).join(" · "),
    })
    .run();

  const base = { agent_id: t.assignedAgentId, project_id: t.projectId, mode: project?.mode, task: t.title, created_at: now() };
  if (kind === "approved") {
    // DPO'ya hazır: onaylanan versiyon, önceki her versiyona karşı "chosen/rejected" çifti
    if (earlier.length) for (const r of earlier) appendJsonl({ type: "preference", prompt, chosen: last?.content, rejected: r, feedback, ...base });
    else appendJsonl({ type: "preference", prompt, chosen: last?.content, rejected: null, feedback, ...base });
  } else {
    appendJsonl({ type: kind, prompt, chosen: null, rejected: last?.content ?? null, feedback, ...base });
  }
  emit({ type: "journal_changed" });
}

function seal(t: Task, by: "approval" | "gatekeeper") {
  const o = out(t);
  saveTask(t.id, { status: "done", outputJson: { ...o, sealedAt: now(), lockedBy: by, pendingFeedback: undefined } });
  const agent = t.assignedAgentId ? agentById(t.assignedAgentId) : undefined;
  systemNote(
    t.projectId,
    `**${t.title}** mühürlendi${o.versions.length > 1 ? ` (v${o.versions.length})` : ""}. ${agent?.name ?? "Ajan"} imzasıyla atölye günlüğüne işlendi.`,
    t.assignedAgentId,
    { kind: "seal", taskId: t.id, by },
  );
  recordLineage({
    projectId: t.projectId,
    taskId: t.id,
    agentId: t.assignedAgentId,
    kind: "sealed",
    title: "Mühür",
    content: by === "gatekeeper" ? "Yapımcı önerisiyle kilitlendi." : "Kurucu onayladı ve mühürledi.",
    meta: { versions: o.versions.length, by },
  });
  emit({ type: "sealed", projectId: t.projectId, title: t.title, agentId: t.assignedAgentId });
  if (t.assignedAgentId) settle(t.assignedAgentId, t.projectId);
}

/** Onay Merkezi kararından sonra çağrılır (karar satırı zaten güncellenmiştir). */
export async function onApprovalDecision(approval: Approval) {
  if (!approval.taskId) return onPayloadApproval(approval);
  const t = taskById(approval.taskId);
  if (!t) return;
  const agent = t.assignedAgentId ? agentById(t.assignedAgentId) : undefined;
  const feedback = approval.userFeedback ?? "";

  const before = out(t);
  const evolve = (kind: "approved" | "edited" | "revision" | "rejected", chosen: string | null, rejected: string[]) =>
    learnPrinciple({ agentId: t.assignedAgentId, kind, projectId: t.projectId, taskTitle: t.title, brief: before.brief, chosen, rejected, feedback })
      .then((p) => p && systemNote(t.projectId, `**Evrim Hafızası** · ${agent?.name ?? "Ajan"} senden bir ilke öğrendi: _${p.principle}_`, t.assignedAgentId, { kind: "principle", principleId: p.id }))
      .catch((e) => console.warn("[Stüdyo OS] Evrim Hafızası:", (e as Error).message));

  if (approval.status === "approved") {
    const edited = (approval.payloadJson as { editedContent?: string } | null)?.editedContent;
    let original: string | null = null;
    if (edited && before.versions.length) {
      // Kurucunun düzelttiği hâl ana taslak olur; ajanın yazdığı hâl kanıt olarak kalır
      const last = before.versions.at(-1)!;
      original = last.content;
      const versions = [...before.versions.slice(0, -1), { ...last, content: edited, model: `${last.model} · kurucu düzeltmesi` }];
      saveTask(t.id, { outputJson: { ...before, versions } });
      systemNote(t.projectId, `**${t.title}**: kurucunun düzelttiği hâl ana taslak oldu.\n\n${edited}`, t.assignedAgentId, { kind: "edited", taskId: t.id });
      recordLineage({ projectId: t.projectId, taskId: t.id, agentId: t.assignedAgentId, kind: "edit", title: "Kurucu düzeltmesi", content: edited, meta: { before: original.slice(0, 1500) } });
    }
    const fresh = taskById(t.id)!;
    recordTaste(fresh, "approved", feedback || null);
    seal(fresh, "approval"); // mühür hemen; ders ve ilke özetlemesi arkadan gelir
    if (feedback) await addLesson(agent, t.title, feedback);
    const o = out(fresh);
    void evolve(edited ? "edited" : "approved", o.versions.at(-1)?.content ?? null, original ? [original] : o.versions.slice(0, -1).map((v) => v.content));
    return;
  }

  if (approval.status === "rejected") {
    recordTaste(t, "rejected", feedback);
    recordLineage({ projectId: t.projectId, taskId: t.id, agentId: t.assignedAgentId, kind: "rejected", title: "Red", content: feedback || "Kurucu reddetti." });
    saveTask(t.id, { status: "failed" });
    if (t.assignedAgentId) settle(t.assignedAgentId, t.projectId, "idle");
    systemNote(t.projectId, `**${t.title}** reddedildi. Not Zevk Motoru'na işlendi; ajanlar bir dahaki işte bunu bilecek.`, t.assignedAgentId);
    await addLesson(agent, t.title, feedback);
    void evolve("rejected", null, before.versions.slice(-1).map((v) => v.content));
    return;
  }

  // Revizyon
  const count = t.revisionCount + 1;
  saveTask(t.id, { revisionCount: count, outputJson: { ...out(t), pendingFeedback: feedback } });
  recordTaste({ ...t, revisionCount: count }, "revision", feedback);
  // Ders arkada özetlenir; revizyon beklemeden başlar
  addLesson(agent, t.title, feedback).then(() => emit({ type: "journal_changed" }));
  void evolve("revision", null, before.versions.slice(-1).map((v) => v.content));

  const project = projectById(t.projectId);
  const o = out(taskById(t.id)!);
  const threshold = (o.gatekeeperWaivedAt ?? 0) + maxRevisions(project?.mode ?? "AUTEUR");
  if (count >= threshold) {
    await gatekeeperIntervene(taskById(t.id)!, count);
    return;
  }
  await runAgentTask({ projectId: t.projectId, agentId: t.assignedAgentId!, title: t.title, brief: o.brief, revisionOf: { taskId: t.id, feedback } });
}

/* ---------------- Yapımcı (Gatekeeper) ---------------- */

async function gatekeeperIntervene(t: Task, count: number) {
  const producer = agentById(PRODUCER_ID);
  const project = projectById(t.projectId);
  const worker = t.assignedAgentId ? agentById(t.assignedAgentId) : undefined;
  saveTask(t.id, { status: "waiting_approval" });
  if (t.assignedAgentId) setAgentStatus(t.assignedAgentId, "idle", t.projectId);

  const template = `**${t.title}** üzerinde ${count}. revizyondayız. Detaycılık değerli, ama her tur zaman ve enerji demek. Mevcut versiyonu kilitleyip sıradaki sahneye geçebiliriz ya da bilinçli olarak derinleşmeye devam edebiliriz. Karar senin.`;
  let content = template;

  if (producer && project) {
    setAgentStatus(producer.id, "thinking", t.projectId);
    try {
      const m = await resolveModel(producer);
      const r = await withModel(m, () => generateText({
        model: m.model,
        providerOptions: m.providerOptions,
        maxOutputTokens: 1800,
        maxRetries: 0,
        system: buildSystem(producer, project),
        prompt: `"${t.title}" görevi ${worker?.name ?? "bir ajan"} tarafından yürütülüyor ve kurucu ${count}. kez revizyon istedi. Son not: "${out(t).pendingFeedback ?? ""}". Yapımcı olarak nazik, sıcak ve kısa (en fazla 70 kelime) bir müdahale yaz: zaman/enerji dengesini hatırlat, iki seçeneği ("Kilitleyip Geç" ve "Derinleşmeye Devam Et") öner. Buton metinlerini yazma, sadece mesajı yaz.`,
      }));
      trackClaude(m, r.usage, "Yapımcı müdahalesi", t.projectId);
      if (r.text.trim().length > 20) content = r.text.trim();
    } catch {
      /* şablon mesaj kullanılır */
    }
  }

  const msg = insertMessage({
    projectId: t.projectId,
    senderType: producer ? "agent" : "system",
    senderId: producer?.id ?? null,
    content,
    attachmentsJson: { kind: "gatekeeper", taskId: t.id, revision: count, resolved: null },
  });
  saveTask(t.id, { outputJson: { ...out(taskById(t.id)!), gatekeeperMessageId: msg.id } });
  if (producer) setAgentStatus(producer.id, "waiting_approval", t.projectId);
}

export async function gatekeeperChoice(taskId: string, choice: "lock" | "continue") {
  const t = taskById(taskId);
  if (!t) throw new Error("Görev bulunamadı");
  const o = out(t);
  if (!o.gatekeeperMessageId || o.sealedAt) throw new Error("Bu karar zaten verilmiş");

  const gm = db().select().from(schema.messages).where(eq(schema.messages.id, o.gatekeeperMessageId)).get();
  if (gm) updateMessage(gm.id, { attachmentsJson: { ...(gm.attachmentsJson as object), resolved: choice } });
  setAgentStatus(PRODUCER_ID, "idle", t.projectId);

  if (choice === "lock") {
    saveTask(t.id, { outputJson: { ...o, gatekeeperMessageId: undefined } });
    const fresh = taskById(t.id)!;
    recordTaste(fresh, "approved", "Yapımcı önerisiyle kilitlendi");
    seal(fresh, "gatekeeper");
    return { ok: true };
  }

  saveTask(t.id, { outputJson: { ...o, gatekeeperMessageId: undefined, gatekeeperWaivedAt: t.revisionCount } });
  runAgentTask({
    projectId: t.projectId,
    agentId: t.assignedAgentId!,
    title: t.title,
    brief: o.brief,
    revisionOf: { taskId: t.id, feedback: o.pendingFeedback ?? "Derinleşmeye devam et." },
  }).catch((e) => console.error("[Stüdyo OS] Revizyon hatası:", e));
  return { ok: true };
}

/* ---------------- Atölye Günlüğü ---------------- */

export function journal() {
  const d = db();
  const sealedRows = d
    .select({ id: schema.tasks.id, title: schema.tasks.title, agentId: schema.tasks.assignedAgentId, out: schema.tasks.outputJson, projectId: schema.tasks.projectId })
    .from(schema.tasks)
    .where(and(eq(schema.tasks.status, "done"), sql`json_extract(${schema.tasks.outputJson}, '$.sealedAt') IS NOT NULL`))
    .orderBy(desc(sql`json_extract(${schema.tasks.outputJson}, '$.sealedAt')`))
    .all();
  const names = new Map(d.select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).all().map((a) => [a.id, a.name]));
  const revisions = d.select({ n: sql<number>`coalesce(sum(${schema.tasks.revisionCount}),0)` }).from(schema.tasks).get()?.n ?? 0;
  const tasksDone = d.select({ n: sql<number>`count(*)` }).from(schema.tasks).where(and(eq(schema.tasks.status, "done"), isNotNull(schema.tasks.assignedAgentId))).get()?.n ?? 0;
  let lessons = 0;
  try {
    lessons = fs.readFileSync(paths.lessons, "utf8").split("\n").filter((l) => l.startsWith("- ")).length;
  } catch {}
  return {
    preferences: preferenceCount(),
    target: PREFERENCE_TARGET,
    sealed: sealedRows.length,
    lessons,
    revisions: Number(revisions),
    tasksDone: Number(tasksDone),
    recent: sealedRows.slice(0, 6).map((r) => ({
      title: r.title,
      agent: names.get(r.agentId ?? "") ?? "",
      sealedAt: (r.out as TaskOutput | null)?.sealedAt ?? null,
      versions: (r.out as TaskOutput | null)?.versions?.length ?? 1,
    })),
  };
}

/* ---------------- Görsel üretimi ---------------- */

/**
 * Bir görsel istemini çalıştırır ve sonucu sohbete (istemi yazan ajanın adıyla) düşürür.
 * Kaynak: ajan mesajındaki ```gorsel bloğu (messageId + index) ya da Eserler'den serbest istem.
 */
export async function produceImage(input: {
  projectId: string;
  prompt?: string;
  messageId?: string;
  index?: number;
  agentId?: string | null;
  /** Ücretli motor için Onay Merkezi'nden onay alındı */
  approved?: boolean;
  /** Kurucu bu görsel için açıkça Hero API (Higgsfield/fal.ai) istedi */
  hero?: boolean;
}): Promise<{ ok: boolean; messageId?: string; queuedForApproval?: boolean; unavailable?: boolean }> {
  let prompt = input.prompt?.trim() ?? "";
  let agentId: string | null = input.agentId ?? null;
  let taskId: string | null = null;
  if (input.messageId) {
    const m = db().select().from(schema.messages).where(eq(schema.messages.id, input.messageId)).get();
    if (!m) throw new UserError("Mesaj bulunamadı.");
    prompt = extractImagePrompts(m.content)[input.index ?? 0] ?? "";
    agentId = m.senderId;
    taskId = ((m.attachmentsJson ?? {}) as { taskId?: string }).taskId ?? null;
  }
  if (prompt.length < 4) throw new UserError("Görsel istemi boş.");
  const status = await engineStatus(true);
  const who = agentId ?? "art_director";

  // Motor yoksa çökme yok: Teknik Servis ne eksik olduğunu ve iki yolu söyler.
  const engine = input.hero ? status.hero.id : status.active;
  const paid = engine === "fal" || engine === "higgsfield";
  if (!engine) {
    insertMessage({
      projectId: input.projectId,
      senderType: "agent",
      senderId: agentById(TECH_ID)?.isActive ? TECH_ID : who,
      content: input.hero
        ? "**Hero API bağlı değil.** Ayarlar → Medya Motorları'ndan Higgsfield (API anahtarı ya da CLI girişi) veya fal.ai bağlayabilir ya da aynı görseli ücretsiz bulutla üretebilirsin."
        : `**Yerel motor kapalı — Hafif Mod veya onaylı Bulut API ile devam et.** ${status.summary}\n\nYollar:\n- **Ücretsiz bulut:** Ayarlar → Medya Motorları → Yönlendirme'yi "Otomatik" ya da "Ücretsiz bulut" yap.\n- **Hafif Mod:** ajanlar istem yazmaya devam eder; motor açılınca "Görseli üret" ile tek tuşla üretilir.\n- **Onaylı Bulut API:** Higgsfield ya da fal.ai bağla; her ücretli görsel önce Onay Merkezi'ne düşer.`,
      attachmentsJson: { kind: "service", retryTaskId: null, resolved: null },
    });
    return { ok: false, unavailable: true };
  }

  // Ücretli motor: önce Onay Merkezi
  if (paid && !input.approved) {
    requestToolApproval({ server: "fal_media", tool: "gorsel_uret_bulut", args: { istem: prompt }, title: `Ücretli görsel: ${prompt.slice(0, 60)}`, agentId: who, projectId: input.projectId }, status.hero);
    systemNote(input.projectId, `Görsel isteği **Onay Merkezi**'ne düştü: ${status.hero.name} ücretli olduğu için onayını bekliyor.`, who);
    return { ok: true, queuedForApproval: true };
  }

  setAgentStatus(who, "working", input.projectId);
  const pending = insertMessage({
    projectId: input.projectId,
    senderType: "agent",
    senderId: who,
    content: "",
    attachmentsJson: { kind: "image", pending: true, prompt, engine },
  });
  generateImage({ prompt, projectId: input.projectId, agentId, taskId, sourceMessageId: input.messageId ?? null, hero: paid })
    .then((img) => {
      if (img.engine === "fal" || img.engine === "higgsfield")
        recordCost({ kind: "image", model: img.model, usd: heroImageUsd(img.engine, img.via), detail: `${img.via === "cli" ? "[abonelik kredisi] " : ""}${prompt.slice(0, 80)}`, projectId: input.projectId });
      updateMessage(pending.id, {
        content: `Görsel hazır.`,
        attachmentsJson: { kind: "image", imageId: img.id, prompt, engine: img.engine, model: img.model },
      });
      emit({ type: "media_changed" });
      settle(who, input.projectId);
    })
    .catch((e: Error) => {
      updateMessage(pending.id, {
        senderType: "agent",
        senderId: agentById(TECH_ID)?.isActive ? TECH_ID : who,
        content: `Görsel üretilemedi. ${e.message}`,
        attachmentsJson: { kind: "service", retryTaskId: null, resolved: null, ...(!paid && status.hero.id ? { heroRetry: { kind: "image", prompt, cost: status.hero.imageCost, provider: status.hero.name } } : {}) },
      });
      settle(who, input.projectId, "idle");
    });
  return { ok: true, messageId: pending.id };
}

export type MediaJob = "voice" | "music" | "video" | "scene" | "film";

const MEDIA_LABEL: Record<MediaJob, { name: string; who: string }> = {
  voice: { name: "Seslendirme", who: "sound_designer" },
  music: { name: "Müzik", who: "composer" },
  video: { name: "Video klip", who: "storyboard_animator" },
  scene: { name: "Kod sahnesi", who: "storyboard_animator" },
  film: { name: "Animatik", who: "editor" },
};

/**
 * Ses, müzik, video ve kurgu üretimi. Mesajdaki bloktan (messageId + index) ya da doğrudan metinden.
 * Uzun sürer: hemen bir "hazırlanıyor" mesajı döner, iş bitince aynı mesaj oynatıcıya dönüşür.
 */
export async function produceMedia(input: {
  projectId: string;
  kind: MediaJob;
  text?: string;
  messageId?: string;
  index?: number;
  agentId?: string | null;
  hero?: boolean;
  approved?: boolean;
  /** Video klip bu görselden başlasın (görselden videoya) */
  imageId?: string;
}): Promise<{ ok: boolean; messageId?: string; queuedForApproval?: boolean }> {
  const project = projectById(input.projectId);
  if (!project) throw new UserError("Proje bulunamadı.");
  if (input.kind === "film" && project.type === "documentary") throw new UserError(DOCUMENTARY_ONLY);
  let text = input.text?.trim() ?? "";
  let agentId: string | null = input.agentId ?? null;
  if (input.messageId) {
    const m = db().select().from(schema.messages).where(eq(schema.messages.id, input.messageId)).get();
    if (!m) throw new UserError("Mesaj bulunamadı.");
    const pick = input.kind === "voice" ? extractVoiceBlocks : input.kind === "music" ? extractMusicBlocks : input.kind === "scene" ? extractSceneBlocks : extractVideoBlocks;
    text = pick(m.content)[input.index ?? 0] ?? "";
    agentId = m.senderId;
  }
  const sourceImage = input.imageId ? findImage(input.imageId) : null;
  if (input.imageId && !sourceImage) throw new UserError("Görsel bulunamadı.");
  if (sourceImage && text.length < 3) text = `${sourceImage.prompt.slice(0, 600)}. Subtle cinematic motion, slow camera push in, natural movement.`;
  if (input.kind !== "film" && text.length < 3) throw new UserError("Üretilecek tarif boş.");
  const label = MEDIA_LABEL[input.kind];
  const who = agentId && agentById(agentId) ? agentId : agentById(label.who) ? label.who : DIRECTOR_ID;

  const hero = await heroProvider();
  if (input.kind === "video" && input.hero && !hero.id) throw new UserError("Hero API bağlı değil. Ayarlar → Medya Motorları'ndan Higgsfield ya da fal.ai bağla.");
  if (input.kind === "video" && input.hero && !input.approved) {
    requestToolApproval({ server: "fal_media", tool: "video_uret_bulut", args: { istem: text, ...(sourceImage ? { gorsel: sourceImage.id } : {}) }, title: `Ücretli video${sourceImage ? " (görselden)" : ""}: ${text.slice(0, 60)}`, agentId: who, projectId: input.projectId }, hero);
    systemNote(input.projectId, `Video isteği **Onay Merkezi**'ne düştü: ${hero.name} ücretli olduğu için onayını bekliyor.`, who);
    return { ok: true, queuedForApproval: true };
  }

  setAgentStatus(who, "working", input.projectId);
  const visual = input.kind === "video" || input.kind === "scene" || input.kind === "film";
  const pending = insertMessage({
    projectId: input.projectId,
    senderType: "agent",
    senderId: who,
    content: "",
    attachmentsJson: { kind: visual ? "video" : "audio", pending: true, prompt: text.slice(0, 400), mediaKind: input.kind },
  });
  const job = (async () => {
    if (input.kind === "voice") return synthesizeVoice({ script: text, projectId: input.projectId, agentId: who, sourceMessageId: input.messageId ?? null });
    if (input.kind === "music") return generateMusic({ block: text, projectId: input.projectId, agentId: who, sourceMessageId: input.messageId ?? null });
    if (input.kind === "scene") return generateCodeClip({ script: text, projectId: input.projectId, agentId: who, sourceMessageId: input.messageId ?? null });
    if (input.kind === "video")
      return generateClip({ prompt: text, hero: input.hero, projectId: input.projectId, agentId: who, sourceMessageId: input.messageId ?? null, imageFile: sourceImage ? imagePath(sourceImage) : null, imageId: sourceImage?.id ?? null });
    return assembleFilm({ projectId: input.projectId, projectName: project.title, agentId: who });
  })();
  job
    .then((m) => {
      if (m.engine === "fal" || m.engine === "higgsfield")
        recordCost({ kind: "video", model: m.model, usd: heroClipUsd(m.engine, m.durationSec ?? 5, m.via), detail: `${m.via === "cli" ? "[abonelik kredisi] " : ""}${text.slice(0, 80)}`, projectId: input.projectId });
      const extra = "fallbackReason" in m && m.fallbackReason ? `\n\n_Not: ${m.fallbackReason} Bu yüzden geçici bir yerel ambiyans konuldu; anahtar girince "Müziği üret" ile gerçeğini al._` : "";
      const rep = "report" in m && Array.isArray(m.report) ? `\n\n${(m.report as string[]).map((r) => `- ${r}`).join("\n")}` : "";
      updateMessage(pending.id, {
        content: `${label.name} hazır${m.durationSec ? ` (${Math.round(m.durationSec)} sn)` : ""}.${rep}${extra}`,
        attachmentsJson: { kind: visual ? "video" : "audio", mediaId: m.id, prompt: text.slice(0, 400), engine: m.engine, model: m.model, mediaKind: input.kind, subtitles: Boolean(m.subtitles) },
      });
      emit({ type: "media_changed" });
      settle(who, input.projectId);
    })
    .catch((e: Error) => {
      updateMessage(pending.id, {
        senderType: "agent",
        senderId: agentById(TECH_ID)?.isActive ? TECH_ID : who,
        content: `${label.name} üretilemedi. ${e.message}`,
        attachmentsJson: {
          kind: "service",
          retryTaskId: null,
          resolved: null,
          ...(input.kind === "video" && !input.hero && hero.id ? { heroRetry: { kind: "video", prompt: text, imageId: sourceImage?.id, cost: hero.clipCost, provider: hero.name } } : {}),
        },
      });
      settle(who, input.projectId, "idle");
    });
  return { ok: true, messageId: pending.id };
}

/** Eserler galerisi: mühürlenmiş işlerin son (onaylı) versiyonları. */
export function works(projectId?: string | null) {
  const d = db();
  const names = new Map(d.select({ id: schema.agents.id, name: schema.agents.name, department: schema.agents.department }).from(schema.agents).all().map((a) => [a.id, a]));
  const rows = d
    .select()
    .from(schema.tasks)
    .where(
      and(
        eq(schema.tasks.status, "done"),
        sql`json_extract(${schema.tasks.outputJson}, '$.sealedAt') IS NOT NULL`,
        projectId ? eq(schema.tasks.projectId, projectId) : sql`1 = 1`,
      ),
    )
    .orderBy(desc(sql`json_extract(${schema.tasks.outputJson}, '$.sealedAt')`))
    .all();
  return rows.map((t) => {
    const o = out(t);
    const last = o.versions.at(-1);
    const a = names.get(t.assignedAgentId ?? "");
    return {
      taskId: t.id,
      projectId: t.projectId,
      title: t.title,
      agentId: t.assignedAgentId,
      agent: a?.name ?? "",
      department: a?.department ?? "",
      sealedAt: o.sealedAt ?? null,
      lockedBy: o.lockedBy ?? "approval",
      versions: o.versions.length,
      model: last?.model ?? null,
      messageId: last?.messageId ?? null,
      content: last?.content ?? "",
      readerNotes: ((t.outputJson ?? {}) as { readerNotes?: { id: string; reader: string | null; excerpt: string; note: string; at: string }[] }).readerNotes ?? [],
    };
  });
}
