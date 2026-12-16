/**
 * Yazı Odası öğrenir: iki senaristin kararları Zevk Motoru'na ve ajanların Evrim Hafızası'na akar.
 *
 * - Kabul / bırakılan alternatif diyalog → data/dataset/preferences.jsonl'e chosen/rejected çifti (DPO'ya hazır)
 *   ve öneriyi yapan ajana (ya da yazarların ortak diyalog zevkini taşıyan @dialogue_doctor'a) tek cümlelik ilke.
 * - "Diyalog cilası" türündeki kayıtlar → eski/yeni satır çiftleri (model çağrısı yok, ucuz).
 * - Süreklilik uyarısına "Haklı" / "Yanlış alarm" → @continuity_supervisor neyin gerçek çelişki olduğunu öğrenir.
 * - "@dialogue_doctor'a sor" → ajan, bir yaratıcı kısıt kartıyla zorlanarak satıra alternatif önerir;
 *   kabul ya da red yine ona ders olur. Klişe öneri değil, itiraz: kart bunu şart koşar.
 */
import fs from "node:fs";
import path from "node:path";
import { generateText } from "ai";
import { paths } from "@/lib/paths";
import { getAgent } from "@/lib/studio/service";
import { emit, setAgentStatus } from "@/lib/studio/events";
import { drawConstraints, learnPrinciple, principlesText } from "@/lib/studio/evolution";
import { resolveModel, withModel, friendlyModelError } from "@/lib/llm/router";
import { claudeCost, recordCost } from "@/lib/studio/costs";
import { hunks, diffLines } from "./diff";
import { addNote, readScene } from "./scenes";
import { readBible, type SceneNote } from "./store";

const DIALOGUE_AGENT = "dialogue_doctor";
const CONTINUITY_AGENT = "continuity_supervisor";

function appendPreference(record: Record<string, unknown>) {
  try {
    fs.mkdirSync(paths.dataset, { recursive: true });
    fs.appendFileSync(path.join(paths.dataset, "preferences.jsonl"), JSON.stringify({ source: "writers_room", at: new Date().toISOString(), ...record }) + "\n", "utf8");
    emit({ type: "journal_changed" });
  } catch (e) {
    console.warn("[Stüdyo OS] Tercih kaydı yazılamadı:", (e as Error).message);
  }
}

const around = (content: string, line: number, r = 4) =>
  content
    .split("\n")
    .slice(Math.max(0, line - r), line + r + 1)
    .join("\n");

/** Alternatif diyalog notu kabul edildi ya da bırakıldı. */
export function learnFromSuggestion(input: { projectId: string; contentBefore: string; note: SceneNote; accepted: boolean; decidedBy: string; sceneTitle: string }) {
  const { note, accepted } = input;
  if (note.kind !== "alternatif" || note.suggestion == null) return;
  const original = note.anchor;
  const chosen = accepted ? note.suggestion : original;
  const rejected = accepted ? original : note.suggestion;
  appendPreference({
    type: "preference",
    media: "text",
    task: "dialogue_line",
    prompt: `Sahne: ${input.sceneTitle}\n${around(input.contentBefore, note.line)}`,
    chosen,
    rejected,
    feedback: note.text || null,
    suggested_by: note.author,
    decided_by: input.decidedBy,
    projectId: input.projectId,
  });
  const fromAgent = note.author.startsWith("@");
  // Ajanın önerisi: kabul de red de ona ders. Yazarlar arası öneri: yalnızca kabul, ortak diyalog zevkini besler.
  if (!fromAgent && !accepted) return;
  learnPrinciple({
    agentId: fromAgent ? note.author.slice(1) : DIALOGUE_AGENT,
    kind: fromAgent ? (accepted ? "approved" : "rejected") : "edited",
    projectId: null,
    taskTitle: `Yazı Odası: ${input.sceneTitle}`,
    // Ajanın kendi gerekçesi kurucunun notu değildir: brief'e girer, feedback'e değil (yoksa ilke ters çıkar)
    brief: fromAgent
      ? `Sahnedeki tek bir diyalog satırına alternatif önerdin. Kendi gerekçen: ${note.text || "—"}. ${input.decidedBy} önerini ${accepted ? "KABUL ETTİ, özgün satırın yerine seninkini koydu" : "BIRAKTI, özgün satırı korudu"}.`
      : `${note.author}, ortak yazarın satırına alternatif önerdi; ${input.decidedBy} kabul etti.${note.text ? ` Öneri notu: ${note.text}` : ""}`,
    chosen,
    rejected: [rejected],
    feedback: null,
  }).catch(() => {});
}

/** "Diyalog cilası" kaydındaki satır değişiklikleri: eski → yeni çiftleri. */
export function learnFromPolish(input: { projectId: string; before: string; after: string; author: string; sceneTitle: string }) {
  for (const h of hunks(diffLines(input.before, input.after))) {
    const was = h.del.join("\n").trim();
    const now = h.ins.join("\n").trim();
    if (!was || !now || was === now) continue;
    appendPreference({
      type: "preference",
      media: "text",
      task: "dialogue_polish",
      prompt: `Sahne: ${input.sceneTitle}\n${around(input.after, h.bStart)}`,
      chosen: now,
      rejected: was,
      feedback: null,
      decided_by: input.author,
      projectId: input.projectId,
    });
  }
}

