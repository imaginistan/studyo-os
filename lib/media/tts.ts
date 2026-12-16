/**
 * Seslendirme & dublaj hattı — Edge-TTS (Microsoft Edge'in ücretsiz sinirsel sesleri).
 * Ekran kartı gerektirmez, anahtar istemez; internet bağlantısı yeterli.
 *
 * Ajanlar şu biçimde blok yazar:
 *   ```seslendirme
 *   ANLATICI: Dükkânın kapısını son kez kilitledi.
 *   HÜSREV (erkek, yaşlı): Saatler de yorulur, evlat.
 *   LEYLA (kadın, genç): Ama sen hiç durmadın.
 *   ```
 * Her replik ayrı seslendirilir, kısa duraklarla tek .mp3'e birleşir ve .srt altyazısı çıkar.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { durationOf, ffmpeg } from "@/lib/media/ffmpeg";
import { MEDIA_DIRS, newMediaId, saveMeta, type MediaMeta } from "@/lib/media/store";

export const TR_VOICES = { female: "tr-TR-EmelNeural", male: "tr-TR-AhmetNeural" } as const;

export interface VoiceLine {
  speaker: string;
  hints: string;
  text: string;
}

/** ```seslendirme bloklarını satırlara ayırır. */
export function extractVoiceBlocks(text: string): string[] {
  return [...text.matchAll(/```\s*seslendirme\s*\n([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter((b) => b.length > 3).slice(0, 2);
}

export function parseVoiceScript(block: string): VoiceLine[] {
  const lines: VoiceLine[] = [];
  for (const raw of block.split("\n")) {
    const line = raw.replace(/^[-*•\s]+/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-zÇĞİÖŞÜçğıöşü0-9 .'’-]{1,40}?)\s*(?:\(([^)]{0,60})\))?\s*:\s*(.+)$/);
    if (m) lines.push({ speaker: m[1].trim().toLocaleUpperCase("tr"), hints: (m[2] ?? "").toLocaleLowerCase("tr"), text: m[3].trim() });
    else lines.push({ speaker: "ANLATICI", hints: "", text: line });
  }
  return lines.filter((l) => l.text.length > 1).slice(0, 40);
}

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Karakter → ses + perde/hız. Türkçede iki sinirsel ses var; perdeyle karakterler ayrışır. */
export function castVoice(speaker: string, hints: string): { voice: string; pitch: string; rate: string } {
  const h = `${speaker} ${hints}`.toLocaleLowerCase("tr");
  const female = /kadın|kız|anne|female|teyze|nine|abla/.test(h);
  const male = /erkek|adam|baba|male|dede|amca|oğlan|abi/.test(h);
  const voice = female ? TR_VOICES.female : male ? TR_VOICES.male : speaker === "ANLATICI" ? TR_VOICES.male : hash(speaker) % 2 ? TR_VOICES.female : TR_VOICES.male;
  let pitch = (hash(speaker) % 9) - 4; // her karaktere küçük kalıcı fark (−4…+4 %)
  let rate = 0;
  if (/yaşlı|ihtiyar|dede|nine/.test(h)) {
    pitch -= 8;
    rate -= 10;
  }
  if (/genç|çocuk|kız|oğlan/.test(h)) pitch += 8;
  if (/fısılt|yavaş|hüzünlü|yorgun/.test(h)) rate -= 8;
  if (/heyecan|hızlı|öfke|kızgın/.test(h)) rate += 8;
  if (speaker === "ANLATICI") rate -= 4;
  return { voice, pitch: `${pitch >= 0 ? "+" : ""}${pitch}%`, rate: `${rate >= 0 ? "+" : ""}${rate}%` };
}

function escXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function srtTime(t: number): string {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(r).padStart(3, "0")}`;
}

async function speakLine(dir: string, line: VoiceLine): Promise<string> {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const cast = castVoice(line.speaker, line.hints);
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(cast.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    fs.mkdirSync(dir, { recursive: true });
    const { audioFilePath } = await tts.toFile(dir, escXml(line.text), { pitch: cast.pitch, rate: cast.rate });
    return audioFilePath;
  } finally {
    tts.close();
  }
}

export async function synthesizeVoice(input: {
  script: string;
  title?: string;
  projectId?: string | null;
  agentId?: string | null;
  sourceMessageId?: string | null;
}): Promise<MediaMeta> {
  const lines = parseVoiceScript(input.script);
  if (!lines.length) throw new Error("Seslendirilecek replik bulunamadı. Satırları 'KARAKTER: replik' biçiminde yaz.");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studyo-tts-"));
  try {
    const parts: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      let file: string | null = null;
      for (let attempt = 0; attempt < 2 && !file; attempt++) {
        try {
          file = await speakLine(path.join(tmp, String(i)), lines[i]);
        } catch (e) {
          if (attempt === 1)
            throw new Error(`Seslendirme servisine ulaşılamadı (${(e as Error).message?.slice(0, 80) || "bağlantı"}). İnternet bağlantını kontrol et.`);
        }
      }
      parts.push(file!);
    }
    // Her replikten sonra 0.45 sn sessizlik; satır başlangıçlarını ölçüp altyazı üret
    const gap = 0.45;
    const cues: NonNullable<MediaMeta["cues"]> = [];
    let t = 0.3;
    for (let i = 0; i < parts.length; i++) {
      const d = await durationOf(parts[i]);
      cues.push({ speaker: lines[i].speaker, text: lines[i].text, start: t, end: t + d });
      t += d + gap;
    }
    const id = newMediaId();
    fs.mkdirSync(MEDIA_DIRS.voice, { recursive: true });
    const out = path.join(MEDIA_DIRS.voice, `${id}.mp3`);
    const inputs = parts.flatMap((p) => ["-i", p]);
    const filter =
      parts.map((_, i) => `[${i}:a]aresample=24000,apad=pad_dur=${gap}[a${i}]`).join(";") +
      `;${parts.map((_, i) => `[a${i}]`).join("")}concat=n=${parts.length}:v=0:a=1,adelay=300|300[out]`;
    await ffmpeg([...inputs, "-filter_complex", filter, "-map", "[out]", "-c:a", "libmp3lame", "-b:a", "128k", out]);
    const srt = cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.speaker === "ANLATICI" ? "" : `${c.speaker}: `}${c.text}\n`).join("\n");
    fs.writeFileSync(path.join(MEDIA_DIRS.voice, `${id}.srt`), srt);
    const speakers = [...new Set(lines.map((l) => l.speaker))];
    return saveMeta({
      id,
      kind: "voice",
      file: `${id}.mp3`,
      subtitles: `${id}.srt`,
      title: input.title || `Seslendirme — ${speakers.slice(0, 3).join(", ")}`,
      prompt: input.script.slice(0, 4000),
      engine: "edge-tts",
      model: [...new Set(lines.map((l) => castVoice(l.speaker, l.hints).voice))].join(" + "),
      projectId: input.projectId ?? null,
      agentId: input.agentId ?? null,
      sourceMessageId: input.sourceMessageId ?? null,
      durationSec: Math.round((await durationOf(out)) * 10) / 10,
      cues,
      createdAt: new Date().toISOString(),
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Düz anlatım seslendirmesi (Edge-TTS): her metin ayrı bir .mp3 olur, süreleri ölçülür.
 * Profesyonel çıktılar (animatik, mini podcast) için; medya kütüphanesine kayıt düşmez.
 */
export async function narrate(texts: string[], dir: string, hints = "erkek"): Promise<{ file: string; duration: number }[]> {
  fs.mkdirSync(dir, { recursive: true });
  const out: { file: string; duration: number }[] = [];
  for (let i = 0; i < texts.length; i++) {
    let file: string | null = null;
    for (let attempt = 0; attempt < 2 && !file; attempt++) {
      try {
        file = await speakLine(path.join(dir, `parca-${i}`), { speaker: "ANLATICI", hints, text: texts[i] });
      } catch (e) {
        if (attempt === 1) throw new Error(`Seslendirme servisine ulaşılamadı (${(e as Error).message?.slice(0, 80) || "bağlantı"}). İnternet bağlantını kontrol et.`);
      }
    }
    out.push({ file: file!, duration: await durationOf(file!) });
  }
  return out;
}
