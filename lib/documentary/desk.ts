/**
 * Belgesel Masası: dokuz adımlık hat.
 * Ajanlar önerir; kaynağı gören, rızayı ve lisansı kaydeden, olguyu ve filmi onaylayan kurucudur.
 * Adım durumu saklanmaz: her okumada görevlerden ve kapılardan hesaplanır.
 */
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { findImage, listImages } from "@/lib/media/images";
import { findMedia, listMedia, saveMeta } from "@/lib/media/store";
import { durationOf } from "@/lib/media/ffmpeg";
import { emit } from "@/lib/studio/events";
import { drawConstraints, learnPrinciple } from "@/lib/studio/evolution";
import { isTaskRunning, startAgentTask, type DeskOptions } from "@/lib/studio/orchestrator";
import { UserError } from "@/lib/studio/service";
import { BRIEFS } from "./briefs";
import { claimStatus, cutHash, cutProblems, factProblems, filmHash, filmProblems, independentSources, rightsProblems, segmentHash, sourceProblems, speaks } from "./gates";
import { parseClaims, parseColor, parseCut, parseFacts, parseTranscript } from "./parse";
import { renderDocumentary } from "./render";
import { isDocumentary, materialPath, mutate, readState } from "./store";
import { transcribe } from "./transcribe";
import { STEPS, type Claim, type DeskState, type Material, type Segment, type StepId, type StepStatus, type TaskKey } from "./types";

type Approval = typeof schema.approvals.$inferSelect;
interface Version {
  content: string;
  messageId: string;
}

/** Bu süreçte süren film kurma ve deşifre işleri; sunucu yeniden başlarsa yarıda kalan iş takılı görünmez. */
const busy: Set<string> = ((globalThis as { __studyoBelgesel?: Set<string> }).__studyoBelgesel ??= new Set());

function projectOf(projectId: string) {
  const p = getDb().select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!p) throw new UserError("Proje bulunamadı", 404);
  if (p.type !== "documentary") throw new UserError("Belgesel Masası yalnızca belgesel türündeki projelerde açılır.");
  return p;
}

/* ---------------- görevlerden durum ve metin ---------------- */

function tasksOf(s: DeskState, key: TaskKey) {
  const ids = s.tasks[key] ?? [];
  if (!ids.length) return [];
  const rows = getDb().select().from(schema.tasks).where(inArray(schema.tasks.id, ids)).all();
  return ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
}
const versionsOf = (t: { outputJson: unknown }) => ((t.outputJson as { versions?: Version[] } | null)?.versions ?? []);

type Work = "yok" | "calisiyor" | "onayda" | "hata" | "bitti";
function workOf(s: DeskState, key: TaskKey): Work {
  const ts = tasksOf(s, key);
  if (!ts.length) return "yok";
  if (ts.some((t) => isTaskRunning(t.id))) return "calisiyor";
  if (ts.some((t) => t.status === "waiting_approval")) return "onayda";
  return ts.every((t) => t.status === "done") ? "bitti" : "hata";
}
const textOf = (s: DeskState, key: TaskKey) => tasksOf(s, key).filter((t) => t.status === "done").map((t) => versionsOf(t).at(-1)?.content ?? "").filter(Boolean).join("\n\n---\n\n");

/** Biten ajan çıktısını masaya işler; her metin bir kez işlenir. */
function sync(projectId: string): DeskState {
  const s = readState(projectId);
  const fresh: { key: TaskKey; id: string; v: Version }[] = [];
  for (const key of ["arastirma", "kurgu", "denetim", "renk"] as const)
    for (const t of tasksOf(s, key)) {
      const v = versionsOf(t).at(-1);
      if (t.status === "done" && v && s.parsed[t.id] !== v.messageId && (key !== "renk" || t.assignedAgentId === "colorist")) fresh.push({ key, id: t.id, v });
    }
  if (!fresh.length) return s;
  return change(projectId, (st) => {
    for (const { key, id, v } of fresh) {
      st.parsed[id] = v.messageId;
      if (key === "arastirma") st.parseError.arastirma = !mergeClaims(st, v.content);
      if (key === "kurgu") st.parseError.kurgu = !applyCut(projectId, st, v.content);
      if (key === "denetim") st.parseError.denetim = !applyFacts(st, v.content);
      if (key === "renk") st.color = parseColor(v.content) ?? st.color;
    }
  });
}

const key = (t: string) => t.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const nextNo = (list: { no: number }[]) => Math.max(0, ...list.map((x) => x.no)) + 1;

