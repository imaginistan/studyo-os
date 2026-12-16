/**
 * Canlı Süreklilik Denetçisi: @continuity_supervisor her kaydedilen sahneyi Dizi İncili ve
 * önceki sahnelerle kıyaslar; karakter, mekân, obje ve zaman tutarsızlıklarını satır numarasıyla bildirir.
 *
 * Düşük donanım: kayıttan 15 sn sonra (yazar yazmaya devam ederse ertelenir) arka planda çalışır,
 * yerel modelde sıraya girer, 6 dakikada sonuç gelmezse durur. Model yoksa sahne "hata" ile işaretlenir,
 * yazım hiçbir koşulda engellenmez.
 */
import { generateText } from "ai";
import { getAgent } from "@/lib/studio/service";
import { setAgentStatus } from "@/lib/studio/events";
import { principlesText } from "@/lib/studio/evolution";
import { resolveModel, withModel, friendlyModelError } from "@/lib/llm/router";
import { claudeCost, recordCost } from "@/lib/studio/costs";
import { addContribution } from "./contributions";
import { listScenes, patchContinuity, readScene } from "./scenes";
import { now, readBible, readConfig, serial, type ContinuityWarning } from "./store";
import { emit } from "@/lib/studio/events";

const AGENT_ID = "continuity_supervisor";
const DELAY_MS = 15_000;
const TIMEOUT_MS = 6 * 60_000;

const g = globalThis as unknown as { __studyoContinuityTimers?: Map<string, ReturnType<typeof setTimeout>> };
const timers = (g.__studyoContinuityTimers ??= new Map());

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n[…]` : s);

/** Kayıttan sonra çağrılır: aynı sahne için bekleyen denetimi erteler. */
export function scheduleContinuity(projectId: string, ep: number, sc: number) {
  try {
    if (!readConfig(projectId).autoContinuity) return;
  } catch {
    return;
  }
  const key = `${projectId}:${ep}:${sc}`;
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      runContinuity(projectId, ep, sc).catch((e) => console.warn("[Stüdyo OS] Süreklilik denetimi:", (e as Error).message));
    }, DELAY_MS),
  );
}

export async function runContinuity(projectId: string, ep: number, sc: number, project?: { title: string }): Promise<void> {
  const s = readScene(projectId, ep, sc);
  if (!s) return;
  if (!s.content.trim()) {
    await patchContinuity(projectId, ep, sc, () => ({ state: "tamam", warnings: [], checked_hash: s.version_hash, checked_at: now() }));
    return;
  }
  const hash = s.version_hash;
  await patchContinuity(projectId, ep, sc, (c) => ({ ...c.continuity, state: "denetleniyor" }));

  const bible = readBible(projectId);
  // Önceki sahneler: aynı bölümün öncekileri + önceki bölümlerin son sahneleri (bağlam bütçesi sınırlı)
  const earlier = listScenes(projectId)
    .filter((x) => x.episode < ep || (x.episode === ep && x.scene < sc))
    .slice(-8)
    .map((x) => readScene(projectId, x.episode, x.scene))
    .filter((x): x is NonNullable<typeof x> => !!x && !!x.content.trim());

  const agent = getAgent(AGENT_ID);
  const learned = principlesText(AGENT_ID);
  const numbered = s.content
    .split("\n")
    .map((l, i) => `${i + 1}| ${l}`)
    .join("\n");

  const prompt = [
    project ? `Proje: ${project.title}` : "",
    bible.trim() ? `DİZİ İNCİLİ:\n"""\n${clip(bible, 7000)}\n"""` : "DİZİ İNCİLİ: (henüz yazılmamış — yalnızca önceki sahnelerle kıyasla)",
    earlier.length
      ? `ÖNCEKİ SAHNELER (eskiden yeniye, kısaltılmış):\n${earlier
          .map((x) => `--- Bölüm ${x.episode}, Sahne ${x.scene}: ${x.title}\n${clip(x.content, 1400)}`)
          .join("\n")}`
      : "",
    `DENETLENECEK SAHNE — Bölüm ${ep}, Sahne ${sc}: ${s.title} (satır numaralı)\n"""\n${clip(numbered, 9000)}\n"""`,
    `Görev: Bu sahnede İncil'le ya da önceki sahnelerle ÇELİŞEN somut noktaları bul: karakter (davranış, bilgi, konuşma biçimi, yaş), mekân, obje devamlılığı (bir nesnenin durumu, yeri, yıpranması), zaman çizelgesi.
