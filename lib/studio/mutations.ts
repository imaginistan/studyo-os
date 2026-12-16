/**
 * "Hayal Gücünü Zorla" — 3 Radikal Mutasyon
 *
 * Bir sahne, sinopsis ya da yazı üç radikal estetik evrene kırılır:
 *   minimal  · Minimalist & Sessiz     — fazlalıkları budanmış, boşluk ve atmosferle konuşan
 *   surreal  · Sürreal & Alegorik      — gerçekliği büken, toplumsal/felsefi metafora dönüşen
 *   ciplak   · Sert & Çıplak           — süssüz, doğrudan yüzleştiren belgesel gerçekçiliği
 * Kurucu birini seçince o versiyon ana taslak olur (göreve yeni versiyon olarak eklenir) ve
 * tercih Evrim Hafızası'na işlenir.
 */
import { generateText } from "ai";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { buildSystem } from "@/lib/llm/context";
import { friendlyModelError, NoProviderError, resolveModel, withModel } from "@/lib/llm/router";
import { claudeCost, recordCost } from "./costs";
import { emit, setAgentStatus } from "./events";
import { learnPrinciple } from "./evolution";
import { recordLineage } from "./lineage";
import { UserError } from "./service";

type Message = typeof schema.messages.$inferSelect;

export const MUTATIONS = [
  {
    key: "minimal",
    label: "Minimalist & Sessiz",
    brief:
      "Fazlalıkları tamamen buda. Diyaloğu, açıklamayı ve süsü en aza indir; anlamı boşluk, sessizlik, süre, ışık ve tek bir imge taşısın. Az ama keskin.",
  },
  {
    key: "surreal",
    label: "Sürreal & Alegorik",
    brief:
      "Gerçekliği bük. Fikri derin bir toplumsal ya da felsefi metafora dönüştür; rüya mantığı, alegori ve imgelerle konuş. Metafor açıklanmaz, yaşanır.",
  },
  {
    key: "ciplak",
    label: "Sert & Çıplak",
    brief:
      "Tüm süslemelerden arındır. Belgesel gerçekçiliğiyle, el kamerası çıplaklığında, doğrudan yüzleştir; somut ayrıntı, gerçek mekân, kaçışsız an. Duygu sömürüsü yok.",
  },
] as const;
export type MutationKey = (typeof MUTATIONS)[number]["key"];

export interface MutationOption {
  key: MutationKey;
  label: string;
  summary: string;
  content: string;
}
interface MutationAttachment {
  kind: "mutations";
  sourceMessageId: string | null;
  taskId: string | null;
  agentId: string | null;
  title: string;
  options: MutationOption[];
  chosen: MutationKey | null;
  draftMessageId?: string | null;
  model?: string;
}

const db = () => getDb();
const now = () => new Date().toISOString();
const DEFAULT_AGENT = "director";

function insertMessage(v: typeof schema.messages.$inferInsert): Message {
  const m = db().insert(schema.messages).values(v).returning().get();
  emit({ type: "message", projectId: m.projectId, message: m });
  return m;
}
function updateMessage(id: string, patch: Partial<typeof schema.messages.$inferInsert>) {
  const m = db().update(schema.messages).set(patch).where(eq(schema.messages.id, id)).returning().get();
  if (m) emit({ type: "message_update", projectId: m.projectId, message: m });
  return m;
}

interface TaskOut {
  brief?: string;
  versions?: { n: number; content: string; messageId: string; model: string; at: string }[];
  approvalId?: string;
  [k: string]: unknown;
}

/** Etiket satırlarını ve kod bloklarını (görsel/ses blokları) atmadan sade metin */
const MARK = /^\s*={3,}\s*(MINIMAL|SURREAL|SÜRREAL|CIPLAK|ÇIPLAK)\s*={3,}\s*$/gim;