function mergeClaims(s: DeskState, text: string): boolean {
  const found = parseClaims(text);
  for (const f of found) {
    let c = s.claims.find((x) => key(x.text) === key(f.text));
    if (!c) s.claims.push((c = { id: randomUUID(), no: nextNo(s.claims), text: f.text, note: f.note, sources: [], resolution: null }));
    else if (f.note && !c.note) c.note = f.note;
    for (const k of f.sources)
      if (!c.sources.some((x) => (k.ref ? x.ref === k.ref : key(x.title) === key(k.title)))) c.sources.push({ id: randomUUID(), ...k, seen: false });
  }
  return found.length > 0;
}

const projectImages = (projectId: string) => listImages(projectId).slice(0, 30).reverse();

function applyCut(projectId: string, s: DeskState, text: string): boolean {
  const cut = parseCut(text);
  if (!cut.length) return false;
  const images = projectImages(projectId);
  s.segments = cut.map((c): Segment => {
    const code = /^\s*([MG])\s*(\d+)/i.exec(c.gorunum);
    const mat = code?.[1].toUpperCase() === "M" ? s.materials.find((m) => m.no === +code[2] && !m.excluded) : undefined;
    const img = code?.[1].toUpperCase() === "G" ? images[+code[2] - 1] : undefined;
    return {
      id: randomUUID(),
      kind: mat ? "malzeme" : img ? "gorsel" : "kart",
      ref: mat?.id ?? img?.id ?? "",
      in: mat?.durationSec ? Math.min(c.bas, Math.max(0, mat.durationSec - 1)) : 0,
      durSec: c.sure,
      narration: c.anlatim,
      caption: c.yazi,
      claims: [...new Set(c.iddialar)].map((n) => s.claims.find((x) => x.no === n)?.id).filter((x): x is string => !!x),
      opinion: c.yorum && !c.iddialar.length,
    };
  });
  s.facts = { results: {}, asked: [], approvedHash: null };
  return true;
}

function applyFacts(s: DeskState, text: string): boolean {
  const rows = parseFacts(text);
  for (const r of rows) {
    const asked = s.facts.asked[r.no - 1];
    if (asked) s.facts.results[asked.id] = { ok: r.ok, note: r.note, by: "ajan", hash: asked.hash };
  }
  return rows.length > 0;
}

/** Kaydet ve kapıları yeniden değerlendir: sorun çıkan kapı kendiliğinden açılır, yeniden kapatmak kurucunun işidir. */
function change(projectId: string, fn: (s: DeskState) => void): DeskState {
  return mutate(projectId, (s) => {
    fn(s);
    if (s.gates.kaynak && sourceProblems(s).length) s.gates.kaynak = null;
    if (s.gates.haklar && rightsProblems(s).length) s.gates.haklar = null;
    if (s.facts.approvedHash && (s.facts.approvedHash !== cutHash(s) || factProblems(s).length)) s.facts.approvedHash = null;
  });
}

/* ---------------- adım durumları ---------------- */

const AFTER: Record<Exclude<Work, "bitti">, StepStatus> = { yok: "hazir", calisiyor: "calisiyor", onayda: "onayda", hata: "hata" };

function ownStatus(projectId: string, s: DeskState, step: StepId): StepStatus {
  const w = workOf(s, step);
  const plain = w === "bitti" ? "tamam" : AFTER[w];
  switch (step) {
    case "arastirma":
      if (w === "calisiyor") return "calisiyor";
      if (s.gates.kaynak) return "tamam";
      return s.claims.length ? "senin_sirand" : w === "bitti" ? "hata" : plain;
    case "malzeme":
      return s.gates.haklar ? "tamam" : "senin_sirand";
    case "ek_sahne":
      return s.skipExtra && w !== "calisiyor" ? "tamam" : plain;
    case "kurgu":
      if (w === "calisiyor" || workOf(s, "denetim") === "calisiyor") return "calisiyor";
      if (s.facts.approvedHash) return "tamam";
      return s.segments.length ? "senin_sirand" : w === "bitti" ? "hata" : plain;
    case "final":
      if (busy.has(`film:${projectId}`)) return "calisiyor";
      if (s.finalApproval?.hash === finalKey(s) && !filmProblems(s).length) return s.finalApproval.status === "onaylandi" ? "tamam" : s.finalApproval.status === "bekliyor" ? "onayda" : "senin_sirand";
      return s.render ? "hata" : s.film ? "senin_sirand" : "hazir";
    default:
      return plain;
  }
}