/** Süreklilik uyarısına yazarın hükmü. */
export function learnFromWarning(input: { projectId: string; sceneTitle: string; issue: string; suggestion?: string; verdict: "hakli" | "yanlis"; reason?: string }) {
  learnPrinciple({
    agentId: CONTINUITY_AGENT,
    kind: input.verdict === "hakli" ? "approved" : "rejected",
    projectId: null,
    taskTitle: `Süreklilik: ${input.sceneTitle}`,
    brief: "Sahneyi Dizi İncili ve önceki bölümlerle kıyaslayıp çelişki uyarısı verdin.",
    chosen: input.verdict === "hakli" ? `${input.issue}${input.suggestion ? ` → ${input.suggestion}` : ""}` : null,
    rejected: input.verdict === "yanlis" ? [input.issue] : [],
    feedback: input.reason || (input.verdict === "yanlis" ? "Bu bir çelişki değil, yanlış alarm." : "Haklı uyarı, düzeltildi."),
  }).catch(() => {});
}

/**
 * Ajandan satır önerisi: arka planda çalışır, sonuç "@ajan" imzalı alternatif not olarak sahneye düşer.
 * Bir yaratıcı kısıt kartı çekilir; öneri bu kartın zorlamasıyla yazılır (klişeye karşı).
 */
export async function askAgentForLine(input: { projectId: string; projectType: string; episode: number; scene: number; line: number; agentId?: string; askedBy: string }) {
  const agentId = input.agentId || DIALOGUE_AGENT;
  const agent = getAgent(agentId);
  const s = readScene(input.projectId, input.episode, input.scene);
  if (!agent || !s) return;
  const lines = s.content.split("\n");
  const target = lines[input.line] ?? "";
  if (!target.trim()) return;
  const card = drawConstraints(input.projectType, 1)[0];
  const learned = principlesText(agentId);
  setAgentStatus(agentId, "working", input.projectId);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5 * 60_000);
  try {
    const m = await resolveModel({ modelTier: agent.modelTier, modelId: agent.modelId });
    const r = await withModel(m, () =>
      generateText({
        model: m.model,
        providerOptions: m.providerOptions,
        maxOutputTokens: 1200,
        maxRetries: 0,
        abortSignal: ctrl.signal,
        system: [agent.systemPrompt, "Türkçe yazarsın. Senaryo Fountain biçimindedir.", learned ? `Bu iki senaristten öğrendiğin ilkeler:\n${learned}` : ""].filter(Boolean).join("\n\n"),
        prompt: [
          readBible(input.projectId).trim() ? `Dizi İncili (kısaltılmış):\n${readBible(input.projectId).slice(0, 3000)}` : "",
          `Sahne: ${s.title}\n"""\n${around(s.content, input.line, 12)}\n"""`,
          `Yeniden düşünülecek satır:\n"${target}"`,
          card ? `Yaratıcı kısıt kartı (uymak zorunlu): ${card.kart}` : "",
          `Bu satıra TEK bir alternatif yaz (yalnızca satırın yerine geçecek metin; üstteki karakter adını tekrar yazma): karakterin sesini koru, açıklayıcı olma, alt metni sakla. Kartın kısıtını gerçekten uygula; klişe bir cila değil, bir itiraz öner.
Yanıtı yalnızca JSON olarak ver: {"oneri":"yeni satır(lar)","neden":"tek cümle: ne değişti ve neden"}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
      }),
    );
    if (m.provider === "anthropic" && r.usage) {
      const usd = claudeCost(m.modelId, r.usage.inputTokens ?? 0, r.usage.outputTokens ?? 0);
      if (usd != null) recordCost({ kind: "llm", model: m.modelId, usd, detail: "Yazı Odası satır önerisi", projectId: input.projectId });
    }
    const parsed = parseSuggestion(r.text);
    const why = parsed.why;
    // Satır yerine geçecek: üstteki karakter adını (AZAD gibi) tekrar ederse at, yoksa kabulde ad iki kez yazılır
    let suggestion = parsed.suggestion;
    const cue = (lines[input.line - 1] ?? "").trim();
    if (cue && suggestion.split("\n")[0].trim() === cue) suggestion = suggestion.split("\n").slice(1).join("\n").replace(/^\n+/, "");
    if (!suggestion.trim()) throw new Error("Model boş öneri döndürdü.");
    await addNote(input.projectId, input.episode, input.scene, {
      author: `@${agentId}`,
      kind: "alternatif",
      line: input.line,
      suggestion,
      text: [why, card ? `Kısıt: ${card.kart}` : ""].filter(Boolean).join(" · "),
    });
  } catch (e) {
    const msg = ctrl.signal.aborted ? "Öneri 5 dakikada gelmedi (yerel model yoğun olabilir)." : friendlyModelError(e);
    await addNote(input.projectId, input.episode, input.scene, { author: `@${agentId}`, kind: "yorum", line: input.line, text: `Öneri üretemedim: ${msg}` }).catch(() => {});
  } finally {
    clearTimeout(timer);
    setAgentStatus(agentId, "idle", input.projectId);
  }
}

function parseSuggestion(text: string): { suggestion: string; why: string } {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try {
      const d = JSON.parse(text.slice(a, b + 1)) as { oneri?: string; neden?: string };
      return { suggestion: (d.oneri ?? "").trim(), why: (d.neden ?? "").trim() };
    } catch {}
  }
  const t = text.replace(/```[a-z]*|```/g, "").trim().split("\n")[0] ?? "";
  return { suggestion: t.replace(/^["“]|["”]$/g, ""), why: "" };
}
