/**
 * Müzik hattı — açık kaynak ACE-Step (Hugging Face Spaces, ücretsiz ZeroGPU kotası).
 *  1) ACE-Step 1.5  2) ACE-Step v1  3) Hiçbiri olmazsa yerel FFmpeg ambiyansı (açıkça "yedek" diye etiketlenir).
 * Ajanlar şu biçimde blok yazar:
 *   ```muzik
 *   melancholic chamber music, solo cello, soft piano, ticking clock, 70 BPM
 *   süre: 30
 *   ```
 */
import fs from "node:fs";
import path from "node:path";
import { ffmpeg, durationOf } from "@/lib/media/ffmpeg";
import { callSpace, download, firstFileUrl, friendlyHfError } from "@/lib/media/hf";
import { MEDIA_DIRS, newMediaId, saveMeta, type MediaMeta } from "@/lib/media/store";

export function extractMusicBlocks(text: string): string[] {
  return [...text.matchAll(/```\s*m[üu]zik\s*\n([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter((b) => b.length > 5).slice(0, 2);
}

export function parseMusicBlock(block: string): { prompt: string; lyrics: string; seconds: number } {
  let seconds = 30;
  let lyrics = "[instrumental]";
  const keep: string[] = [];
  for (const line of block.split("\n")) {
    const l = line.trim();
    const d = l.match(/^s[üu]re\s*[:=]\s*(\d+)/i);
    const s = l.match(/^s[öo]z(?:ler)?\s*[:=]\s*(.+)$/i);
    if (d) seconds = Math.min(90, Math.max(10, parseInt(d[1], 10)));
    else if (s) lyrics = s[1].trim();
    else if (l) keep.push(l);
  }
  return { prompt: keep.join(", ").slice(0, 600), lyrics, seconds };
}

const SPACES = [
  {
    label: "ACE-Step 1.5",
    space: "ACE-Music/Ace-Step-v1.5",
    endpoint: "/generation_wrapper",
    params: (p: string, ly: string, sec: number) => ({
      simple_query_input: "",
      param_4: p,
      param_5: ly,
      param_9: "unknown",
      param_14: null,
      param_15: sec,
      param_16: 1,
      param_17: null,
      param_18: "",
      param_30: "mp3",
      param_47: null,
    }),
  },
  {
    label: "ACE-Step v1",
    space: "ACE-Music/ACE-Step",
    endpoint: "/__call__",
    params: (p: string, ly: string, sec: number) => ({ audio_duration: sec, prompt: p, lyrics: ly, infer_step: 27, manual_seeds: null, oss_steps: null, ref_audio_input: null }),
  },
] as const;

async function localAmbient(out: string, seconds: number): Promise<void> {
  // Minör akor üzerinde yavaş nefes alan bir ped + çok hafif hışırtı. Yapay zekâ müziği değildir.
  const expr = [
    "0.10*sin(2*PI*110*t)",
    "0.07*sin(2*PI*130.81*t)*(0.6+0.4*sin(2*PI*0.07*t))",
    "0.06*sin(2*PI*164.81*t)*(0.6+0.4*sin(2*PI*0.05*t+1))",
    "0.04*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*0.11*t+2))",
  ].join("+");
  await ffmpeg([
    "-f", "lavfi", "-i", `aevalsrc='${expr}':s=44100:d=${seconds}`,
    "-f", "lavfi", "-i", `anoisesrc=color=brown:amplitude=0.02:d=${seconds}`,
    "-filter_complex", `[0:a][1:a]amix=inputs=2:normalize=0,lowpass=f=1800,aecho=0.8:0.7:400:0.3,afade=t=in:d=3,afade=t=out:st=${seconds - 4}:d=4[out]`,
    "-map", "[out]", "-c:a", "libmp3lame", "-b:a", "160k", out,
  ]);
}

export async function generateMusic(input: {
  block: string;
  projectId?: string | null;
  agentId?: string | null;
  sourceMessageId?: string | null;
  /** false: HF olmazsa yedek ambiyans üretme, hatayı döndür */
  allowFallback?: boolean;
}): Promise<MediaMeta & { fallbackReason?: string }> {
  const { prompt, lyrics, seconds } = parseMusicBlock(input.block);
  if (!prompt) throw new Error("Müzik tarifi boş. Tür, enstrüman, duygu ve tempo yaz (İngilizce anahtar kelimeler en iyi sonucu verir).");
  const id = newMediaId();
  fs.mkdirSync(MEDIA_DIRS.music, { recursive: true });
  const out = path.join(MEDIA_DIRS.music, `${id}.mp3`);
  let model = "";
  let engine = "hf";
  let lastErr: Error | null = null;
  for (const s of SPACES) {
    try {
      const data = await callSpace(s.space, s.endpoint, s.params(prompt, lyrics, seconds), 420_000);
      const url = firstFileUrl(data);
      if (!url) throw new Error("boş yanıt");
      const bytes = await download(url);
      if (/\.mp3(\?|$)/i.test(url) || bytes.subarray(0, 3).toString() === "ID3") fs.writeFileSync(out, bytes);
      else {
        const raw = path.join(MEDIA_DIRS.music, `${id}.src${path.extname(new URL(url).pathname) || ".wav"}`);
        fs.writeFileSync(raw, bytes);
        await ffmpeg(["-i", raw, "-c:a", "libmp3lame", "-b:a", "192k", out]);
        fs.rmSync(raw, { force: true });
      }
      model = `${s.space} (Hugging Face)`;
      lastErr = null;
      break;
    } catch (e) {
      lastErr = friendlyHfError(e, s.label);
      console.warn("[Stüdyo OS] Müzik denemesi başarısız:", s.space, lastErr.message);
    }
  }
  let fallbackReason: string | undefined;
  if (lastErr) {
    if (input.allowFallback === false) throw lastErr;
    fallbackReason = lastErr.message;
    await localAmbient(out, seconds);
    model = "Yerel FFmpeg ambiyansı (yedek, yapay zekâ müziği değil)";
    engine = "ffmpeg";
  }
  const meta = saveMeta({
    id,
    kind: "music",
    file: `${id}.mp3`,
    title: engine === "ffmpeg" ? "Yedek ambiyans (geçici)" : `Müzik — ${prompt.slice(0, 60)}`,
    prompt: `${prompt}${lyrics !== "[instrumental]" ? `\nSözler: ${lyrics}` : ""}`,
    engine,
    model,
    projectId: input.projectId ?? null,
    agentId: input.agentId ?? null,
    sourceMessageId: input.sourceMessageId ?? null,
    durationSec: Math.round((await durationOf(out)) * 10) / 10,
    createdAt: new Date().toISOString(),
  });
  return { ...meta, fallbackReason };
}