/** Bir adım ancak kendinden öncekilerin tümü tamamsa açılır. */
function statuses(projectId: string, s: DeskState): Record<StepId, StepStatus> {
  let open = true;
  return Object.fromEntries(
    STEPS.map((step) => {
      const own = open ? ownStatus(projectId, s, step) : "kilitli";
      open &&= own === "tamam";
      return [step, own];
    }),
  ) as Record<StepId, StepStatus>;
}

const finalKey = (s: DeskState) => `${s.film?.mediaId ?? ""}:${filmHash(s)}`;

export function deskView(projectId: string) {
  projectOf(projectId);
  const s = sync(projectId);
  return {
    steps: statuses(projectId, s),
    topic: s.topic,
    card: s.card,
    claims: s.claims.map((c) => ({ ...c, status: claimStatus(c), independent: independentSources(c.sources) })),
    materials: s.materials.map(({ file: _file, ...m }) => ({
      ...m,
      transcriptState: m.transcriptState === "calisiyor" && !busy.has(`desifre:${m.id}`) ? ("hata" as const) : m.transcriptState,
    })),
    noMaterial: s.noMaterial,
    skipExtra: s.skipExtra,
    segments: s.segments.map((g) => {
      const r = s.facts.results[g.id];
      return { ...g, fact: r && r.hash === segmentHash(g, s) ? { ok: r.ok, note: r.note, by: r.by } : null, speaks: speaks(g, s) };
    }),
    images: projectImages(projectId).map((m) => ({ id: m.id, prompt: m.prompt.slice(0, 80) })),
    music: listMedia(projectId, "music").map((m) => ({ id: m.id, title: m.title })),
    musicId: s.musicId,
    color: s.color,
    colorWork: workOf(s, "renk"),
    film: s.film ? { ...s.film, stale: s.film.hash !== filmHash(s) } : null,
    finalNote: s.finalApproval?.status === "reddedildi" ? s.finalApproval.note : "",
    renderError: busy.has(`film:${projectId}`) ? null : (s.render?.error ?? (s.render ? "yarida" : null)),
    parseError: s.parseError,
    problems: { kaynak: sourceProblems(s), haklar: rightsProblems(s), kurgu: factProblems(s), yapi: cutProblems(s), film: filmProblems(s) },
  };
}
export type DeskView = ReturnType<typeof deskView>;

/* ---------------- ajan adımları ---------------- */

const TITLES: Record<TaskKey, string> = {
  soru: "Belgesel sorusu", arastirma: "Kaynak araştırması", itiraz: "Filme itiraz", tretman: "Belgesel tretmanı", malzeme: "Malzeme",
  ek_sahne: "Ek sahneler", kurgu: "Kaba kurgu", final: "Final", dagitim: "Dağıtım planı", denetim: "Olgu denetimi", renk: "Renk ve müzik",
};

function launch(projectId: string, k: TaskKey, jobs: { agentId: string; brief: string; desk?: DeskOptions }[]) {
  const quiet: DeskOptions = { approval: false, dialectic: false };
  const ids: string[] = [];
  try {
    for (const j of jobs) ids.push(startAgentTask({ projectId, agentId: j.agentId, title: TITLES[k], brief: j.brief, desk: { ...quiet, ...j.desk } }));
  } finally {
    if (ids.length) change(projectId, (s) => void ((s.tasks[k] = ids), (s.parseError[k] = false)));
  }
}

function describeSegments(s: DeskState): string {
  return s.segments
    .map((g, i) => {
      const m = s.materials.find((x) => x.id === g.ref);
      const said = m?.transcript.filter((c) => c.end > g.in && c.start < g.in + g.durSec).map((c) => c.text).join(" ");
      const nos = g.claims.map((id) => s.claims.find((c) => c.id === id)?.no).filter(Boolean);
      return `Bölüm ${i + 1} · ${m ? `${m.kind} "${m.title}"${m.person ? ` (${m.person})` : ""}` : g.kind === "gorsel" ? "yapay görsel" : "yazı kartı"} · ${nos.length ? `iddia ${nos.join(", ")}` : g.opinion ? "YORUM denmiş" : "iddia bağlanmamış"}${g.narration ? `\n  Anlatım: ${g.narration}` : ""}${g.caption ? `\n  Yazı: ${g.caption}` : ""}${said ? `\n  Röportaj sözü: ${said}` : m?.kind === "roportaj" ? "\n  Röportaj sözü: (deşifre yok, sözler denetlenemedi)" : ""}`;
    })
    .join("\n");
}

