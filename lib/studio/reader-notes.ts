/**
 * Okuyucu Notları: Etkileşimli Okuma Odası'ndan (.html) indirilen .json geri bildirimini içeri alır.
 * Notlar ilgili eserin altına danışman notu olarak eklenir (görev çıktısı + sohbet + Yaratım Şeceresi)
 * ve istenirse ajanların Evrim Hafızası'na aktarılır.
 */
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { emit } from "./events";
import { learnPrinciple } from "./evolution";
import { recordLineage } from "./lineage";
import { UserError } from "./service";

export const READER_FORMAT = "studyo-os/okuyucu-notlari";
const CRITIC_ID = "philosopher_critic";

const NoteFile = z.object({
  tur: z.literal(READER_FORMAT, { message: "Bu dosya bir Stüdyo OS okuyucu notu değil (Okuma Odası'ndaki “Geri Bildirim Notlarını İndir” düğmesiyle alınmış olmalı)." }),
  surum: z.number().int().min(1).max(1),
  eser: z.object({ exportId: z.string().max(80), projectId: z.string().max(80), projectTitle: z.string().max(200).optional() }),
  okuyucu: z.string().max(80).nullable().optional(),
  indirildi: z.string().max(40).optional(),
  notlar: z
    .array(
      z.object({
        id: z.string().max(200),
        paragraf: z.string().max(40),
        bolum: z.object({
          id: z.string().max(20),
          taskId: z.string().max(80).nullable(),
          baslik: z.string().max(300),
          ajan: z.string().max(120).optional(),
          ajanId: z.string().max(80).nullable().optional(),
        }),
        alinti: z.string().max(400).default(""),
        not: z.string().trim().min(1).max(3000),
        zaman: z.string().max(40).optional(),
      }),
    )
    .min(1, "Dosyada hiç not yok.")
    .max(400),
});
export type ReaderNoteFile = z.infer<typeof NoteFile>;

export interface StoredReaderNote {
  id: string;
  reader: string | null;
  paragraph: string;
  excerpt: string;
  note: string;
  at: string;
  importedAt: string;
}

const plain = (s: string) => s.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();

export async function importReaderNotes(input: { data: unknown; projectId?: string | null; learn?: boolean }) {
  const parsed = NoteFile.safeParse(input.data);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Not dosyası okunamadı.");
  const f = parsed.data;
  const d = getDb();
  const projectId = f.eser.projectId;
  const project = d.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project)
    throw new UserError(`Bu notlar “${f.eser.projectTitle ?? "bilinmeyen"}” projesine ait ve o proje bu stüdyoda bulunamadı. Okuma Odası'nı bu stüdyodan dışa aktardığından emin ol.`, 404);
  if (input.projectId && input.projectId !== projectId)
    throw new UserError(`Bu notlar “${project.title}” projesine ait; önce o projeyi seç.`, 409);

  const reader = f.okuyucu?.trim() || null;
  const now = new Date().toISOString();
  const critic = d.select().from(schema.agents).where(eq(schema.agents.id, CRITIC_ID)).get();

  // Görev başına grupla
  const groups = new Map<string, { taskId: string | null; title: string; agentId: string | null; notes: typeof f.notlar }>();
  for (const n of f.notlar) {
    const key = n.bolum.taskId ?? `baslik:${n.bolum.baslik}`;
    const g = groups.get(key) ?? { taskId: n.bolum.taskId, title: n.bolum.baslik, agentId: n.bolum.ajanId ?? null, notes: [] };
    g.notes.push(n);
    groups.set(key, g);
  }

  let added = 0;
  let duplicate = 0;
  const perAgent = new Map<string, { title: string; feedback: string[] }>();
  const touched: string[] = [];
  for (const g of groups.values()) {
    const task = g.taskId ? d.select().from(schema.tasks).where(and(eq(schema.tasks.id, g.taskId), eq(schema.tasks.projectId, projectId))).get() : undefined;
    const agentId = task?.assignedAgentId ?? g.agentId;
    let fresh = g.notes;
    if (task) {
      const o = (task.outputJson ?? {}) as { readerNotes?: StoredReaderNote[] };
      const have = new Set((o.readerNotes ?? []).map((x) => x.id));
      fresh = g.notes.filter((n) => !have.has(n.id));
      duplicate += g.notes.length - fresh.length;
      if (!fresh.length) continue;
      const readerNotes = [
        ...(o.readerNotes ?? []),
        ...fresh.map((n) => ({ id: n.id, reader, paragraph: n.paragraf, excerpt: n.alinti, note: n.not, at: n.zaman ?? now, importedAt: now })),
      ];
      d.update(schema.tasks).set({ outputJson: { ...(task.outputJson as object), readerNotes } }).where(eq(schema.tasks.id, task.id)).run();
    }
    added += fresh.length;
    touched.push(g.title);
    for (const n of fresh)
      recordLineage({ projectId, taskId: task?.id ?? null, agentId, kind: "reader_note", title: reader ? `Okuyucu notu · ${reader}` : "Okuyucu notu", content: n.not, meta: { excerpt: n.alinti, paragraph: n.paragraf } });

    // Sohbette danışman notu: Eleştirel Düşünce Danışmanı okuyucu notlarını eserin altına iliştirir
    const body = fresh.map((n) => `> ${plain(n.alinti).slice(0, 220) || "(paragraf)"}\n\n${n.not}`).join("\n\n---\n\n");
    const msg = d
      .insert(schema.messages)
      .values({
        projectId,
        senderType: "agent",
        senderId: critic?.id ?? null,
        content: `**Okuyucu notları${reader ? ` · ${reader}` : ""}** — ${g.title}\n\n${body}`,
        attachmentsJson: { kind: "reader_notes", taskId: task?.id ?? null, reader, count: fresh.length },
      })
      .returning()
      .get();
    emit({ type: "message", projectId, message: msg });

    if (agentId) {
      const a = perAgent.get(agentId) ?? { title: g.title, feedback: [] };
      a.feedback.push(...fresh.map((n) => `“${plain(n.alinti).slice(0, 90)}” → ${n.not}`));
      perAgent.set(agentId, a);
    }
  }

  if (added) {
    emit({ type: "sealed", projectId, title: touched[0] ?? "", agentId: null }); // Eserler tazelensin
    emit({ type: "approvals_changed" });
  }

  const learned: { agentId: string; principle: string }[] = [];
  if (input.learn && added) {
    for (const [agentId, a] of perAgent) {
      const p = await learnPrinciple({
        agentId,
        kind: "reader",
        projectId,
        taskTitle: a.title,
        feedback: `${reader ? `${reader} adlı okuyucunun` : "Bir okuyucunun"} notları: ${a.feedback.join(" | ")}`.slice(0, 1500),
      }).catch(() => null);
      if (p) learned.push({ agentId, principle: p.principle });
    }
  }
  return { project: project.title, reader, added, duplicate, works: touched, learned };
}