Yalnızca kanıtlanabilir çelişkileri yaz; zevk eleştirisi, üslup önerisi ya da genel yorum YAZMA.
Yanıtı yalnızca JSON olarak ver:
{"uyarilar":[{"tur":"karakter|mekan|obje|zaman|diger","satir":12,"sorun":"…","oneri":"…"}]}
Çelişki yoksa {"uyarilar":[]} yaz.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  setAgentStatus(AGENT_ID, "working", projectId);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const m = await resolveModel({ modelTier: agent?.modelTier ?? "tier_fast", modelId: agent?.modelId ?? null });
    const r = await withModel(m, () =>
      generateText({
        model: m.model,
        providerOptions: m.providerOptions,
        maxOutputTokens: 2000,
        maxRetries: 0,
        abortSignal: ctrl.signal,
        system: [
          agent?.systemPrompt ?? "Sen bir animasyon dizisinin Script Supervisor'ısın.",
          "Türkçe yazarsın. Kesin ve kısa olursun.",
          learned ? `Kurucudan öğrendiğin ilkeler:\n${learned}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        prompt,
      }),
    );
    if (m.provider === "anthropic" && r.usage) {
      const usd = claudeCost(m.modelId, r.usage.inputTokens ?? 0, r.usage.outputTokens ?? 0);
      if (usd != null) recordCost({ kind: "llm", model: m.modelId, usd, detail: "Süreklilik denetimi", projectId });
    }
    const warnings = parseWarnings(r.text);
    const updated = await patchContinuity(projectId, ep, sc, (cur) =>
      cur.version_hash !== hash
        ? null // bu arada metin değişti: eski sonucu yazma, yeni kayıt yeniden planlar
        : { state: "tamam", warnings, checked_hash: hash, checked_at: now(), model: m.label },
    );
    if (updated && updated.version_hash === hash) {
      await serial(projectId, () =>
        addContribution(projectId, {
          episode: ep,
          scene: sc,
          author: `@${AGENT_ID}`,
          action_type: "continuity_check",
          lines_added: 0,
          lines_modified: 0,
          summary: warnings.length ? `${warnings.length} süreklilik uyarısı: ${warnings[0].issue.slice(0, 80)}` : "Süreklilik temiz",
          version_hash: hash,
        }),
      );
      emit({ type: "writers_room", projectId, what: "contrib" });
    }
  } catch (e) {
    const msg = ctrl.signal.aborted ? "Denetim 6 dakikada bitmedi (yerel model yoğun olabilir). Sonra yeniden dene." : friendlyModelError(e);
    await patchContinuity(projectId, ep, sc, (cur) => ({ ...cur.continuity, state: "hata", error: msg, checked_at: now() }));
  } finally {
    clearTimeout(timer);
    setAgentStatus(AGENT_ID, "idle", projectId);
  }
}

const KINDS = ["karakter", "mekan", "obje", "zaman", "diger"] as const;

/** Model çıktısından JSON'u toleranslı biçimde ayıklar (kod çiti, ön söz, mekân/mekân yazımları). */
export function parseWarnings(text: string): ContinuityWarning[] {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const d = JSON.parse(text.slice(start, end + 1)) as { uyarilar?: unknown[]; warnings?: unknown[] };
    const arr = (d.uyarilar ?? d.warnings ?? []) as Record<string, unknown>[];
    return arr
      .map((w) => {
        const raw = String(w.tur ?? w.kind ?? "diger")
          .toLocaleLowerCase("tr")
          .replace("â", "a");
        const kind = (KINDS as readonly string[]).includes(raw) ? (raw as ContinuityWarning["kind"]) : "diger";
        const line = Number(w.satir ?? w.line);
        return {
          kind,
          line: Number.isFinite(line) && line > 0 ? line - 1 : null,
          issue: String(w.sorun ?? w.issue ?? "").trim(),
          suggestion: String(w.oneri ?? w.suggestion ?? "").trim() || undefined,
        };
      })
      .filter((w) => w.issue)
      .slice(0, 20);
  } catch {
    return [];
  }
}