function runStep(projectId: string, step: StepId) {
  let s = sync(projectId);
  const st = statuses(projectId, s)[step];
  if (st === "kilitli") throw new UserError("Bu adım kilitli: önce önceki adımı tamamla.");
  if (st === "calisiyor") throw new UserError("Bu adım zaten sürüyor.");
  if (st === "onayda") throw new UserError("Bu adımın çıktısı Onay Merkezi'nde kararını bekliyor.");
  const question = textOf(s, "soru");
  const treatment = textOf(s, "tretman");
  // Baştan alınan soru ya da itiraz, kendinden sonraki metinleri de geçersiz kılar
  switch (step) {
    case "soru":
      if (s.topic.trim().length < 10) throw new UserError("Önce belgeselin konusunu birkaç cümleyle yaz.");
      launch(projectId, "soru", [{ agentId: "documentary_producer", brief: BRIEFS.soru(s.topic), desk: { approval: true } }]);
      change(projectId, (x) => {
        x.gates.kaynak = null;
        for (const k of ["arastirma", "itiraz", "tretman", "ek_sahne"] as const) delete x.tasks[k];
      });
      return;
    case "arastirma":
      return launch(projectId, "arastirma", [{ agentId: "researcher", brief: BRIEFS.arastirma(question, s), desk: { tier: "tier_auteur" } }]);
    case "itiraz":
      s = change(projectId, (x) => void (x.card = drawConstraints("documentary", 1)[0] ?? null));
      launch(projectId, "itiraz", [{ agentId: "philosopher_critic", brief: BRIEFS.itiraz(question, s) }]);
      change(projectId, (x) => void delete x.tasks.tretman);
      return;
    case "tretman":
      return launch(projectId, "tretman", [{ agentId: "head_writer", brief: BRIEFS.tretman(question, textOf(s, "itiraz"), s), desk: { approval: true, dialectic: true } }]);
    case "ek_sahne":
      change(projectId, (x) => void (x.skipExtra = false));
      return launch(projectId, "ek_sahne", [
        { agentId: "dop", brief: BRIEFS.ek_sahne("Eksik kalan görüntüler için en fazla 5 ek çekim öner: ne, neden, hangi bölüm için.", treatment, s) },
        { agentId: "gaffer_lighting", brief: BRIEFS.ek_sahne("Röportaj ve ek çekimler için eldeki doğal ışıkla kurulabilecek ışık planını yaz.", treatment, s) },
        { agentId: "sound_designer", brief: BRIEFS.ek_sahne("Ortam sesi listesini çıkar: hangi mekândan hangi ses kaydedilmeli, nerede sessizlik bırakılmalı. Seslendirme bloğu ekleme.", treatment, s) },
      ]);
    case "kurgu": {
      const images = projectImages(projectId).map((m, i) => `G${i + 1} · ${m.prompt.slice(0, 120)}`).join("\n");
      return launch(projectId, "kurgu", [{ agentId: "editor", brief: BRIEFS.kurgu(treatment, s.skipExtra ? "" : textOf(s, "ek_sahne"), images, s) }]);
    }
    case "dagitim":
      return launch(projectId, "dagitim", [{ agentId: "distribution_strategist", brief: BRIEFS.dagitim(question, treatment, findMedia(s.film?.mediaId ?? "")?.durationSec ?? 0) }]);
    default:
      throw new UserError("Bu adımda ajan çalışmaz.");
  }
}

/* ---------------- film ve son onay ---------------- */

function buildFilm(projectId: string, title: string) {
  const s = sync(projectId);
  if (statuses(projectId, s).final === "kilitli") throw new UserError("Film, olgu onayı verilmeden kurulmaz.");
  const lock = `film:${projectId}`;
  if (busy.has(lock)) throw new UserError("Film zaten kuruluyor.");
  busy.add(lock);
  const hash = filmHash(s);
  change(projectId, (x) => void (x.render = { state: "calisiyor" }));
  renderDocumentary({ projectId, title, state: s })
    .then(({ media, qc }) => {
      busy.delete(lock);
      change(projectId, (x) => {
        x.render = null;
        x.film = { mediaId: media.id, hash, qc, at: new Date().toISOString() };
      });
      emit({ type: "media_changed" });
    })
    .catch((e) => {
      busy.delete(lock);
      console.error("[Stüdyo OS] Belgesel kurma hatası:", e);
      change(projectId, (x) => void (x.render = { state: "hata", error: (e as Error).message.slice(0, 300) }));
    });
}

