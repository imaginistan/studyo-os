/**
 * Vitrin (Showcase) paketi: bir projenin mühürlenmiş eserlerini, görsellerini, derslerini ve
 * "Kamera Arkası Günlüğü"nü data/exports/vitrin/<proje>-<tarih>/ altına paylaşılabilir bir klasör olarak yazar.
 * Klasör tamamen düz dosyalardan oluşur (Markdown, JSON, PNG/JPG, varsa MP4): her bilgisayarda açılır.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { paths, toRelative } from "@/lib/paths";
import { IMAGE_DIR, listImages } from "@/lib/media/images";
import { listMedia, mediaFilePath } from "@/lib/media/store";
import { UserError } from "./service";
import { works } from "./orchestrator";

const run = promisify(execFile);

function slug(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
  return (
    s
      .replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => map[c])
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "proje"
  );
}

const fmt = (iso: string) => new Date(iso).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });

async function hasFfmpeg(): Promise<boolean> {
  try {
    await run("ffmpeg", ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/** Görsellerden basit bir animatik (her kare 4 sn, 1280×720, siyah kenar). */
async function animatic(images: string[], outFile: string): Promise<boolean> {
  if (!images.length || !(await hasFfmpeg())) return false;
  const list = path.join(path.dirname(outFile), ".kareler.txt");
  fs.writeFileSync(list, images.map((f) => `file '${f.replace(/'/g, "'\\''")}'\nduration 4`).join("\n") + `\nfile '${images.at(-1)!.replace(/'/g, "'\\''")}'\n`);
  try {
    await run(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", list, "-vf", "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,format=yuv420p", "-r", "24", "-c:v", "libx264", "-movflags", "+faststart", outFile],
      { timeout: 120_000 },
    );
    return true;
  } catch (e) {
    console.warn("[Stüdyo OS] Animatik oluşturulamadı:", (e as Error).message);
    return false;
  } finally {
    fs.rmSync(list, { force: true });
  }
}

