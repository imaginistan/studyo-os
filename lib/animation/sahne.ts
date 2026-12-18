/**
 * Kod Sahnesi: kodla animasyon.
 *
 * Ajan (varsayılan @storyboard_animator) sahneyi serbest kod olarak değil, bildirimsel bir JSON betik olarak yazar:
 * katmanlar, anahtar kareler ve hazır efektler (ışık konisi, toz, yağmur, mürekkep, iz, gren, vinyet).
 * Betik çalıştırılmaz, yalnızca okunur; bu yüzden güvenlidir, elle düzenlenebilir ve Zevk Motoru'na
 * chosen/rejected olarak işlenebilir. Her kare bu dosyada SVG'ye çevrilir; render.ts onu resvg ile
 * (tarayıcısız, CPU) resme, FFmpeg ile .mp4'e çevirir.
 *
 * Koordinatlar tasarım tuvalindedir: 16:9 → 1280×720, 9:16 → 720×1280. Çıkış çözünürlüğü ayrıca ölçeklenir.
 * Örnek: lib/animation/ornekler/kanin-izinde-acilis.json
 */
import { z } from "zod";

/* ---------------- şema ---------------- */

const EASES = ["linear", "in", "out", "inOut", "sine", "step", "outBack"] as const;
type Ease = (typeof EASES)[number];

/** Sabit sayı ya da anahtar kareler: [[saniye, değer, yumuşatma?], ...] */
const Anim = z.union([z.number(), z.array(z.tuple([z.number(), z.number()]).or(z.tuple([z.number(), z.number(), z.enum(EASES)]))).min(1).max(64)]);
type AnimT = z.infer<typeof Anim>;

/** SVG özniteliğine giden renk: yalnızca güvenli biçimler (tırnak, köşeli ayraç kaçamaz). */
const Color = z.string().max(40).regex(/^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]{3,20}|none)$/, "renk #hex, rgb(...) ya da ad olmalı");

const Base = {
  id: z.string().max(40).optional(),
  /** Görünmeye başladığı ve bittiği saniye */
  start: z.number().min(0).default(0),
  end: z.number().min(0).optional(),
  fadeIn: z.number().min(0).max(10).default(0),
  fadeOut: z.number().min(0).max(10).default(0),
  /** Kamera paralaksı: 0 ekrana yapışık (yazı, gren), 1 dünya, <1 uzak, >1 yakın plan */
  depth: z.number().min(0).max(3).default(1),
  x: Anim.default(0),
  y: Anim.default(0),
  scale: Anim.default(1),
  rotate: Anim.default(0),
  opacity: Anim.default(1),
  /** Gauss bulanıklığı (px). Pahalıdır, az kullan. */
  blur: Anim.optional(),
  blend: z.enum(["normal", "multiply", "screen", "overlay", "soft-light", "color-dodge", "darken", "lighten"]).optional(),
};

const Fill = { fill: Color.optional(), stroke: Color.optional(), strokeWidth: z.number().min(0).max(200).optional() };

const Rect = z.object({ type: z.literal("rect"), w: Anim, h: Anim, rx: z.number().min(0).default(0), ...Fill, ...Base });
const Circle = z.object({ type: z.literal("circle"), r: Anim, ...Fill, ...Base });
const PathL = z.object({
  type: z.literal("path"),
  d: z.string().max(20_000).regex(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\-+eE\s]+$/, "yalnızca SVG yol komutları"),
  /** 0→1: çizgi baştan sona çizilir (pathLength ile) */
  draw: Anim.optional(),
  ...Fill,
  ...Base,
});
const Text = z.object({
  type: z.literal("text"),
  text: z.string().min(1).max(400),
  font: z.enum(["serif", "sans", "hand", "mono"]).default("serif"),
  size: z.number().min(6).max(400).default(48),
  weight: z.number().min(100).max(900).default(400),
  italic: z.boolean().default(false),
  anchor: z.enum(["start", "middle", "end"]).default("middle"),
  letterSpacing: Anim.default(0),
  /** 0→1: harf harf yazılır */
  typewriter: Anim.optional(),
  ...Fill,
  ...Base,
});
const Image = z.object({
  type: z.literal("image"),
  /** Eserler'deki görselin kimliği ya da betik dosyasına göreli yol (yalnızca komut satırında) */
  src: z.string().min(1).max(300),
  w: z.number().min(1).max(8000),
  h: z.number().min(1).max(8000),
  ...Base,
});