function requestFinal(projectId: string, title: string) {
  const s = sync(projectId);
  const st = statuses(projectId, s).final;
  if (st === "kilitli" || st === "calisiyor" || filmProblems(s).length) throw new UserError("Son onaya sunmak için bütün kapılar kapanmış ve teknik rapor hatasız olmalı.");
  if (st === "onayda" || st === "tamam") throw new UserError("Bu film zaten son onaya sunuldu.");
  const db = getDb();
  // Eski kopya için bekleyen onay, yenisi gelince anlamsızdır
  if (s.finalApproval?.status === "bekliyor") db.delete(schema.approvals).where(and(eq(schema.approvals.id, s.finalApproval.approvalId), eq(schema.approvals.status, "pending"))).run();
  const verified = s.claims.filter((c) => claimStatus(c) === "dogrulandi").length;
  const attributed = s.claims.filter((c) => claimStatus(c) === "atif").length;
  const row = db
    .insert(schema.approvals)
    .values({
      agentId: "documentary_producer",
      title: `Son onay: ${title}`,
      summary: `${s.segments.length} bölüm, ${Math.round(findMedia(s.film!.mediaId)?.durationSec ?? 0)} sn. ${verified} iddia iki bağımsız kaynakla doğrulandı, ${attributed} iddia atıfla geçiyor. Teknik raporda ${s.film!.qc.filter((q) => q.level === "uyari").length} uyarı var. Filmi izlemeden onaylama; Belgesel Masası'nda ve Eserler'de duruyor.`,
      payloadJson: { kind: "belgesel_final", projectId, mediaId: s.film!.mediaId, hash: finalKey(s) },
    })
    .returning()
    .get();
  change(projectId, (x) => void (x.finalApproval = { hash: finalKey(s), approvalId: row.id, status: "bekliyor", note: "" }));
  emit({ type: "approvals_changed" });
}

/** Onay Merkezi'ndeki son karar. Onay anında bütün kapılar yeniden denetlenir. */
export async function onFinalDecision(approval: Approval) {
  const { projectId = "", mediaId = "", hash = "" } = (approval.payloadJson ?? {}) as { projectId?: string; mediaId?: string; hash?: string };
  if (!isDocumentary(projectId)) return;
  const s = sync(projectId);
  const note = approval.userFeedback ?? "";
  const wanted = approval.status === "approved";
  const valid = finalKey(s) === hash && !filmProblems(s).length;
  const ok = wanted && valid;
  change(projectId, (x) => {
    if (x.finalApproval?.approvalId === approval.id)
      x.finalApproval = { ...x.finalApproval, status: ok ? "onaylandi" : "reddedildi", note: wanted && !valid ? "Onaydan önce kurgu ya da bir kapı değişti; filmi yeniden kurup son onaya sun." : note };
  });
  if (wanted && !valid) return;
  const media = findMedia(mediaId);
  if (ok && media) {
    saveMeta({ ...media, title: media.title.replace(/ · denetim kopyası$/, ""), draft: undefined });
    emit({ type: "media_changed" });
  }
  getDb()
    .insert(schema.tasteFeedback)
    .values({ projectId, mediaType: "video", prompt: s.topic.slice(0, 500), chosenRef: ok ? mediaId : null, rejectedRefsJson: ok ? [] : [mediaId], notes: note || null })
    .run();
  await learnPrinciple({
    agentId: "editor", kind: ok ? "approved" : approval.status === "revision_requested" ? "revision" : "rejected", projectId,
    taskTitle: approval.title, brief: s.topic, chosen: ok ? textOf(s, "kurgu") : null, rejected: ok ? [] : [textOf(s, "kurgu")], feedback: note,
  }).catch(() => null);
}

/* ---------------- malzeme ---------------- */

export async function addMaterial(projectId: string, input: { id: string; file: string; title: string; media: Material["media"]; kind: Material["kind"] }) {
  projectOf(projectId);
  const durationSec = input.media === "image" ? null : (await durationOf(materialPath(projectId, input.file))) || null;
  change(projectId, (s) => {
    s.noMaterial = false;
    s.gates.haklar = null;
    s.materials.push({
      ...input, no: nextNo(s.materials), durationSec, person: "", consent: false, consentRef: "", license: input.kind === "arsiv" ? "bekliyor" : "kendi", licenseRef: "",
      aiGenerated: false, excluded: false, transcript: [], transcriptState: "yok",
    });
  });
}

function startTranscript(projectId: string, m: Material, lang: string) {
  const lock = `desifre:${m.id}`;
  if (busy.has(lock)) throw new UserError("Bu kaydın deşifresi zaten sürüyor.");
  if (m.media === "image") throw new UserError("Fotoğrafın deşifresi olmaz.");
  busy.add(lock);
  const patch = (p: Partial<Material>) => change(projectId, (s) => void Object.assign(s.materials.find((x) => x.id === m.id) ?? {}, p));
  patch({ transcriptState: "calisiyor", transcriptError: undefined });
  transcribe(materialPath(projectId, m.file), lang)
    .then((cues) => {
      busy.delete(lock);
      patch(cues.length ? { transcript: cues, transcriptState: "hazir" } : { transcriptState: "hata", transcriptError: "Kayıtta konuşma bulunamadı." });
    })
    .catch((e) => {
      busy.delete(lock);
      patch({ transcriptState: "hata", transcriptError: (e as Error).message });
    });
}