function parseOptions(text: string): MutationOption[] {
  const found: { key: MutationKey; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  MARK.lastIndex = 0;
  while ((m = MARK.exec(text))) {
    const tag = m[1].toLocaleUpperCase("tr-TR");
    const key: MutationKey = tag.startsWith("M") ? "minimal" : tag.startsWith("S") ? "surreal" : "ciplak";
    found.push({ key, start: m.index + m[0].length, end: text.length });
  }
  for (let i = 0; i < found.length - 1; i++) found[i].end = text.lastIndexOf("\n", found[i + 1].start - 1);
  const out: MutationOption[] = [];
  for (const f of found) {
    if (out.some((o) => o.key === f.key)) continue;
    const body = text.slice(f.start, f.end).replace(MARK, "").trim();
    const sm = /^\s*(?:\*\*)?Özet(?:\*\*)?\s*:\s*(.+)$/im.exec(body);
    const summary = (sm?.[1] ?? body.split("\n").find((l) => l.trim()) ?? "").replace(/\*\*/g, "").trim().slice(0, 240);
    const content = (sm ? body.replace(sm[0], "") : body).trim();
    if (content.length > 20) out.push({ key: f.key, label: MUTATIONS.find((x) => x.key === f.key)!.label, summary, content });
  }
  return MUTATIONS.map((x) => out.find((o) => o.key === x.key)).filter(Boolean) as MutationOption[];
}

/** Kaynağı bul: sohbet mesajı ya da mühürlü görev (Eserler kartı). */
function source(input: { projectId?: string; messageId?: string; taskId?: string }) {
  let text = "";
  let title = "";
  let agentId: string | null = null;
  let taskId: string | null = input.taskId ?? null;
  let projectId = input.projectId ?? "";
  let sourceMessageId: string | null = input.messageId ?? null;

  if (input.messageId) {
    const m = db().select().from(schema.messages).where(eq(schema.messages.id, input.messageId)).get();
    if (!m) throw new UserError("Mesaj bulunamadı.", 404);
    const att = (m.attachmentsJson ?? {}) as { taskId?: string | null; kind?: string; options?: MutationOption[]; chosen?: string };
    projectId = m.projectId;
    agentId = m.senderType === "agent" ? m.senderId : null;
    taskId = taskId ?? att.taskId ?? null;
    text = m.content;
  }
  if (taskId) {
    const t = db().select().from(schema.tasks).where(eq(schema.tasks.id, taskId)).get();
    if (t) {
      const o = (t.outputJson ?? {}) as TaskOut;
      projectId = projectId || t.projectId;
      agentId = agentId ?? t.assignedAgentId;
      title = t.title;
      if (!text) {
        const last = o.versions?.at(-1);
        text = last?.content ?? "";
        sourceMessageId = sourceMessageId ?? last?.messageId ?? null;
      }
    }
  }
  text = text.trim();
  if (text.length < 40) throw new UserError("Mutasyon için en az birkaç cümlelik bir sahne, sinopsis ya da yazı gerekli.");
  if (!projectId) throw new UserError("Proje bulunamadı.", 404);
  return { text, title: title || text.split("\n").find((l) => l.trim())!.replace(/^[#*\s]+/, "").slice(0, 80), agentId, taskId, projectId, sourceMessageId };
}

/** Üç mutasyonu üretir, sohbete karşılaştırmalı kart olarak düşürür ve mesajı döner. */
export async function mutate(input: { projectId?: string; messageId?: string; taskId?: string }): Promise<Message> {
  const src = source(input);
  const d = db();
  const project = d.select().from(schema.projects).where(eq(schema.projects.id, src.projectId)).get();
  if (!project) throw new UserError("Proje bulunamadı.", 404);
  const agent =
    (src.agentId && d.select().from(schema.agents).where(eq(schema.agents.id, src.agentId)).get()) ||
    d.select().from(schema.agents).where(eq(schema.agents.id, DEFAULT_AGENT)).get();
  if (!agent) throw new UserError("Mutasyonu yazacak ajan bulunamadı.");

  setAgentStatus(agent.id, "thinking", project.id);
  let text = "";
  let label = "";
  try {
    const m = await resolveModel(agent);
    label = m.label;
    setAgentStatus(agent.id, "working", project.id);
    const r = await withModel(m, () =>
      generateText({
        model: m.model,
        providerOptions: m.providerOptions,
        maxOutputTokens: 9000,
        maxRetries: 1,
        system:
          buildSystem(agent, project, undefined, src.title) +
          `\n\n# Görevin: Hayal Gücünü Zorla (3 Radikal Mutasyon)\nSana verilen fikri üç ayrı, radikal estetik evrene kıracaksın. Bunlar ufak üslup farkları değil; aynı çekirdeğin üç ayrı sanatçı elinden çıkmış hâlleri olmalı. Kaynağın türünü koru (sahne ise sahne, sinopsis ise sinopsis, yazı ise yazı) ve uzunluğunu kabaca koru.`,
        prompt: `# Kaynak (${src.title})\n"""\n${src.text.slice(0, 9000)}\n"""\n\n# Üç evren\n${MUTATIONS.map((x, i) => `${String.fromCharCode(97 + i)}) **${x.label}:** ${x.brief}`).join("\n")}\n\n# Biçim (kesinlikle uy)\nHer mutasyon kendi işaret satırıyla başlar; işaret satırının hemen altına tek cümlelik "Özet:" satırı, sonra mutasyonun kendisi gelir. Başka giriş ya da kapanış yazma.\n\n===MINIMAL===\nÖzet: …\n(metin)\n\n===SURREAL===\nÖzet: …\n(metin)\n\n===CIPLAK===\nÖzet: …\n(metin)`,
      }),
    );
    text = r.text;
    if (m.provider === "anthropic" && r.usage) {
      const usd = claudeCost(m.modelId, r.usage.inputTokens ?? 0, r.usage.outputTokens ?? 0);
      if (usd != null) recordCost({ kind: "llm", model: m.modelId, usd, detail: `${agent.name} · 3 mutasyon`, projectId: project.id });
    }
  } catch (e) {
    setAgentStatus(agent.id, "idle", project.id);
    throw new UserError(e instanceof NoProviderError ? e.message : `Mutasyonlar üretilemedi: ${friendlyModelError(e)} Ayarlar'dan başka bir model seçebilir ya da Hafif Mod ile yerel modelle devam edebilirsin.`, 503);
  }
  setAgentStatus(agent.id, "done", project.id);
  setTimeout(() => setAgentStatus(agent.id, "idle", project.id), 6000);

  const options = parseOptions(text);
  if (options.length < 2) throw new UserError("Model üç mutasyonu istenen biçimde yazamadı; bir kez daha dene ya da daha güçlü bir model seç.", 502);

  const att: MutationAttachment = {
    kind: "mutations",
    sourceMessageId: src.sourceMessageId,
    taskId: src.taskId,
    agentId: agent.id,
    title: src.title,
    options,
    chosen: null,
    model: label,
  };
  return insertMessage({
    projectId: project.id,
    senderType: "agent",
    senderId: agent.id,
    content: `**Hayal Gücünü Zorla · 3 mutasyon** — "${src.title}"\n\n${options.map((o) => `- **${o.label}:** ${o.summary}`).join("\n")}\n\nBirini seç; seçtiğin ana taslak olur.`,
    attachmentsJson: att,
  });
}

/** Kurucu bir mutasyon seçti: ana taslak yap, sohbete yaz, Evrim Hafızası'na işle. */
export async function chooseMutation(messageId: string, key: MutationKey): Promise<{ message: Message; draft: Message }> {
  const d = db();
  const m = d.select().from(schema.messages).where(eq(schema.messages.id, messageId)).get();
  const att = (m?.attachmentsJson ?? null) as MutationAttachment | null;
  if (!m || att?.kind !== "mutations") throw new UserError("Mutasyon kartı bulunamadı.", 404);
  if (att.chosen) throw new UserError("Bu kartta zaten bir seçim yapılmış.", 409);
  const pick = att.options.find((o) => o.key === key);
  if (!pick) throw new UserError("Böyle bir mutasyon yok.");

  const draft = insertMessage({
    projectId: m.projectId,
    senderType: "agent",
    senderId: att.agentId,
    content: `**Ana taslak · ${pick.label}** — ${att.title}\n\n${pick.content}`,
    attachmentsJson: { kind: "main_draft", taskId: att.taskId, mutation: pick.key, model: att.model ?? null },
  });

  // Görev varsa seçilen versiyon yeni (son) versiyon olur: Eserler ve dışa aktarma bunu gösterir.
  if (att.taskId) {
    const t = d.select().from(schema.tasks).where(eq(schema.tasks.id, att.taskId)).get();
    if (t) {
      const o = (t.outputJson ?? {}) as TaskOut;
      const versions = [...(o.versions ?? [])];
      versions.push({ n: versions.length + 1, content: pick.content, messageId: draft.id, model: `mutasyon · ${pick.label}`, at: now() });
      d.update(schema.tasks).set({ outputJson: { ...o, versions } }).where(eq(schema.tasks.id, t.id)).run();
      // Onay bekleyen bir versiyon varsa Onay Merkezi de yeni ana taslağı göstersin
      if (t.status === "waiting_approval" && o.approvalId)
        d.update(schema.approvals)
          .set({ summary: pick.content, title: `${t.title} (v${versions.length} · ${pick.label})` })
          .where(eq(schema.approvals.id, o.approvalId))
          .run();
      emit({ type: "approvals_changed" });
      emit({ type: "sealed", projectId: t.projectId, title: t.title, agentId: t.assignedAgentId }); // Eserler tazelensin
    }
  }

  const message = updateMessage(m.id, { attachmentsJson: { ...att, chosen: pick.key, draftMessageId: draft.id } })!;
  recordLineage({
    projectId: m.projectId,
    taskId: att.taskId,
    agentId: att.agentId,
    kind: "mutation",
    title: `Mutasyon kararı · ${pick.label}`,
    content: pick.summary || pick.content.slice(0, 400),
    meta: { chosen: pick.key, label: pick.label, left: att.options.filter((o) => o.key !== pick.key).map((o) => ({ key: o.key, label: o.label, summary: o.summary })) },
  });

  const others = att.options.filter((o) => o.key !== pick.key);
  learnPrinciple({
    agentId: att.agentId,
    kind: "mutation",
    projectId: m.projectId,
    taskTitle: att.title,
    chosen: pick.content,
    rejected: others.map((o) => o.content),
    feedback: `Kurucu "${pick.label}" evrenini seçti; ${others.map((o) => `"${o.label}"`).join(" ve ")} evrenlerini bıraktı.`,
  })
    .then((p) => {
      if (p)
        insertMessage({
          projectId: m.projectId,
          senderType: "system",
          senderId: att.agentId,
          content: `**Evrim Hafızası** · seçiminden bir ilke öğrenildi: _${p.principle}_`,
          attachmentsJson: { kind: "principle", principleId: p.id },
        });
    })
    .catch((e) => console.warn("[Stüdyo OS] Mutasyon tercihi hafızaya işlenemedi:", (e as Error).message));

  return { message, draft };
}