const Dust = z.object({
  type: z.literal("dust"),
  count: z.number().int().min(1).max(600).default(120),
  area: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  color: Color.default("#f3e3c0"),
  size: z.tuple([z.number().min(0.2), z.number().max(40)]).default([0.8, 2.6]),
  drift: z.tuple([z.number(), z.number()]).default([6, -4]),
  twinkle: z.number().min(0).max(1).default(0.5),
  seed: z.number().int().default(7),
  ...Base,
});
const Rain = z.object({
  type: z.literal("rain"),
  count: z.number().int().min(1).max(800).default(220),
  angle: z.number().min(-60).max(60).default(12),
  speed: z.number().min(50).max(5000).default(1400),
  length: z.number().min(2).max(200).default(28),
  color: Color.default("#c9d4df"),
  width: z.number().min(0.3).max(8).default(1.1),
  seed: z.number().int().default(3),
  ...Base,
});
const LightCone = z.object({
  type: z.literal("lightCone"),
  /** Tepe noktası (ışık kaynağı) ve ışığın düştüğü merkez */
  from: z.tuple([z.number(), z.number()]),
  to: z.tuple([z.number(), z.number()]),
  /** Düştüğü yerdeki yarı genişlik */
  spread: z.number().min(1).max(3000).default(260),
  color: Color.default("#ffd9a0"),
  intensity: Anim.default(0.35),
  /** 0-1 arası titreme (gaz lambası, ampul) */
  flicker: z.number().min(0).max(1).default(0),
  seed: z.number().int().default(11),
  ...Base,
});
const Ink = z.object({
  type: z.literal("ink"),
  radius: Anim,
  /** 0 düzgün daire, 1 çok yırtık kenar */
  rough: z.number().min(0).max(1).default(0.35),
  color: Color.default("#7a0f12"),
  /** Kenarın zamanla dalgalanma hızı */
  wobble: z.number().min(0).max(5).default(0.4),
  seed: z.number().int().default(5),
  ...Base,
});
const Trail = z.object({
  type: z.literal("trail"),
  /** İzin geçtiği noktalar; yumuşak eğriyle birleştirilir */
  points: z.array(z.tuple([z.number(), z.number()])).min(2).max(200),
  width: z.number().min(0.3).max(120).default(5),
  color: Color.default("#8e1014"),
  /** 0→1: izin ne kadarı çizildi */
  draw: Anim.default(1),
  /** Yol boyunca damlalar */
  drops: z.number().int().min(0).max(300).default(0),
  /** Çizginin titrekliği (el çizimi hissi, px) */
  jitter: z.number().min(0).max(20).default(0),
  seed: z.number().int().default(9),
  ...Base,
});
const Grain = z.object({ type: z.literal("grain"), amount: z.number().min(0).max(1).default(0.12), seed: z.number().int().default(1), ...Base });
const Vignette = z.object({ type: z.literal("vignette"), strength: Anim.default(0.6), color: Color.default("#000000"), ...Base });

type LayerIn =
  | z.input<typeof Rect>
  | z.input<typeof Circle>
  | z.input<typeof PathL>
  | z.input<typeof Text>
  | z.input<typeof Image>
  | z.input<typeof Dust>
  | z.input<typeof Rain>
  | z.input<typeof LightCone>
  | z.input<typeof Ink>
  | z.input<typeof Trail>
  | z.input<typeof Grain>
  | z.input<typeof Vignette>
  | (z.input<z.ZodObject<typeof Base>> & { type: "group"; children: LayerIn[] });