/* ---------------- eylemler ---------------- */

const T = (n: number) => z.string().trim().max(n);
const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("konu"), text: T(4000).min(10, "Konuyu en az bir cümleyle yaz.") }),
  z.object({ action: z.literal("baslat"), step: z.enum(STEPS) }),
  z.object({ action: z.literal("iddia_ekle"), text: T(600).min(5, "İddiayı bir cümleyle yaz.") }),
  z.object({ action: z.literal("iddia"), id: z.string(), text: T(600).min(5).optional(), note: T(600).optional(), resolution: z.enum(["atif", "cikar"]).nullable().optional() }),
  z.object({ action: z.literal("kaynak_ekle"), claimId: z.string(), title: T(300).min(2, "Kaynağın adını yaz."), publisher: T(200), ref: T(1000).min(3, "Bağlantı ya da arşiv künyesi gerekli."), kind: z.enum(["birincil", "ikincil", "ucuncul"]) }),
  z.object({ action: z.literal("kaynak_sil"), claimId: z.string(), id: z.string() }),
  z.object({ action: z.literal("kaynak_yayinci"), claimId: z.string(), id: z.string(), publisher: T(200) }),
  z.object({ action: z.literal("kaynak_goruldu"), claimId: z.string(), id: z.string(), seen: z.boolean() }),
  z.object({ action: z.literal("kapi"), gate: z.enum(["kaynak", "haklar", "olgu"]) }),
  z.object({
    action: z.literal("malzeme"), id: z.string(), title: T(200).min(1).optional(), kind: z.enum(["roportaj", "arsiv", "cekim"]).optional(), person: T(200).optional(), consent: z.boolean().optional(), consentRef: T(500).optional(),
    license: z.enum(["bekliyor", "kendi", "kamu_mali", "lisansli", "izinli"]).optional(), licenseRef: T(500).optional(), aiGenerated: z.boolean().optional(), excluded: z.boolean().optional(),
  }),
  z.object({ action: z.literal("malzeme_yok"), value: z.boolean() }),
  z.object({ action: z.literal("desifre"), id: z.string(), lang: z.string().regex(/^[a-z]{0,3}$/) }),
  z.object({ action: z.literal("desifre_metin"), id: z.string(), text: T(500_000) }),
  z.object({ action: z.literal("ek_atla") }),
  z.object({
    action: z.literal("bolum"), id: z.string(), view: T(60).optional(), in: z.number().min(0).optional(), durSec: z.number().min(1).max(300).optional(), narration: T(1500).optional(), caption: T(300).optional(),
    claims: z.array(z.string()).max(30).optional(), opinion: z.boolean().optional(),
  }),
  z.object({ action: z.literal("bolum_ekle") }),
  z.object({ action: z.literal("bolum_sil"), id: z.string() }),
  z.object({ action: z.literal("bolum_tasi"), id: z.string(), dir: z.union([z.literal(-1), z.literal(1)]) }),
  z.object({ action: z.literal("denetle") }),
  z.object({ action: z.literal("denetim_notu"), id: z.string(), note: T(600).min(10, "Bu bölümü neden doğru bulduğunu en az birkaç kelimeyle yaz.") }),
  z.object({ action: z.literal("renk_muzik") }),
  z.object({ action: z.literal("muzik"), id: z.string().nullable() }),
  z.object({ action: z.literal("renk_sifirla") }),
  z.object({ action: z.literal("film") }),
  z.object({ action: z.literal("son_onay") }),
]);

function must<T>(x: T | undefined, what: string): T {
  if (!x) throw new UserError(`${what} bulunamadı.`, 404);
  return x;
}

