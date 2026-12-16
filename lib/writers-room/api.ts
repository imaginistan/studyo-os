/**
 * Yazı Odası API'sinin tek giriş noktası: tüm işlemler zod ile doğrulanır.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { UserError } from "@/lib/studio/service";
import { handle } from "@/lib/studio/http";
import { emit } from "@/lib/studio/events";
import { applyBeatOp, listBeats } from "./beats";
import { listContributions, summarize, ACTION_TYPES } from "./contributions";
import { runContinuity, scheduleContinuity } from "./continuity";
import { ConflictError, addNote, createScene, lease, listScenes, readScene, resolveNote, saveScene, setStatus, patchContinuity, LEASE_MS } from "./scenes";
import { dropConflict, findConflicts } from "./sync";
import { askAgentForLine, learnFromPolish, learnFromSuggestion, learnFromWarning } from "./learning";
import { lanUrls } from "./device";
import { BIBLE_TEMPLATE, linkRoom, orphanRooms, readBible, readConfig, roomDir, roomIdOf, serial, writeBible, writeConfig } from "./store";

export function projectOf(projectId: string) {
  roomDir(projectId); // kimlik doğrulaması
  const p = getDb().select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!p) throw new UserError("Proje bulunamadı.", 404);
  return p;
}

export function overview(projectId: string) {
  const project = projectOf(projectId);
  const bible = readBible(projectId);
  const scenes = listScenes(projectId);
  const beats = listBeats(projectId);
  const empty = !scenes.length && !beats.length;
  return {
    roomId: roomIdOf(projectId),
    projectTitle: project.title,
    /** Oda boşsa: öbür bilgisayardan eşitlenip gelmiş, bağlanmayı bekleyen odalar */
    otherRooms: empty ? orphanRooms(getDb().select({ id: schema.projects.id }).from(schema.projects).all().map((p) => p.id)) : [],
    config: readConfig(projectId),
    bible: bible || BIBLE_TEMPLATE,
    bibleIsTemplate: !bible,
    scenes,
    beats,
    leaseMs: LEASE_MS,
    conflicts: findConflicts(projectId),
    lanUrls: lanUrls(),
    actionTypes: ACTION_TYPES,
  };
}

const author = z.string().trim().min(1, "Önce kim olduğunu seç (Esat / Argiş).").max(60);
const ep = z.number().int().min(1).max(200);
const sc = z.number().int().min(1).max(999);

const Action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("config"),
    author,
    writers: z.array(z.object({ id: z.string().regex(/^[a-z0-9_-]{1,30}$/), name: z.string().trim().min(1).max(40) })).min(1).max(8).optional(),
    episodes: z.array(z.object({ n: z.number().int().min(1).max(200), title: z.string().max(120) })).min(1).max(200).optional(),
    autoContinuity: z.boolean().optional(),
  }),
  z.object({ action: z.literal("bible"), author, text: z.string().max(400_000) }),
  z.object({
    action: z.literal("create"),
    author,
    episode: ep,
    title: z.string().max(160).default(""),
    owner: z.string().max(30).optional(),
    beatId: z.string().max(60).nullish(),
    content: z.string().max(400_000).optional(),
  }),
  z.object({
    action: z.literal("save"),
    author,
    episode: ep,
    scene: sc,
    baseHash: z.string().min(4),
    content: z.string().max(400_000),
    title: z.string().max(160).optional(),
    actionType: z.enum(["draft", "dialogue_polish", "structural_edit", "continuity_fix"]).optional(),
    summary: z.string().max(400).optional(),
  }),
  z.object({ action: z.literal("lease"), author, episode: ep, scene: sc, op: z.enum(["acquire", "beat", "release"]), force: z.boolean().optional() }),
  z.object({
    action: z.literal("note"),
    author,
    episode: ep,
    scene: sc,
    kind: z.enum(["yorum", "alternatif", "tempo"]),
    line: z.number().int().min(0),
    text: z.string().max(4000).default(""),
    suggestion: z.string().max(4000).optional(),
  }),
  z.object({ action: z.literal("resolve"), author, episode: ep, scene: sc, noteId: z.string(), accept: z.boolean() }),
  z.object({ action: z.literal("status"), author, episode: ep, scene: sc, status: z.enum(["taslak", "cila", "onayli"]), owner: z.string().max(30).optional() }),
  z.object({ action: z.literal("check"), author, episode: ep, scene: sc }),
  z.object({
    action: z.literal("warning"),
    author,
    episode: ep,
    scene: sc,
    index: z.number().int().min(0),
    verdict: z.enum(["hakli", "yanlis"]),
    reason: z.string().max(600).optional(),
  }),
  z.object({ action: z.literal("ask_agent"), author, episode: ep, scene: sc, line: z.number().int().min(0), agentId: z.enum(["dialogue_doctor", "head_writer", "short_form_writer"]).optional() }),
  z.object({ action: z.literal("link_room"), author: z.string().max(60).default(""), roomId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).nullable() }),
  z.object({ action: z.literal("drop_conflict"), author, file: z.string().min(3).max(400) }),
  z.object({
    action: z.literal("beat"),
    author,
    op: z.discriminatedUnion("op", [
      z.object({ op: z.literal("add"), episode: ep, title: z.string().max(200), note: z.string().max(4000).optional(), owner: z.string().max(30).optional() }),
      z.object({
        op: z.literal("update"),
        id: z.string(),
        title: z.string().max(200).optional(),
        note: z.string().max(4000).optional(),
        owner: z.string().max(30).optional(),
        scene: z.number().int().nullable().optional(),
      }),
      z.object({ op: z.literal("move"), id: z.string(), episode: ep, index: z.number().int().min(0) }),
      z.object({ op: z.literal("delete"), id: z.string() }),
    ]),
  }),
]);