const Leaf = z.discriminatedUnion("type", [Rect, Circle, PathL, Text, Image, Dust, Rain, LightCone, Ink, Trail, Grain, Vignette]);
const Group: z.ZodType<GroupT, LayerIn> = z.lazy(() => z.object({ type: z.literal("group"), children: z.array(Layer).max(120), ...Base })) as never;
const Layer: z.ZodType<LayerT, LayerIn> = z.lazy(() => z.union([Leaf, Group])) as never;

type LeafT = z.infer<typeof Leaf>;
type GroupT = z.infer<z.ZodObject<typeof Base>> & { type: "group"; children: LayerT[] };
export type LayerT = LeafT | GroupT;

export const SceneSchema = z.object({
  title: z.string().min(1).max(80),
  durSec: z.number().min(0.5).max(120),
  fps: z.number().int().min(8).max(60).default(24),
  aspect: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  background: Color.default("#12100e"),
  /** Bütün sahneye baştan ve sondan siyah geçiş (sn) */
  fadeIn: z.number().min(0).max(10).default(0),
  fadeOut: z.number().min(0).max(10).default(0),
  camera: z
    .object({ x: Anim.default(0), y: Anim.default(0), zoom: Anim.default(1), rotate: Anim.default(0), shake: Anim.default(0) })
    .default({ x: 0, y: 0, zoom: 1, rotate: 0, shake: 0 }),
  layers: z.array(Layer).min(1).max(200),
  /** İsteğe bağlı, FFmpeg ile üretilen sade ses: zemin gürültüsü ve kalp atışı */
  sound: z
    .object({
      bed: z.enum(["none", "brown", "pink", "white"]).default("none"),
      bedLevel: z.number().min(0).max(1).default(0.18),
      heartbeat: z.number().min(30).max(180).optional(),
      heartbeatFrom: z.number().min(0).default(0),
    })
    .optional(),
  /** Sahnenin yaratıcı notu (hangi kısıt, hangi itiraz); render edilmez, Zevk Motoru için saklanır */
  note: z.string().max(1200).optional(),
});
export type Scene = z.infer<typeof SceneSchema>;
export type SceneInput = z.input<typeof SceneSchema>;

export function canvasSize(aspect: Scene["aspect"]): { W: number; H: number } {
  return aspect === "9:16" ? { W: 720, H: 1280 } : aspect === "1:1" ? { W: 1080, H: 1080 } : { W: 1280, H: 720 };
}

