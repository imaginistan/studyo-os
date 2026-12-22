/**
 * Ajan bağlamı (3 katmanlı hafıza):
 *  Katman 1 — manifesto.md (stüdyonun değişmez ilkeleri)
 *  Katman 2 — lessons_learned.md (Zevk Motoru'nun onay/red geri bildirimlerinden çıkardığı dersler)
 *  Katman 3 — ajanın kütüphanesi (Ajan Stüdyosu'ndan yüklenen MD/TXT belgeleri)
 */
import fs from "node:fs";
import { and, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { paths } from "@/lib/paths";
import { skillsSection } from "@/lib/studio/skills";
import { focusSkillsFor } from "@/lib/studio/focus";
import { principlesText } from "@/lib/studio/evolution";
import { readSettings } from "@/lib/llm/settings";

type Agent = typeof schema.agents.$inferSelect;

function readSafe(file: string): string {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "\n…(kısaltıldı)" : s);

/** Son N ders (en yeniler sonda). */
export function recentLessons(n = 40): string[] {
  return readSafe(paths.lessons)
    .split(/\r?\n/)
    .filter((l) => l.startsWith("- "))
    .slice(-n);
}

function libraryText(agentId: string, budget = 12_000): string {
  const docs = getDb()
    .select({ title: schema.memoryDocs.title, content: schema.memoryDocs.content })
    .from(schema.memoryDocs)
    .where(
      and(
        eq(schema.memoryDocs.layer, "library"),
        isNotNull(schema.memoryDocs.content),
        or(eq(schema.memoryDocs.agentId, agentId), isNull(schema.memoryDocs.agentId)),
      ),
    )
    .orderBy(desc(schema.memoryDocs.createdAt))
    .limit(8)
    .all();
  let left = budget;
  const parts: string[] = [];
  for (const d of docs) {
    if (left <= 200) break;
    const body = clip(d.content ?? "", Math.min(4000, left));
    left -= body.length;
    parts.push(`### ${d.title}\n${body}`);
  }
  return parts.join("\n\n");
}

const MODE_TEXT = {
  AUTEUR:
    "Proje AUTEUR (Derinlik) modunda: alt metni, sembolizmi ve özgün metaforları zorla; acele etme, ama dağılma.\n- Auteur modunda nezaketen onaylamak yasaktır: başka bir ajanın ya da kurucunun fikrini sırf uyum için tekrarlama. Önce zayıf yeri, klişeyi ya da kolay yolu adlandır; sonra kendi önerini koy.",
  YAYIN:
    "Proje YAYIN (Ritim) modunda: keskin, vurucu, kısa ve yayına hazır çalış; gereksiz süs yok, en fazla 2 revizyonda kilitlenecek.",
} as const;

export function buildSystem(agent: Agent, project: { title: string; type: string; mode: string }, capabilities?: string, taskText = ""): string {
  const manifesto = clip(readSafe(paths.manifesto), 6000);
  const principles = clip(readSafe(paths.principles), 3000);
  const lessons = recentLessons();
  const lib = libraryText(agent.id);
  const english = readSettings().replyLang === "en";
  const langRule = english
    ? "Always write in English (the founder chose the English interface), even though your brief, the manifesto and your notes below are in Turkish. Keep proper names and quoted Turkish titles as they are."
    : "Her zaman Türkçe yaz.";
  const sections = [
    `# Kimlik\nSen Stüdyo OS'ta "${agent.name}" (${agent.roleTitle}) rolündesin.\n${agent.systemPrompt}`,
    `# Çalışma kuralları\n- ${langRule}\n- Kurucuya (stüdyonun sahibi) bir meslektaş gibi, sade ve net konuş; klişe ve vaazdan kaçın.\n- Markdown kullan ama abartma; başlıklar kısa olsun.\n- Kendi uzmanlığının dışına taşma; gerekiyorsa ilgili ajanı @kısa_ad ile an.\n- ${MODE_TEXT[project.mode as keyof typeof MODE_TEXT] ?? MODE_TEXT.AUTEUR}`,
    `# Aktif proje\n"${project.title}" (tür: ${project.type}, mod: ${project.mode})${
      project.type === "documentary"
        ? "\nBu bir belgesel: kaynağı olmayan bilgiyi olgu gibi yazma, kaynak ve alıntı uydurma. Emin olmadığın her olguyu [DOĞRULANACAK] diye işaretle."
        : ""
    }`,
  ];
  if (manifesto.trim())
    sections.push(
      `# Kurucu Manifesto (Katman 1 — her üretimin ruhu ve çağrısı)\nÜrettiğin her şey bu metnin ruhundan doğar: imkânsızlığın içinden imkân yaratan, kolaycı övgüyle uyutmayan, kurucuyla tartışan, emeği onun elinde tutan, sermayeye değil hakikate ve estetiğe hesap veren bir atölye sesi. Manifestoyu metinde alıntılayıp slogan gibi tekrarlama; çağrısını işin kendisinde taşı.\n\n${manifesto}`,
    );
  if (principles.trim()) sections.push(`# Stüdyo İlkeleri (Katman 1 — manifestonun üretimdeki karşılığı)\n${principles}`);
  const learned = principlesText(agent.id);
  if (learned)
    sections.push(
      `# Evrim Hafızan (kurucudan senin öğrendiğin ilkeler — en yeniler önce)\nBunlar kurucunun senin işlerine verdiği onay, düzeltme, red ve seçimlerden çıkarıldı. Sessizce uygula; çatışırlarsa en yenisi geçerlidir.\n${learned}`,
    );
  if (lessons.length)
    sections.push(
      `# Öğrenilen Dersler (Katman 2 — kurucunun geçmiş geri bildirimleri; bunları sessizce uygula)\n${lessons.join("\n")}`,
    );
  if (lib) sections.push(`# Kütüphanen (Katman 3 — sana verilen kaynak belgeler)\n${lib}`);
  const skills = skillsSection(agent.id, taskText, 5000, focusSkillsFor(agent.department));
  if (skills) sections.push(skills);
  // En sona: küçük modeller en son okuduklarına daha çok uyar
  if (capabilities) sections.push(capabilities);
  if (english) sections.push("# Language\nReply in English.");
  return sections.join("\n\n");
}

/** Son sohbetin düz metin dökümü (sağlayıcıdan bağımsız, sade bağlam). */
export function transcript(projectId: string, limit = 14): string {
  const db = getDb();
  const names = new Map(db.select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).all().map((a) => [a.id, a.name]));
  const rows = db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.projectId, projectId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit)
    .all()
    .reverse()
    .filter((m) => m.content.trim());
  return rows
    .map((m) => {
      const who = m.senderType === "user" ? "Kurucu" : m.senderType === "agent" ? names.get(m.senderId ?? "") ?? "Ajan" : "Sistem";
      return `[${who}]: ${clip(m.content, 1500)}`;
    })
    .join("\n\n");
}