export async function createShowcase(projectId: string) {
  const db = getDb();
  const project = db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project) throw new UserError("Proje bulunamadı", 404);
  const sealed = works(projectId);
  const images = listImages(projectId);
  const media = listMedia(projectId).filter((m) => !m.draft);
  if (!sealed.length && !images.length && !media.length)
    throw new UserError("Pakete girecek bir şey yok: önce Onay Merkezi'nden en az bir işi onayla (mühürle) ya da bir görsel üret.");

  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
  const dir = path.join(paths.exports, "vitrin", `${slug(project.title)}-${stamp}`);
  fs.mkdirSync(path.join(dir, "eserler"), { recursive: true });

  // 1) Eserler (kilitlenen senaryo ve diğer metinler)
  const workFiles: string[] = [];
  sealed
    .slice()
    .reverse()
    .forEach((w, i) => {
      const name = `${String(i + 1).padStart(2, "0")}-${slug(w.title)}.md`;
      fs.writeFileSync(
        path.join(dir, "eserler", name),
        `# ${w.title}\n\n*${w.agent} · ${w.sealedAt ? fmt(w.sealedAt) : ""} · ${w.versions} versiyon${w.lockedBy === "gatekeeper" ? " · Yapımcı önerisiyle kilitlendi" : ""}*\n\n---\n\n${w.content.trim()}\n`,
      );
      workFiles.push(`eserler/${name}`);
    });

  // 2) Görseller (+ istemleri)
  const imageFiles: string[] = [];
  if (images.length) {
    fs.mkdirSync(path.join(dir, "gorseller"), { recursive: true });
    const lines = ["# Görseller", ""];
    images
      .slice()
      .reverse()
      .forEach((im, i) => {
        const name = `${String(i + 1).padStart(2, "0")}${path.extname(im.file)}`;
        fs.copyFileSync(path.join(IMAGE_DIR, im.file), path.join(dir, "gorseller", name));
        imageFiles.push(`gorseller/${name}`);
        lines.push(`## ${name}`, "", `![](${name})`, "", `**İstem:** ${im.prompt}`, "", `*${im.model} · ${fmt(im.createdAt)}*`, "");
      });
    fs.writeFileSync(path.join(dir, "gorseller", "README.md"), lines.join("\n"));
  }

  // 3) Ses, müzik ve videolar (kurgu masasından çıkan film en başa)
  const mediaFiles: { file: string; kind: string; title: string; model: string }[] = [];
  const folder = { voice: "sesler", music: "muzik", video: "videolar" } as const;
  media
    .slice()
    .reverse()
    .forEach((m, i) => {
      const src = mediaFilePath(m.kind, m.file);
      if (!fs.existsSync(src)) return;
      fs.mkdirSync(path.join(dir, folder[m.kind]), { recursive: true });
      const name = `${String(i + 1).padStart(2, "0")}-${slug(m.title)}${path.extname(m.file)}`;
      fs.copyFileSync(src, path.join(dir, folder[m.kind], name));
      if (m.subtitles && fs.existsSync(mediaFilePath(m.kind, m.subtitles)))
        fs.copyFileSync(mediaFilePath(m.kind, m.subtitles), path.join(dir, folder[m.kind], name.replace(/\.[^.]+$/, ".srt")));
      mediaFiles.push({ file: `${folder[m.kind]}/${name}`, kind: m.kind, title: m.title, model: m.model });
    });
  const film = media.find((m) => m.kind === "video" && m.engine === "ffmpeg");
  let hasAnimatic = false;
  if (film && fs.existsSync(mediaFilePath("video", film.file))) {
    fs.copyFileSync(mediaFilePath("video", film.file), path.join(dir, "animatik.mp4"));
    hasAnimatic = true;
  } else hasAnimatic = await animatic(imageFiles.map((f) => path.join(dir, f)), path.join(dir, "animatik.mp4"));

  // 4) Alınan dersler (Zevk Motoru)
  let lessons = "";
  try {
    lessons = fs.readFileSync(paths.lessons, "utf8");
  } catch {}
  fs.writeFileSync(path.join(dir, "dersler.md"), lessons || "# Alınan Dersler\n\nHenüz ders yok.\n");

  // 5) Kamera Arkası Günlüğü (making_of_log)
  const agents = new Map(db.select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).all().map((a) => [a.id, a.name]));
  const msgs = db.select().from(schema.messages).where(eq(schema.messages.projectId, projectId)).orderBy(asc(schema.messages.createdAt)).all();
  const taskIds = db.select({ id: schema.tasks.id }).from(schema.tasks).where(eq(schema.tasks.projectId, projectId)).all().map((t) => t.id);
  const feedback = taskIds.length
    ? db
        .select()
        .from(schema.approvals)
        .where(and(inArray(schema.approvals.taskId, taskIds), inArray(schema.approvals.status, ["revision_requested", "rejected", "approved"])))
        .all()
        .filter((a) => a.userFeedback)
    : [];
  const log: { at: string; line: string }[] = [];
  for (const m of msgs) {
    const att = (m.attachmentsJson ?? {}) as { kind?: string };
    if (att.kind === "report" || att.kind === "service" || att.kind === "no_provider" || !m.content.trim()) continue;
    const who = m.senderType === "user" ? "Kurucu" : (agents.get(m.senderId ?? "") ?? "Stüdyo");
    const body = m.senderType === "user" || att.kind === "seal" ? m.content.trim() : m.content.trim().replace(/```[\s\S]*?```/g, "").slice(0, 400).trim() + (m.content.length > 400 ? "…" : "");
    log.push({ at: m.createdAt, line: `**${who}:** ${body.replace(/\n+/g, " ")}` });
  }
  for (const a of feedback)
    log.push({ at: a.createdAt, line: `**Kurucu notu (${a.status === "approved" ? "onay" : a.status === "rejected" ? "red" : "revizyon"} · ${a.title}):** ${a.userFeedback}` });
  log.sort((x, y) => x.at.localeCompare(y.at));
  const makingOf = [
    `# Kamera Arkası Günlüğü — ${project.title}`,
    "",
    `*${project.type} · ${project.mode === "YAYIN" ? "Yayın (Ritim)" : "Auteur (Derinlik)"} modu · ${log.length} kayıt*`,
    "",
    ...log.map((l) => `- \`${fmt(l.at)}\` ${l.line}`),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "kamera-arkasi.md"), makingOf);

  // 6) Manifest + README
  const manifest = {
    studyo_os: "0.5.0",
    proje: { ad: project.title, tur: project.type, mod: project.mode, olusturma: project.createdAt },
    olusturuldu: new Date().toISOString(),
    eserler: sealed.map((w) => ({ baslik: w.title, ajan: w.agent, muhurlendi: w.sealedAt, versiyon: w.versions, model: w.model })),
    gorseller: images.map((im) => ({ istem: im.prompt, motor: im.engine, model: im.model })),
    animatik: hasAnimatic ? "animatik.mp4" : null,
    sesler: mediaFiles.filter((m) => m.kind !== "video").map((m) => ({ dosya: m.file, baslik: m.title, model: m.model })),
    videolar: mediaFiles.filter((m) => m.kind === "video").map((m) => ({ dosya: m.file, baslik: m.title, model: m.model })),
    lisans_notu: "Stüdyo OS (GNU AGPLv3) ile üretildi. Çıktı İstisnası gereği bu paketteki eserlerin tüm hakları yaratıcısına aittir; AGPL eserleri kapsamaz.",
  };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(
    path.join(dir, "README.md"),
    [
      `# ${project.title}`,
      "",
      `Stüdyo OS vitrin paketi · ${fmt(new Date().toISOString())}`,
      "",
      "## İçindekiler",
      "",
      ...workFiles.map((f) => `- [${f.replace(/^eserler\/\d+-/, "").replace(/\.md$/, "").replace(/-/g, " ")}](${f})`),
      images.length ? `- [Görseller (${images.length})](gorseller/README.md)` : "- Görsel yok",
      hasAnimatic ? "- [Animatik](animatik.mp4)" : null,
      "- [Kamera Arkası Günlüğü](kamera-arkasi.md)",
      "- [Alınan Dersler](dersler.md)",
      "",
      ...(mediaFiles.length ? mediaFiles.map((m) => `- [${m.title}](${m.file})`) : ["- Ses, müzik ya da video yok"]),
      "",
    ]
      .filter((l) => l !== null)
      .join("\n"),
  );

  const rel = toRelative(dir);
  db.insert(schema.showcaseExports)
    .values({ projectId, title: project.title, publicManifestJson: manifest, makingOfLog: makingOf, exportPath: rel })
    .run();
  return { path: rel, works: sealed.length, images: images.length, animatic: hasAnimatic, logEntries: log.length };
}

export function listShowcases(projectId: string) {
  return getDb()
    .select({ id: schema.showcaseExports.id, title: schema.showcaseExports.title, exportPath: schema.showcaseExports.exportPath, exportedAt: schema.showcaseExports.exportedAt })
    .from(schema.showcaseExports)
    .where(eq(schema.showcaseExports.projectId, projectId))
    .all()
    .reverse();
}