export function deskAction(projectId: string, input: unknown): DeskView {
  const project = projectOf(projectId);
  const a = Action.parse(input);
  const s = sync(projectId);
  const claimOf = (x: DeskState, id: string): Claim => must(x.claims.find((c) => c.id === id), "İddia");
  const segOf = (x: DeskState, id: string): Segment => must(x.segments.find((g) => g.id === id), "Bölüm");
  const matOf = (x: DeskState, id: string): Material => must(x.materials.find((m) => m.id === id), "Malzeme");
  const act = (fn: (x: DeskState) => void) => void change(projectId, fn);

  switch (a.action) {
    case "konu":
      act((x) => (x.topic = a.text));
      break;
    case "baslat":
      runStep(projectId, a.step);
      break;

    case "iddia_ekle":
      act((x) => x.claims.push({ id: randomUUID(), no: nextNo(x.claims), text: a.text, note: "", sources: [], resolution: null }));
      break;
    case "iddia":
      act((x) => {
        const c = claimOf(x, a.id);
        if (a.text && a.text !== c.text) {
          // Kaynak eski cümleyle karşılaştırılmıştı; yeni cümle için yeniden bakılmalı
          c.text = a.text;
          c.resolution = null;
          c.sources.forEach((k) => (k.seen = false));
        }
        if (a.note !== undefined) c.note = a.note;
        if (a.resolution !== undefined) c.resolution = a.resolution;
      });
      break;
    case "kaynak_ekle":
      act((x) => claimOf(x, a.claimId).sources.push({ id: randomUUID(), title: a.title, publisher: a.publisher, ref: a.ref, kind: a.kind, seen: false }));
      break;
    case "kaynak_sil":
      act((x) => {
        const c = claimOf(x, a.claimId);
        c.sources = c.sources.filter((k) => k.id !== a.id);
      });
      break;
    case "kaynak_yayinci":
      act((x) => {
        const k = must(claimOf(x, a.claimId).sources.find((y) => y.id === a.id), "Kaynak");
        if (k.publisher !== a.publisher) Object.assign(k, { publisher: a.publisher, seen: false });
      });
      break;
    case "kaynak_goruldu":
      act((x) => {
        const k = must(claimOf(x, a.claimId).sources.find((y) => y.id === a.id), "Kaynak");
        if (a.seen && !k.ref.trim()) throw new UserError("Bağlantısı ya da künyesi olmayan kaynak görüldü sayılamaz.");
        if (a.seen && !k.publisher.trim()) throw new UserError("Önce yayıncıyı ya da kurumu yaz; bağımsızlık ona göre sayılır.");
        k.seen = a.seen;
      });
      break;

    case "kapi": {
      const st = statuses(projectId, s);
      const step = { kaynak: "arastirma", haklar: "malzeme", olgu: "kurgu" } as const;
      if (st[step[a.gate]] === "kilitli") throw new UserError("Bu kapıya henüz sıra gelmedi: önce önceki adımı tamamla.");
      if (st[step[a.gate]] === "calisiyor") throw new UserError("Ajan hâlâ çalışıyor; bitince karar ver.");
      const problems = a.gate === "kaynak" ? sourceProblems(s) : a.gate === "haklar" ? rightsProblems(s) : [...sourceProblems(s), ...rightsProblems(s), ...factProblems(s)];
      if (problems.length) throw new UserError(`Kapı kapanamıyor: çözülmemiş ${problems.length} madde var.`);
      const at = new Date().toISOString();
      act((x) => {
        if (a.gate === "olgu") x.facts.approvedHash = cutHash(x);
        else x.gates[a.gate] = at;
      });
      const dropped = s.claims.filter((c) => c.resolution === "cikar").map((c) => c.text);
      if (a.gate === "kaynak" && dropped.length)
        void learnPrinciple({
          agentId: "researcher", kind: "edited", projectId, taskTitle: TITLES.arastirma, brief: s.topic,
          chosen: s.claims.filter((c) => c.resolution !== "cikar").map((c) => c.text).join("\n"), rejected: [dropped.join("\n")], feedback: "Kurucu, kaynağını yeterli bulmadığı iddiaları filmden çıkardı.",
        }).catch(() => null);
      break;
    }

    case "malzeme": {
      const { action: _a, id, ...patch } = a;
      act((x) => {
        const m = matOf(x, id);
        // Rıza bir kişiye ve bir belgeye aittir; biri değişirse yeniden işaretlenir
        const moved = (patch.person !== undefined && patch.person !== m.person) || (patch.consentRef !== undefined && patch.consentRef !== m.consentRef);
        Object.assign(m, patch);
        if (moved && patch.consent === undefined) m.consent = false;
        if (m.consent && !m.consentRef.trim()) throw new UserError("Rızanın nerede kayıtlı olduğunu yaz (imzalı form, ses kaydı, e-posta).");
      });
      break;
    }
    case "malzeme_yok":
      act((x) => (x.noMaterial = a.value));
      break;
    case "desifre":
      startTranscript(projectId, matOf(s, a.id), a.lang);
      break;
    case "desifre_metin":
      act((x) => {
        const m = matOf(x, a.id);
        m.transcript = parseTranscript(a.text, m.durationSec);
        m.transcriptState = m.transcript.length ? "hazir" : "yok";
        m.transcriptError = undefined;
      });
      break;
    case "ek_atla":
      if (statuses(projectId, s).ek_sahne === "kilitli") throw new UserError("Bu adım kilitli: önce önceki adımı tamamla.");
      act((x) => (x.skipExtra = true));
      break;

    case "bolum":
      act((x) => {
        const g = segOf(x, a.id);
        if (a.view !== undefined) {
          const [kind, ref = ""] = a.view.split(":");
          if (kind === "malzeme") matOf(x, ref);
          else if (kind === "gorsel") must(findImage(ref) ?? undefined, "Görsel");
          else if (kind !== "kart") throw new UserError("Bilinmeyen görünüm.");
          Object.assign(g, { kind, ref, in: 0 });
        }
        if (a.in !== undefined) g.in = a.in;
        if (a.durSec !== undefined) g.durSec = a.durSec;
        if (a.narration !== undefined) g.narration = a.narration;
        if (a.caption !== undefined) g.caption = a.caption;
        if (a.claims) g.claims = a.claims.filter((id) => x.claims.some((c) => c.id === id));
        if (a.opinion !== undefined) g.opinion = a.opinion;
        if (g.claims.length) g.opinion = false;
        const m = x.materials.find((y) => y.id === g.ref);
        if (m?.durationSec) g.in = Math.min(g.in, Math.max(0, m.durationSec - 1));
      });
      break;
    case "bolum_ekle":
      if (statuses(projectId, s).kurgu === "kilitli") throw new UserError("Bu adım kilitli: önce önceki adımı tamamla.");
      act((x) => x.segments.push({ id: randomUUID(), kind: "kart", ref: "", in: 0, durSec: 6, narration: "", caption: "", claims: [], opinion: false }));
      break;
    case "bolum_sil":
      act((x) => (x.segments = x.segments.filter((g) => g.id !== a.id)));
      break;
    case "bolum_tasi":
      act((x) => {
        const i = x.segments.indexOf(segOf(x, a.id));
        const j = i + a.dir;
        if (j >= 0 && j < x.segments.length) [x.segments[i], x.segments[j]] = [x.segments[j], x.segments[i]];
      });
      break;
    case "denetle": {
      if (statuses(projectId, s).kurgu === "kilitli") throw new UserError("Bu adım kilitli: önce önceki adımı tamamla.");
      if (!s.segments.length) throw new UserError("Denetlenecek kurgu yok.");
      if (workOf(s, "denetim") === "calisiyor") throw new UserError("Olgu denetimi zaten sürüyor.");
      act((x) => (x.facts.asked = x.segments.map((g) => ({ id: g.id, hash: segmentHash(g, x) }))));
      launch(projectId, "denetim", [{ agentId: "researcher", brief: BRIEFS.denetim(describeSegments(s), s), desk: { tier: "tier_auteur" } }]);
      break;
    }
    case "denetim_notu":
      act((x) => {
        const g = segOf(x, a.id);
        x.facts.results[g.id] = { ok: true, note: a.note, by: "kurucu", hash: segmentHash(g, x) };
      });
      break;

    case "renk_muzik": {
      const st = statuses(projectId, s).final;
      if (st === "kilitli" || workOf(s, "renk") === "calisiyor") throw new UserError(st === "kilitli" ? "Bu adım kilitli: önce önceki adımı tamamla." : "Renk ve müzik zaten çalışılıyor.");
      const t = textOf(s, "tretman");
      launch(projectId, "renk", [{ agentId: "colorist", brief: BRIEFS.renk(t) }, { agentId: "composer", brief: BRIEFS.muzik(t) }]);
      break;
    }
    case "muzik":
      if (a.id && findMedia(a.id)?.kind !== "music") throw new UserError("Müzik bulunamadı.", 404);
      act((x) => (x.musicId = a.id));
      break;
    case "renk_sifirla":
      act((x) => (x.color = null));
      break;
    case "film":
      buildFilm(projectId, project.title);
      break;
    case "son_onay":
      requestFinal(projectId, project.title);
      break;
  }
  return deskView(projectId);
}

/** Malzemeyi diskte bulur (oynatma için). */
export function materialFile(projectId: string, id: string): string | null {
  if (!isDocumentary(projectId)) return null;
  const m = readState(projectId).materials.find((x) => x.id === id);
  const p = m ? materialPath(projectId, m.file) : null;
  return p && fs.existsSync(p) ? p : null;
}