export async function act(projectId: string, raw: unknown) {
  const project = projectOf(projectId);
  const a = Action.parse(raw);
  switch (a.action) {
    case "config": {
      await serial(projectId, () => {
        const c = readConfig(projectId);
        writeConfig(projectId, {
          project_title: c.project_title ?? project.title,
          writers: a.writers ?? c.writers,
          episodes: a.episodes ?? c.episodes,
          autoContinuity: a.autoContinuity ?? c.autoContinuity,
        });
      });
      emit({ type: "writers_room", projectId, what: "config", by: a.author });
      return { config: readConfig(projectId) };
    }
    case "bible":
      await serial(projectId, () => writeBible(projectId, a.text));
      emit({ type: "writers_room", projectId, what: "config", by: a.author });
      return { ok: true };
    case "create": {
      await ensureConfig(projectId, project.title);
      const s = await createScene(projectId, a);
      if (a.beatId) await applyBeatOp(projectId, a.author, { op: "update", id: a.beatId, scene: s.scene }).catch(() => {});
      if (s.content.trim()) scheduleContinuity(projectId, s.episode, s.scene);
      return { scene: s };
    }
    case "save": {
      const before = readScene(projectId, a.episode, a.scene);
      const r = await saveScene(projectId, a.episode, a.scene, a);
      if (r.contribution) {
        scheduleContinuity(projectId, a.episode, a.scene);
        if (a.actionType === "dialogue_polish" && before)
          learnFromPolish({ projectId, before: before.content, after: r.scene.content, author: a.author, sceneTitle: r.scene.title });
      }
      return r;
    }
    case "lease":
      return lease(projectId, a.episode, a.scene, a.author, a.op, a.force);
    case "note":
      return { scene: await addNote(projectId, a.episode, a.scene, a) };
    case "resolve": {
      const before = readScene(projectId, a.episode, a.scene);
      const note = before?.notes.find((n) => n.id === a.noteId && n.status === "acik");
      const s = await resolveNote(projectId, a.episode, a.scene, a);
      if (before && note) learnFromSuggestion({ projectId, contentBefore: before.content, note, accepted: a.accept, decidedBy: a.author, sceneTitle: before.title });
      scheduleContinuity(projectId, a.episode, a.scene);
      return { scene: s };
    }
    case "status":
      return { scene: await setStatus(projectId, a.episode, a.scene, a.author, a.status, a.owner) };
    case "check": {
      if (!readScene(projectId, a.episode, a.scene)) throw new UserError("Sahne bulunamadı.", 404);
      await patchContinuity(projectId, a.episode, a.scene, (c) => ({ ...c.continuity, state: "denetleniyor" }));
      // Arka planda: yanıt hemen döner, sonuç SSE ile gelir
      runContinuity(projectId, a.episode, a.scene, project).catch(() => {});
      return { ok: true };
    }
    case "beat":
      await ensureConfig(projectId, project.title);
      return { beats: await applyBeatOp(projectId, a.author, a.op) };
    case "warning": {
      let picked: { issue: string; suggestion?: string } | null = null;
      const s = await patchContinuity(projectId, a.episode, a.scene, (cur) => {
        const w = cur.continuity.warnings[a.index];
        if (!w || w.verdict) return null;
        picked = w;
        const warnings = cur.continuity.warnings.map((x, i) => (i === a.index ? { ...x, verdict: a.verdict, verdict_by: a.author } : x));
        return { ...cur.continuity, warnings };
      });
      const w = picked as { issue: string; suggestion?: string } | null;
      if (w && s) learnFromWarning({ projectId, sceneTitle: s.title, issue: w.issue, suggestion: w.suggestion, verdict: a.verdict, reason: a.reason });
      return { scene: s };
    }
    case "ask_agent":
      if (!readScene(projectId, a.episode, a.scene)) throw new UserError("Sahne bulunamadı.", 404);
      askAgentForLine({ projectId, projectType: project.type, episode: a.episode, scene: a.scene, line: a.line, agentId: a.agentId, askedBy: a.author }).catch(() => {});
      return { ok: true };
    case "link_room":
      await serial(projectId, () => linkRoom(projectId, a.roomId));
      emit({ type: "writers_room", projectId, what: "config", by: a.author });
      return { roomId: roomIdOf(projectId) };
    case "drop_conflict":
      await serial(projectId, () => dropConflict(projectId, a.file));
      emit({ type: "writers_room", projectId, what: "config", by: a.author });
      return { ok: true };
  }
}

/** Odanın ayar dosyasında proje adı yoksa yaz (öbür bilgisayar odayı adıyla tanısın). */
async function ensureConfig(projectId: string, title: string) {
  await serial(projectId, () => {
    const c = readConfig(projectId);
    if (!c.project_title) writeConfig(projectId, { ...c, project_title: title });
  });
}

/** POST işleyicisi: çakışmada güncel sahneyi de döndürür (birleştirme ekranı için). */
export async function handleAct(projectId: string, req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "İstek gövdesi okunamadı (geçersiz JSON)." }, { status: 400 });
  }
  try {
    return NextResponse.json(await act(projectId, raw));
  } catch (e) {
    if (e instanceof ConflictError) return NextResponse.json({ error: e.message, conflict: true, current: e.current }, { status: 409 });
    return handle(() => {
      throw e;
    });
  }
}

export function contributionsOf(projectId: string) {
  projectOf(projectId);
  const rows = listContributions(projectId);
  return { contributions: rows.slice().reverse(), summary: summarize(rows) };
}