/** Ajan mesajındaki ```sahne bloklarını bulur: JSON betik (yedek motor) ya da HTML sahne (Sinema motoru). */
export function extractSceneBlocks(text: string): string[] {
  return [...text.matchAll(/```\s*(?:sahne|scene)\s*\n([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter((b) => b.startsWith("{") || b.startsWith("<")).slice(0, 3);
}

/** JSON metnini doğrular; hata Türkçe ve kısa döner. */
export function parseScene(json: string | unknown): Scene {
  let raw: unknown = json;
  if (typeof json === "string") {
    try {
      raw = JSON.parse(json);
    } catch (e) {
      throw new Error(`Sahne betiği geçerli JSON değil: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  const r = SceneSchema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "kök"}: ${i.message}`);
    throw new Error(`Sahne betiğinde hata: ${first.join(" · ")}`);
  }
  return r.data;
}

/* ---------------- zaman ve rastgelelik ---------------- */

function ease(name: Ease | undefined, p: number): number {
  switch (name) {
    case "in":
      return p * p * p;
    case "out":
      return 1 - Math.pow(1 - p, 3);
    case "inOut":
      return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    case "sine":
      return 0.5 - Math.cos(Math.PI * p) / 2;
    case "step":
      return p < 1 ? 0 : 1;
    case "outBack": {
      const c = 1.70158;
      return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
    }
    default:
      return p;
  }
}

export function valueAt(a: AnimT | undefined, t: number, fallback = 0): number {
  if (a === undefined) return fallback;
  if (typeof a === "number") return a;
  if (t <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++) {
    const [t1, v1, e] = a[i] as [number, number, Ease?];
    const [t0, v0] = a[i - 1];
    if (t <= t1) {
      const p = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * ease(e, p);
    }
  }
  return a[a.length - 1][1];
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Yumuşak 1B gürültü (0..1), periyodik değil */
function noise1(seed: number, x: number): number {
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/* ---------------- SVG yolu uzunluğu ---------------- */

const lengthCache = new Map<string, number>();

/** SVG yol verisinin yaklaşık uzunluğu (eğriler örneklenir). resvg pathLength'i desteklemediği için "çizilme" bununla yapılır. */
export function pathLength(d: string): number {
  const hit = lengthCache.get(d);
  if (hit !== undefined) return hit;
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cx = 0; // son kontrol noktası (S/T yansıması)
  let cy = 0;
  let len = 0;
  const num = () => Number(tokens[i++]);
  const seg = (pts: (t: number) => [number, number]) => {
    let [px, py] = pts(0);
    for (let k = 1; k <= 24; k++) {
      const [qx, qy] = pts(k / 24);
      len += Math.hypot(qx - px, qy - py);
      px = qx;
      py = qy;
    }
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    if (C === "Z") {
      len += Math.hypot(sx - x, sy - y);
      x = sx;
      y = sy;
      cx = x;
      cy = y;
      continue;
    }
    if (i >= tokens.length) break;
    if (C === "M") {
      x = ox + num();
      y = oy + num();
      sx = x;
      sy = y;
      cx = x;
      cy = y;
      cmd = rel ? "l" : "L";
    } else if (C === "L" || C === "T") {
      const nx = ox + num();
      const ny = oy + num();
      len += Math.hypot(nx - x, ny - y);
      x = nx;
      y = ny;
      cx = x;
      cy = y;
    } else if (C === "H") {
      const nx = ox + num();
      len += Math.abs(nx - x);
      x = nx;
      cx = x;
    } else if (C === "V") {
      const ny = oy + num();
      len += Math.abs(ny - y);
      y = ny;
      cy = y;
    } else if (C === "C" || C === "S") {
      const x0 = x;
      const y0 = y;
      let x1: number;
      let y1: number;
      if (C === "C") {
        x1 = ox + num();
        y1 = oy + num();
      } else {
        x1 = 2 * x - cx;
        y1 = 2 * y - cy;
      }
      const x2 = ox + num();
      const y2 = oy + num();
      const x3 = ox + num();
      const y3 = oy + num();
      seg((t) => {
        const u = 1 - t;
        return [u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3];
      });
      cx = x2;
      cy = y2;
      x = x3;
      y = y3;
    } else if (C === "Q") {
      const x0 = x;
      const y0 = y;
      const x1 = ox + num();
      const y1 = oy + num();
      const x2 = ox + num();
      const y2 = oy + num();
      seg((t) => {
        const u = 1 - t;
        return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2];
      });
      cx = x1;
      cy = y1;
      x = x2;
      y = y2;
    } else if (C === "A") {
      // yay: kiriş uzunluğunun yarım daireye yakın tahmini
      const rx = num();
      const ry = num();
      i += 3;
      const nx = ox + num();
      const ny = oy + num();
      const chord = Math.hypot(nx - x, ny - y);
      len += Math.max(chord, Math.min(chord * 1.5708, Math.PI * Math.max(rx, ry)));
      x = nx;
      y = ny;
      cx = x;
      cy = y;
    } else i++;
  }
  if (lengthCache.size > 500) lengthCache.clear();
  lengthCache.set(d, len);
  return len;
}

/* ---------------- SVG üretimi ---------------- */

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const FONT_FAMILY: Record<"serif" | "sans" | "hand" | "mono", string> = {
  serif: "Fraunces, DejaVu Serif, Georgia, serif",
  sans: "Space Grotesk, DejaVu Sans, Arial, sans-serif",
  hand: "Caveat, DejaVu Sans, cursive",
  mono: "DejaVu Sans Mono, monospace",
};

export interface RenderCtx {
  W: number;
  H: number;
  /** Görsel kaynağını data URI'ye çevirir (render.ts sağlar; önbellekli) */
  imageHref: (src: string) => string | null;
  /** Gren dokusu için önceden üretilmiş data URI'ler */
  grain: string[];
  frame: number;
}

interface Defs {
  items: string[];
  id: number;
}

function curve(points: [number, number][], jitter: number, seed: number, samplesPer = 16): [number, number][] {
  // Catmull-Rom → yoğun örneklenmiş çoklu çizgi
  const out: [number, number][] = [];
  const P = points;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(P.length - 1, i + 2)];
    for (let s = 0; s < samplesPer; s++) {
      const t = s / samplesPer;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(P[P.length - 1]);
  if (jitter > 0) {
    for (let i = 0; i < out.length; i++) {
      const k = i / 6;
      out[i] = [out[i][0] + (noise1(seed, k) - 0.5) * 2 * jitter, out[i][1] + (noise1(seed + 17, k) - 0.5) * 2 * jitter];
    }
  }
  return out;
}

function layerAlpha(l: LayerT, t: number, end: number): number {
  if (t < l.start || t > end) return 0;
  let a = valueAt(l.opacity, t, 1);
  if (l.fadeIn > 0) a *= Math.min(1, (t - l.start) / l.fadeIn);
  if (l.fadeOut > 0) a *= Math.min(1, (end - t) / l.fadeOut);
  return Math.max(0, Math.min(1, a));
}

function leafBody(l: LeafT, t: number, ctx: RenderCtx, defs: Defs): string {
  const lt = t - l.start; // katmanın kendi saati
  const paint = (f?: string, s?: string, sw?: number) =>
    `fill="${esc(f ?? (s ? "none" : "#ffffff"))}"${s ? ` stroke="${esc(s)}" stroke-width="${n(sw ?? 2)}" stroke-linecap="round" stroke-linejoin="round"` : ""}`;
  switch (l.type) {
    case "rect": {
      const w = valueAt(l.w, t);
      const h = valueAt(l.h, t);
      return `<rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(l.rx)}" ${paint(l.fill, l.stroke, l.strokeWidth)}/>`;
    }
    case "circle":
      return `<circle r="${n(Math.max(0, valueAt(l.r, t)))}" ${paint(l.fill, l.stroke, l.strokeWidth)}/>`;
    case "path": {
      const draw = l.draw === undefined ? null : Math.max(0, Math.min(1, valueAt(l.draw, t)));
      if (draw === 0) return "";
      const len = draw === null ? 0 : pathLength(l.d);
      const dash = draw === null ? "" : ` stroke-dasharray="${n(len + 1)} ${n(len + 1)}" stroke-dashoffset="${n((len + 1) * (1 - draw))}"`;
      return `<path d="${esc(l.d)}" ${paint(l.fill, l.stroke, l.strokeWidth)}${dash}/>`;
    }
    case "text": {
      const tw = l.typewriter === undefined ? 1 : Math.max(0, Math.min(1, valueAt(l.typewriter, t)));
      const chars = [...l.text];
      const shown = chars.slice(0, Math.round(chars.length * tw)).join("");
      if (!shown) return "";
      return `<text text-anchor="${l.anchor}" font-family="${esc(FONT_FAMILY[l.font])}" font-size="${n(l.size)}" font-weight="${l.weight}"${l.italic ? ' font-style="italic"' : ""} letter-spacing="${n(valueAt(l.letterSpacing, t))}" ${paint(l.fill ?? "#f1e6d2", l.stroke, l.strokeWidth)}>${esc(shown)}</text>`;
    }
    case "image": {
      const href = ctx.imageHref(l.src);
      if (!href) return "";
      return `<image href="${href}" x="${n(-l.w / 2)}" y="${n(-l.h / 2)}" width="${n(l.w)}" height="${n(l.h)}" preserveAspectRatio="xMidYMid slice"/>`;
    }
    case "dust": {
      const r = rng(l.seed);
      const [ax, ay, aw, ah] = l.area ?? [0, 0, ctx.W, ctx.H];
      let s = "";
      for (let i = 0; i < l.count; i++) {
        const x0 = r() * aw;
        const y0 = r() * ah;
        const sp = 0.5 + r();
        const size = l.size[0] + r() * (l.size[1] - l.size[0]);
        const ph = r() * 100;
        const x = ax + ((((x0 + l.drift[0] * sp * lt + Math.sin(lt * 0.7 + ph) * 6) % aw) + aw) % aw);
        const y = ay + ((((y0 + l.drift[1] * sp * lt + Math.cos(lt * 0.5 + ph) * 5) % ah) + ah) % ah);
        const tw = 1 - l.twinkle + l.twinkle * noise1(i + l.seed, lt * 1.3 + ph);
        s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size)}" fill-opacity="${n(tw)}"/>`;
      }
      return `<g fill="${esc(l.color)}">${s}</g>`;
    }
    case "rain": {
      const r = rng(l.seed);
      const rad = (l.angle * Math.PI) / 180;
      const dx = Math.sin(rad);
      const dy = Math.cos(rad);
      const span = ctx.H + l.length * 2;
      let s = "";
      for (let i = 0; i < l.count; i++) {
        const x0 = r() * (ctx.W + ctx.H * Math.abs(dx)) - (dx > 0 ? ctx.H * dx : 0);
        const y0 = r() * span;
        const sp = l.speed * (0.7 + r() * 0.6);
        const d = (y0 + sp * lt) % span;
        const x = x0 + dx * d;
        const y = d - l.length;
        s += `<line x1="${n(x)}" y1="${n(y)}" x2="${n(x + dx * l.length)}" y2="${n(y + dy * l.length)}" stroke-opacity="${n(0.35 + r() * 0.5)}"/>`;
      }
      return `<g stroke="${esc(l.color)}" stroke-width="${n(l.width)}" stroke-linecap="round">${s}</g>`;
    }
    case "lightCone": {
      const [fx, fy] = l.from;
      const [tx, ty] = l.to;
      const len = Math.hypot(tx - fx, ty - fy) || 1;
      const px = -(ty - fy) / len;
      const py = (tx - fx) / len;
      const fl = l.flicker > 0 ? 1 - l.flicker * (0.5 * noise1(l.seed, lt * 9) + 0.5 * noise1(l.seed + 3, lt * 23)) : 1;
      const k = valueAt(l.intensity, t) * fl;
      const id = `lc${defs.id++}`;
      defs.items.push(
        `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(fx)}" y1="${n(fy)}" x2="${n(tx + (tx - fx) * 0.15)}" y2="${n(ty + (ty - fy) * 0.15)}"><stop offset="0" stop-color="${esc(l.color)}" stop-opacity="${n(Math.min(1, k * 1.6))}"/><stop offset="0.75" stop-color="${esc(l.color)}" stop-opacity="${n(k * 0.55)}"/><stop offset="1" stop-color="${esc(l.color)}" stop-opacity="0"/></linearGradient>`,
        `<radialGradient id="${id}p" cx="${n(tx)}" cy="${n(ty)}" r="${n(l.spread)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${esc(l.color)}" stop-opacity="${n(k * 0.7)}"/><stop offset="1" stop-color="${esc(l.color)}" stop-opacity="0"/></radialGradient>`,
      );
      const s = l.spread;
      const ex = tx + (tx - fx) * 0.15;
      const ey = ty + (ty - fy) * 0.15;
      return `<polygon points="${n(fx - px * 6)},${n(fy - py * 6)} ${n(fx + px * 6)},${n(fy + py * 6)} ${n(ex + px * s)},${n(ey + py * s)} ${n(ex - px * s)},${n(ey - py * s)}" fill="url(#${id})"/><ellipse cx="${n(tx)}" cy="${n(ty)}" rx="${n(s)}" ry="${n(s * 0.38)}" fill="url(#${id}p)"/>`;
    }
    case "ink": {
      const R = Math.max(0, valueAt(l.radius, t));
      if (R <= 0.1) return "";
      const N = 72;
      let d = "";
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        // kapalı eğri için açıya bağlı gürültü (çember üstünde iki ölçek)
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const w = lt * l.wobble;
        const g = noise1(l.seed, 3 + ca * 2.2 + sa * 1.3 + w) * 0.65 + noise1(l.seed + 7, 9 + ca * 6.1 - sa * 4.7 + w * 1.7) * 0.35;
        const rr = R * (1 - l.rough * 0.45 + l.rough * 0.9 * g);
        d += `${i ? "L" : "M"}${n(ca * rr)},${n(sa * rr)}`;
      }
      return `<path d="${d}Z" fill="${esc(l.color)}"/>`;
    }
    case "trail": {
      const pts = curve(l.points as [number, number][], l.jitter, l.seed);
      const draw = Math.max(0, Math.min(1, valueAt(l.draw, t)));
      if (draw <= 0) return "";
      // yol uzunluğu boyunca kes
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1] || 1;
      const head = total * draw;
      const part: [number, number][] = [];
      for (let i = 0; i < pts.length; i++) {
        if (cum[i] <= head) part.push(pts[i]);
        else {
          const k = (head - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
          part.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]);
          break;
        }
      }
      let s = part.length > 1 ? `<polyline points="${part.map((p) => `${n(p[0])},${n(p[1])}`).join(" ")}" fill="none" stroke="${esc(l.color)}" stroke-width="${n(l.width)}" stroke-linecap="round" stroke-linejoin="round"/>` : "";
      if (l.drops > 0) {
        const r = rng(l.seed + 101);
        let ds = "";
        for (let i = 0; i < l.drops; i++) {
          const at = r() * total;
          const off = (r() - 0.5) * l.width * 6;
          const size = l.width * (0.25 + r() * 0.6);
          if (at > head) continue;
          let j = cum.findIndex((c) => c >= at);
          if (j < 1) j = 1;
          const [x0, y0] = pts[j - 1];
          const [x1, y1] = pts[j];
          const L = Math.hypot(x1 - x0, y1 - y0) || 1;
          const grow = Math.min(1, (head - at) / (l.width * 8));
          ds += `<circle cx="${n(x0 + (-(y1 - y0) / L) * off)}" cy="${n(y0 + ((x1 - x0) / L) * off)}" r="${n(size * grow)}"/>`;
        }
        s += `<g fill="${esc(l.color)}">${ds}</g>`;
      }
      return s;
    }
    case "grain": {
      if (!ctx.grain.length) return "";
      const href = ctx.grain[(ctx.frame + l.seed) % ctx.grain.length];
      return `<image href="${href}" x="0" y="0" width="${ctx.W}" height="${ctx.H}" preserveAspectRatio="none" opacity="${n(l.amount)}" style="mix-blend-mode:overlay"/>`;
    }
    case "vignette": {
      const id = `vg${defs.id++}`;
      const k = Math.max(0, Math.min(1, valueAt(l.strength, t)));
      defs.items.push(
        `<radialGradient id="${id}" cx="${ctx.W / 2}" cy="${ctx.H / 2}" r="${n(Math.hypot(ctx.W, ctx.H) / 2)}" gradientUnits="userSpaceOnUse"><stop offset="0.45" stop-color="${esc(l.color)}" stop-opacity="0"/><stop offset="1" stop-color="${esc(l.color)}" stop-opacity="${n(k)}"/></radialGradient>`,
      );
      return `<rect x="0" y="0" width="${ctx.W}" height="${ctx.H}" fill="url(#${id})"/>`;
    }
  }
}

