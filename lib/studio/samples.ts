/**
 * Hazır örnek projeler: uygulamaya şablon olarak kurulur ya da doğrudan sunucusuz
 * Okuma Odası (.html) olarak dışa aktarılır (studyo-os.org/demos/ için).
 *
 * Kurulum: proje + her bölüm için mühürlü bir görev + ajan mesajı yazılır; böylece Eserler,
 * Pro Dışa Aktarma ve Okuma Odası örnekle hemen çalışır. Aynı başlıkta proje varsa yeniden yazılmaz.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { bootstrap } from "@/lib/bootstrap";
import { emit } from "./events";
import { UserError } from "./service";
import { getSupport, saveSupport, SupportConfig } from "./support";
import { SAMPLES, SAMPLE_SUPPORT_LINKS, type Sample } from "./samples-content";
import { bodyHtml, page, type Section } from "@/lib/export/reading-room";

export { SAMPLES };

export function sampleList(lang: "tr" | "en") {
  return SAMPLES.map((s) => ({ id: s.id, type: s.type, mode: s.mode, title: s[lang].title, file: s.file }));
}

function sampleOrThrow(id: string): Sample {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) throw new UserError("Böyle bir örnek proje yok.", 404);
  return s;
}

function supportFor(s: Sample, lang: "tr" | "en"): SupportConfig {
  const t = s[lang].support;
  return SupportConfig.parse({
    enabled: true,
    heading: t.heading,
    goal: t.goal,
    raised: t.raised,
    target: t.target,
    currency: "€",
    links: SAMPLE_SUPPORT_LINKS,
    note: t.note,
  });
}

/** Örneği uygulamaya kurar ve projeyi döndürür. */
export function installSample(id: string, lang: "tr" | "en") {
  const s = sampleOrThrow(id);
  const text = s[lang];
  const boot = bootstrap();
  if (!boot.ok) throw new UserError("Atölye hazır değil.", 503);
  const db = getDb();

  const existing = db.select().from(schema.projects).where(eq(schema.projects.title, text.title)).get();
  if (existing) return { project: existing, fresh: false };

  const agentIds = new Set(db.select({ id: schema.agents.id }).from(schema.agents).all().map((a) => a.id));
  const project = db
    .insert(schema.projects)
    .values({ workspaceId: boot.result.workspaceId, title: text.title, type: s.type, mode: s.mode })
    .returning()
    .get();

  const welcome = db
    .insert(schema.messages)
    .values({ projectId: project.id, senderType: "agent", senderId: "director", content: text.welcome })
    .returning()
    .get();
  emit({ type: "message", projectId: project.id, message: welcome });

  const base = Date.now();
  text.sections.forEach((sec, i) => {
    const agentId = agentIds.has(sec.agentId) ? sec.agentId : "director";
    const at = new Date(base + i * 1000).toISOString();
    const taskId = randomUUID();
    const msg = db
      .insert(schema.messages)
      .values({
        projectId: project.id,
        senderType: "agent",
        senderId: agentId,
        content: sec.content,
        attachmentsJson: { model: lang === "en" ? "sample" : "örnek", taskId },
      })
      .returning()
      .get();
    db.insert(schema.tasks)
      .values({
        id: taskId,
        projectId: project.id,
        assignedAgentId: agentId,
        title: sec.title,
        status: "done",
        outputJson: {
          brief: sec.title,
          versions: [{ n: 1, content: sec.content, messageId: msg.id, model: lang === "en" ? "sample" : "örnek", at }],
          sealedAt: at,
          lockedBy: "approval",
        },
      })
      .run();
  });

  // Örnek destek bloğu yalnızca bu projeye yazılır (kullanıcının varsayılanına dokunmaz)
  saveSupport(project.id, supportFor(s, lang));
  emit({ type: "projects_changed" });
  return { project, fresh: true };
}

/**
 * Örneği veritabanına dokunmadan tek dosyalık Okuma Odası HTML'i olarak üretir (site demoları için).
 */
export function renderSampleHtml(id: string, lang: "tr" | "en"): { name: string; html: string } {
  const s = sampleOrThrow(id);
  const text = s[lang];
  const agentNames = agentDisplayNames(lang);
  const sections: Section[] = text.sections.map((sec, i) => ({
    id: `s${i + 1}`,
    taskId: null,
    title: sec.title,
    agent: agentNames[sec.agentId] ?? sec.agentId,
    agentId: sec.agentId,
    sealed: true,
    html: bodyHtml(sec.content),
    audio: [],
  }));
  const html = page({
    mat: { project: { id: `ornek-${s.id}`, title: text.title, type: s.type, mode: s.mode } as never },
    sections,
    loose: [],
    frames: [],
    exportId: `studyo-os-demo-${s.id}-${lang}`,
    signature: true,
    lang,
    support: supportFor(s, lang),
  });
  return { name: `${s.file}${lang === "tr" ? "-tr" : ""}.html`, html };
}

/** Okuma Odası künyesinde görünen ajan adları (İngilizce demolar için çevrilmiş). */
function agentDisplayNames(lang: "tr" | "en"): Record<string, string> {
  if (lang === "tr")
    return {
      director: "Baş Yönetmen",
      head_writer: "Baş Senarist",
      art_director: "Sanat Yönetmeni",
      philosopher_critic: "Eleştirel Düşünce & Felsefe Danışmanı",
      composer: "Film Müziği Bestecisi",
      magazine_editor_in_chief: "Genel Yayın Yönetmeni",
      essay_editor: "Deneme & Makale Editörü",
      researcher: "Araştırmacı & Arşivci",
      short_form_writer: "Kısa Format Kurgu Yazarı",
      distribution_strategist: "Dağıtım & Topluluk Stratejisti",
    };
  return {
    director: "Chief Director",
    head_writer: "Head Writer",
    art_director: "Art Director",
    philosopher_critic: "Critical Thinking & Philosophy Advisor",
    composer: "Film Composer",
    magazine_editor_in_chief: "Editor-in-Chief",
    essay_editor: "Essay & Feature Editor",
    researcher: "Researcher & Archivist",
    short_form_writer: "Short-Form Writer",
    distribution_strategist: "Distribution & Community Strategist",
  };
}

export { getSupport };
