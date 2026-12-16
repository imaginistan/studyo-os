/**
 * Skill kütüphanesi: proje kökündeki skills/ klasöründe duran .md dosyaları.
 *
 * Her dosya baştaki kısa bir başlıkla (frontmatter) hangi ajanların onu okuyacağını söyler:
 *   ---
 *   baslik: Fountain Senaryo Yazımı
 *   ajanlar: head_writer, dialogue_doctor
 *   anahtar: senaryo, sahne, diyalog, fountain
 *   ---
 * Ajan bir görev aldığında, kendi listesinde olan skill'ler ile görev metnindeki anahtar kelimelerle
 * eşleşen skill'ler (en fazla 2) sistem bağlamına eklenir. Ajan Stüdyosu'ndan eklenip düzenlenebilir.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "@/lib/paths";

export const SKILLS_DIR = path.join(/*turbopackIgnore: true*/ ROOT, "skills");

export interface Skill {
  name: string; // dosya adı (uzantısız)
  title: string;
  agents: string[];
  keywords: string[];
  body: string;
  raw: string;
  updatedAt: string;
}

const NAME_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;

export function skillName(input: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", İ: "i" };
  return input
    .toLocaleLowerCase("tr")
    .replace(/\.md$/i, "")
    .replace(/[çğıöşüİ]/g, (c) => map[c] ?? c)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function parse(name: string, raw: string, mtime: Date): Skill {
  const fm = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  const head: Record<string, string> = {};
  if (fm)
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^\s*([a-zçğıöşü_]+)\s*:\s*(.*)$/i);
      if (m) head[m[1].toLocaleLowerCase("tr")] = m[2].replace(/^\[|\]$/g, "").trim();
    }
  const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
  const body = fm ? raw.slice(fm[0].length) : raw;
  const firstHeading = body.match(/^#\s+(.+)$/m)?.[1];
  return {
    name,
    title: head["baslik"] || head["başlık"] || head["title"] || firstHeading || name,
    agents: list(head["ajanlar"] || head["agents"]),
    keywords: list(head["anahtar"] || head["keywords"]).map((k) => k.toLocaleLowerCase("tr")),
    body: body.trim(),
    raw,
    updatedAt: mtime.toISOString(),
  };
}

export function listSkills(): Skill[] {
  let files: string[] = [];
  try {
    files = fs.readdirSync(SKILLS_DIR).filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md");
  } catch {
    return [];
  }
  return files
    .map((f) => {
      const p = path.join(SKILLS_DIR, f);
      try {
        return parse(f.replace(/\.md$/, ""), fs.readFileSync(p, "utf8"), fs.statSync(p).mtime);
      } catch {
        return null;
      }
    })
    .filter((s): s is Skill => !!s)
    .sort((a, b) => a.title.localeCompare(b.title, "tr"));
}

export function readSkill(name: string): Skill | null {
  if (!NAME_RE.test(name)) return null;
  const p = path.join(SKILLS_DIR, `${name}.md`);
  if (!fs.existsSync(p)) return null;
  return parse(name, fs.readFileSync(p, "utf8"), fs.statSync(p).mtime);
}

export function saveSkill(name: string, content: string): Skill {
  const n = skillName(name);
  if (!NAME_RE.test(n)) throw new Error("Skill adı en az 2 harf olmalı (harf, rakam ve tire).");
  if (content.length > 60_000) throw new Error("Skill dosyası çok uzun (en fazla 60.000 karakter).");
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  fs.writeFileSync(path.join(SKILLS_DIR, `${n}.md`), content.replace(/\r\n/g, "\n"));
  return readSkill(n)!;
}

export function deleteSkill(name: string): boolean {
  if (!NAME_RE.test(name)) return false;
  const p = path.join(SKILLS_DIR, `${name}.md`);
  if (!fs.existsSync(p)) return false;
  fs.rmSync(p);
  return true;
}

/** Bir ajanın bu görevde okuyacağı skill'ler: önce kendi listesindekiler, sonra anahtar kelime eşleşmeleri. */
export function skillsFor(agentId: string, taskText = "", max = 2, boost: string[] = []): Skill[] {
  const t = taskText.toLocaleLowerCase("tr");
  const scored = listSkills()
    .map((s) => {
      const own = s.agents.includes(agentId) ? 10 : 0;
      const hits = s.keywords.filter((k) => k && t.includes(k)).length;
      // Atölye Odağı paketinin skill'leri: kendi listesindeyse ya da görevle eşleşiyorsa öne geçer
      const focus = boost.includes(s.name) && (own || hits) ? 6 : 0;
      return { s, score: own + hits * 2 + (own && hits ? 3 : 0) + focus };
    })
    .filter((x) => x.score >= 2 || x.score >= 10)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((x) => x.s);
}

export function skillsSection(agentId: string, taskText: string, budget = 5000, boost: string[] = []): string {
  const skills = skillsFor(agentId, taskText, 2, boost);
  if (!skills.length) return "";
  const per = Math.floor(budget / skills.length);
  const parts = skills.map((s) => `## ${s.title} (skills/${s.name}.md)\n${s.body.length > per ? s.body.slice(0, per) + "\n…(kısaltıldı)" : s.body}`);
  return `# Uzmanlık Skill'leri (bu görevde bu yöntemlere göre çalış)\n${parts.join("\n\n")}`;
}