function layerSvg(l: LayerT, t: number, end: number, ctx: RenderCtx, defs: Defs, cam: string | null): string {
  const a = layerAlpha(l, t, end);
  if (a <= 0.001) return "";
  const x = valueAt(l.x, t);
  const y = valueAt(l.y, t);
  const s = valueAt(l.scale, t, 1);
  const r = valueAt(l.rotate, t);
  const tf = `${x || y ? `translate(${n(x)} ${n(y)})` : ""}${r ? ` rotate(${n(r)})` : ""}${s !== 1 ? ` scale(${n(s)})` : ""}`.trim();
  const body = l.type === "group" ? l.children.map((c) => layerSvg(c, t, c.end ?? end, ctx, defs, null)).join("") : leafBody(l, t, ctx, defs);
  if (!body) return "";
  let filter = "";
  const b = l.blur === undefined ? 0 : valueAt(l.blur, t);
  if (b > 0.05) {
    const id = `bl${defs.id++}`;
    defs.items.push(`<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${n(b)}"/></filter>`);
    filter = ` filter="url(#${id})"`;
  }
  const style = l.blend && l.blend !== "normal" ? ` style="mix-blend-mode:${l.blend}"` : "";
  const inner = `<g${tf ? ` transform="${tf}"` : ""}${a < 1 ? ` opacity="${n(a)}"` : ""}${filter}${style}>${body}</g>`;
  return cam ? `<g transform="${cam}">${inner}</g>` : inner;
}

/** Bir anın tam SVG karesi. */
export function frameSvg(scene: Scene, t: number, ctx: RenderCtx): string {
  const { W, H } = ctx;
  const defs: Defs = { items: [], id: 0 };
  const c = scene.camera;
  const cx = valueAt(c.x, t);
  const cy = valueAt(c.y, t);
  const zoom = valueAt(c.zoom, t, 1);
  const rot = valueAt(c.rotate, t);
  const shake = valueAt(c.shake, t);
  const sx = shake ? (noise1(91, t * 14) - 0.5) * 2 * shake : 0;
  const sy = shake ? (noise1(37, t * 14) - 0.5) * 2 * shake : 0;
  const camFor = (depth: number): string | null => {
    if (depth === 0) return null;
    const z = 1 + (zoom - 1) * depth;
    const px = (cx + sx) * depth;
    const py = (cy + sy) * depth;
    if (z === 1 && !rot && !px && !py) return null;
    return `translate(${n(W / 2)} ${n(H / 2)}) scale(${n(z)}) rotate(${n(rot * depth)}) translate(${n(-W / 2 - px)} ${n(-H / 2 - py)})`;
  };
  const body = scene.layers.map((l) => layerSvg(l, t, l.end ?? scene.durSec, ctx, defs, camFor(l.depth))).join("");
  let fade = 1;
  if (scene.fadeIn > 0) fade = Math.min(fade, t / scene.fadeIn);
  if (scene.fadeOut > 0) fade = Math.min(fade, (scene.durSec - t) / scene.fadeOut);
  fade = Math.max(0, Math.min(1, fade));
  const black = fade < 1 ? `<rect x="0" y="0" width="${W}" height="${H}" fill="#000" opacity="${n(1 - fade)}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.items.join("")}</defs><rect x="0" y="0" width="${W}" height="${H}" fill="${esc(scene.background)}"/>${body}${black}</svg>`;
}

/** Görsel kaynağı kullanan katmanlar (önbellek için) */
export function imageSources(layers: LayerT[]): string[] {
  const out: string[] = [];
  for (const l of layers) {
    if (l.type === "image") out.push(l.src);
    else if (l.type === "group") out.push(...imageSources(l.children));
  }
  return out;
}

export function usesGrain(layers: LayerT[]): boolean {
  return layers.some((l) => l.type === "grain" || (l.type === "group" && usesGrain(l.children)));
}
