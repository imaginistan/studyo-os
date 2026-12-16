/**
 * "HAYAL GÜCÜ İKTİDARA" için dadaist duvar çalışmaları (tuvalde çizilir; görsel dosyası yok).
 *   1 · Fidye mektubu kolajı  — her harf başka bir dergiden kesilmiş
 *   2 · Ses şiiri afişi       — patlayan tipografi, merdiven heceler, kırmızı çubuklar
 *   3 · Megafon haykırışı     — şablon megafondan büyüyerek fışkıran kelimeler
 *   4 · Yırtık afiş katmanları — üst üste yapıştırılmış yırtık kâğıtlar, sprey müdahale
 */
type G = CanvasRenderingContext2D;

const SERIF = '"Fraunces Variable", Georgia, "DejaVu Serif", serif';
const SANS = '"Source Sans 3 Variable", "Arial Black", "DejaVu Sans", sans-serif';
const HAND = '"Caveat Variable", "Segoe Print", cursive';
const MONO = '"Courier New", "DejaVu Sans Mono", monospace';
const RED = "#c8322a";
const RED_D = "#8a1f19";
const INK = "#16110e";
const CREAM = "#f3e6c8";
const NEWS = "#d9d2c3";
const OCHRE = "#e0a23a";

export const DADA_FONTS = [SERIF, SANS, HAND];

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

/** Yırtık kenarlı dörtgen yolu */
function torn(g: G, x: number, y: number, w: number, h: number, r: () => number, jag = 0.03) {
  const pts: [number, number][] = [];
  const step = Math.max(6, Math.min(w, h) * 0.08);
  const j = Math.min(w, h) * jag + 2;
  for (let t = 0; t < w; t += step) pts.push([x + t, y + (r() - 0.5) * j]);
  for (let t = 0; t < h; t += step) pts.push([x + w + (r() - 0.5) * j, y + t]);
  for (let t = w; t > 0; t -= step) pts.push([x + t, y + h + (r() - 0.5) * j]);
  for (let t = h; t > 0; t -= step) pts.push([x + (r() - 0.5) * j, y + t]);
  g.beginPath();
  pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
  g.closePath();
}

function newsprint(g: G, x: number, y: number, w: number, h: number, r: () => number) {
  // gazete dokusu: soluk sütun çizgileri
  g.save();
  g.clip();
  g.fillStyle = "rgba(40,30,20,0.16)";
  const lh = Math.max(4, h * 0.07);
  for (let yy = y + lh; yy < y + h; yy += lh)
    for (let xx = x + 4; xx < x + w; xx += w / 3) g.fillRect(xx, yy, w / 3 - 10 - r() * 20, lh * 0.35);
  g.restore();
}

function tape(g: G, x: number, y: number, w: number, rot: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = "rgba(236,226,196,0.78)";
  g.fillRect(-w / 2, -w * 0.16, w, w * 0.32);
  g.restore();
}

function drips(g: G, x0: number, x1: number, y: number, n: number, len: number, color: string, r: () => number) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0);
    const l = len * (0.3 + r());
    const w = 2 + r() * 3.5;
    g.fillRect(x, y, w, l);
    g.beginPath();
    g.arc(x + w / 2, y + l, w * 0.9, 0, Math.PI * 2);
    g.fill();
  }
}

function splatter(g: G, cx: number, cy: number, rad: number, n: number, color: string, r: () => number) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = rad * Math.sqrt(r());
    g.beginPath();
    g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + r() * rad * 0.04, 0, Math.PI * 2);
    g.fill();
  }
}

function sprayGlow(g: G, fn: () => void, color: string, blur: number) {
  g.save();
  g.shadowColor = color;
  g.shadowBlur = blur;
  fn();
  g.restore();
}

/* ============ 1 · Fidye mektubu kolajı ============ */
function ransom(g: G, W: number, H: number, text: string) {
  const r = rng(7);
  const lines = [text.split(" ").slice(0, 2).join(" "), `${text.split(" ").slice(2).join(" ")}!`];
  const fonts = [
    (s: number) => `900 ${s}px ${SANS}`,
    (s: number) => `800 ${s}px ${SERIF}`,
    (s: number) => `italic 700 ${s}px ${SERIF}`,
    (s: number) => `700 ${s}px ${HAND}`,
    (s: number) => `700 ${s}px ${MONO}`,
    (s: number) => `300 ${s}px ${SERIF}`,
  ];
  const chips = [
    { bg: CREAM, fg: INK },
    { bg: INK, fg: CREAM },
    { bg: RED, fg: CREAM },
    { bg: NEWS, fg: INK },
    { bg: OCHRE, fg: INK },
    { bg: "#f7f1e3", fg: RED },
  ];
  const base = H * 0.4;
  g.textBaseline = "middle";
  g.textAlign = "center";
  lines.forEach((line, li) => {
    const letters = [...line];
    const sizes = letters.map(() => base * (0.78 + r() * 0.5));
    const widths = letters.map((ch, i) => (ch === " " ? base * 0.32 : sizes[i] * 0.78));
    const total = widths.reduce((a, b) => a + b, 0);
    let x = W / 2 - total / 2 + (li ? W * 0.05 : -W * 0.04);
    const y = H * (li ? 0.72 : 0.27);
    letters.forEach((ch, i) => {
      const w = widths[i];
      if (ch === " ") {
        x += w;
        return;
      }
      const s = sizes[i];
      const c = ch === "!" ? { bg: RED, fg: CREAM } : chips[Math.floor(r() * chips.length)];
      const f = fonts[Math.floor(r() * fonts.length)](s);
      g.save();
      g.translate(x + w / 2, y + (r() - 0.5) * base * 0.22);
      g.rotate((r() - 0.5) * 0.42);
      const cw = w * (0.92 + r() * 0.15);
      const ch2 = s * (0.98 + r() * 0.2);
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = 8;
      g.shadowOffsetY = 4;
      g.fillStyle = c.bg;
      torn(g, -cw / 2, -ch2 / 2, cw, ch2, r, 0.05);
      g.fill();
      g.shadowColor = "transparent";
      if (c.bg === NEWS || c.bg === CREAM) newsprint(g, -cw / 2, -ch2 / 2, cw, ch2, r);
      g.fillStyle = c.fg;
      g.font = f;
      g.fillText(ch, 0, s * 0.04);
      g.restore();
      if (r() < 0.18) tape(g, x + w / 2, y - s * 0.5, s * 0.55, (r() - 0.5) * 0.8);
      x += w;
    });
  });
}

/* ============ 2 · Ses şiiri afişi ============ */
function soundPoem(g: G, W: number, H: number) {
  const r = rng(19);
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  // kırmızı çubuklar ve hedef
  g.fillStyle = RED;
  g.save();
  g.translate(W * 0.03, H * 0.2);
  g.rotate(-0.06);
  g.fillRect(0, 0, W * 0.45, H * 0.07);
  g.restore();
  g.save();
  g.translate(W * 0.5, H * 0.9);
  g.rotate(0.03);
  g.fillRect(0, 0, W * 0.46, H * 0.05);
  g.restore();
  g.strokeStyle = RED;
  g.lineWidth = H * 0.025;
  g.beginPath();
  g.arc(W * 0.93, H * 0.32, H * 0.2, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = INK;
  g.beginPath();
  g.arc(W * 0.93, H * 0.32, H * 0.08, 0, Math.PI * 2);
  g.fill();
  // HAYAL: dev, siyah, kırmızı kontur, yatayda gerilmiş
  g.save();
  g.translate(W * 0.02, H * 0.8);
  g.font = `900 ${H * 0.6}px ${SANS}`;
  g.scale(Math.min(1.1, (W * 0.35) / g.measureText("HAYAL").width), 1);
  g.lineWidth = H * 0.03;
  g.strokeStyle = RED;
  g.strokeText("HAYAL", 0, 0);
  g.fillStyle = INK;
  g.fillText("HAYAL", 0, 0);
  g.restore();
  // gücü: küçük, eğik, italik serif, krem
  g.save();
  g.translate(W * 0.3, H * 0.27);
  g.rotate(-0.28);
  g.font = `italic 600 ${H * 0.26}px ${SERIF}`;
  g.fillStyle = CREAM;
  g.fillText("gücü", 0, 0);
  g.restore();
  // İK-Tİ-DA-RA merdiveni, büyüyerek (sağ kenara sığacak şekilde ölçeklenir)
  const syl = ["İK", "Tİ", "DA", "RA"];
  const fontOf = (i: number, size: number) => `${i % 2 ? "800" : "900"} ${size}px ${i % 2 ? SERIF : SANS}`;
  const raw = syl.map((_, i) => H * (0.36 + i * 0.15));
  const gap = H * 0.07;
  const widthAt = (k: number) =>
    syl.reduce((a, t, i) => {
      g.font = fontOf(i, raw[i] * k);
      return a + g.measureText(t).width;
    }, 0) + gap * 3;
  const bang = H * 0.38;
  const k = Math.min(1, (W * 0.96 - W * 0.385 - bang) / widthAt(1));
  let x = W * 0.385;
  syl.forEach((t, i) => {
    const size = raw[i] * k;
    const y = H * (0.46 + i * 0.13);
    g.save();
    g.translate(x, y);
    g.rotate((i % 2 ? 1 : -1) * 0.05);
    g.font = fontOf(i, size);
    g.fillStyle = i === 3 ? RED : i === 1 ? CREAM : INK;
    if (i !== 1) {
      g.lineWidth = size * 0.05;
      g.strokeStyle = i === 3 ? INK : CREAM;
      g.strokeText(t, 0, 0);
    }
    g.fillText(t, 0, 0);
    const w = g.measureText(t).width;
    g.restore();
    x += w + H * 0.02;
    if (i < 3) {
      g.fillStyle = RED;
      g.fillRect(x, y - size * 0.32, H * 0.06, H * 0.025);
      x += gap - H * 0.02;
    }
  });
  // ünlemler
  g.font = `900 ${H * 0.95}px ${SANS}`;
  g.fillStyle = RED;
  g.save();
  g.translate(x + H * 0.03, H * 0.95);
  g.rotate(0.12);
  g.fillText("!!", 0, 0);
  g.restore();
  // daktilo parçaları
  g.font = `700 ${H * 0.07}px ${MONO}`;
  g.fillStyle = CREAM;
  [
    ["— da · da · da —", 0.06, 0.13],
    ["ses! ses! ses!", 0.6, 0.12],
    ["№ 68 / bildiri", 0.82, 0.68],
  ].forEach(([t, px, py]) => {
    g.save();
    g.translate(W * (px as number), H * (py as number));
    g.rotate((r() - 0.5) * 0.2);
    g.fillText(t as string, 0, 0);
    g.restore();
  });
  // ok
  g.strokeStyle = CREAM;
  g.lineWidth = H * 0.018;
  g.beginPath();
  g.moveTo(W * 0.4, H * 0.12);
  g.quadraticCurveTo(W * 0.47, H * 0.02, W * 0.52, H * 0.18);
  g.stroke();
  g.beginPath();
  g.moveTo(W * 0.52, H * 0.18);
  g.lineTo(W * 0.505, H * 0.1);
  g.moveTo(W * 0.52, H * 0.18);
  g.lineTo(W * 0.535, H * 0.11);
  g.stroke();
}

/* ============ 3 · Megafon haykırışı ============ */
function megaphone(g: G, W: number, H: number) {
  const r = rng(31);
  const mx = W * 0.07;
  const my = H * 0.55;
  const u = H / 100;
  // şablon megafon + tutan el
  g.fillStyle = INK;
  g.beginPath();
  g.moveTo(mx - 10 * u, my - 9 * u);
  g.lineTo(mx + 26 * u, my - 30 * u);
  g.lineTo(mx + 30 * u, my - 30 * u);
  g.lineTo(mx + 30 * u, my + 30 * u);
  g.lineTo(mx + 26 * u, my + 30 * u);
  g.lineTo(mx - 10 * u, my + 9 * u);
  g.closePath();
  g.fill();
  g.fillRect(mx - 22 * u, my - 7 * u, 13 * u, 14 * u);
  g.fillRect(mx - 4 * u, my + 6 * u, 7 * u, 22 * u);
  g.beginPath();
  g.ellipse(mx - 1 * u, my + 30 * u, 8 * u, 5 * u, 0, 0, Math.PI * 2);
  g.fill();
  // yumruk/kol
  g.fillRect(mx - 40 * u, my + 24 * u, 38 * u, 9 * u);
  // ses yayları
  g.strokeStyle = RED;
  g.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    g.lineWidth = (4 + i * 1.5) * u * 0.5;
    g.beginPath();
    g.arc(mx + 30 * u, my, (42 + i * 16) * u, -0.55, 0.55);
    g.stroke();
  }
  // fışkıran kelimeler: soldan sağa büyüyerek (çakışmasın diye sırayla dizilir, alana sığdırılır)
  const words = [
    { t: "HAYAL", s: 0.5, fill: CREAM, stroke: INK, rot: -0.08 },
    { t: "GÜCÜ", s: 0.62, fill: RED, stroke: CREAM, rot: 0.03 },
    { t: "İKTİDARA!!", s: 0.78, fill: CREAM, stroke: RED_D, rot: -0.05 },
  ];
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const gapW = H * 0.06;
  const measure = (k: number) =>
    words.reduce((a, w) => {
      g.font = `900 ${H * w.s * k}px ${SANS}`;
      return a + g.measureText(w.t).width;
    }, 0) + gapW * 2;
  const x0 = W * 0.165;
  const k = Math.min(1.25, (W * 0.985 - x0) / measure(1));
  let wx = x0;
  words.forEach((w, i) => {
    const size = H * w.s * k;
    const y = H * (0.6 + i * 0.16);
    g.save();
    g.translate(wx, y);
    g.rotate(w.rot);
    g.font = `900 ${size}px ${SANS}`;
    const tw = g.measureText(w.t).width;
    sprayGlow(g, () => {
      g.fillStyle = "rgba(200,50,42,0.3)";
      g.fillText(w.t, 0, 0);
    }, "rgba(200,50,42,0.8)", size * 0.2);
    for (let q = 7; q > 0; q--) {
      g.fillStyle = q > 4 ? RED_D : RED;
      g.fillText(w.t, q * size * 0.008, q * size * 0.01);
    }
    g.lineWidth = size * 0.07;
    g.lineJoin = "round";
    g.strokeStyle = w.stroke;
    g.strokeText(w.t, 0, 0);
    g.fillStyle = w.fill;
    g.fillText(w.t, 0, 0);
    g.restore();
    drips(g, wx, wx + tw, y + size * 0.05, 3 + i * 2, size * 0.3, RED, r);
    wx += tw + gapW;
  });
  // hız çizgileri
  g.strokeStyle = "rgba(243,230,200,0.7)";
  g.lineWidth = H * 0.012;
  for (let i = 0; i < 5; i++) {
    const y = H * (0.2 + i * 0.07);
    g.beginPath();
    g.moveTo(W * (0.16 + i * 0.02), y);
    g.lineTo(W * (0.28 + i * 0.03), y - H * 0.05);
    g.stroke();
  }
  splatter(g, W * 0.95, H * 0.25, H * 0.2, 60, RED, r);
}

/* ============ 4 · Yırtık afiş katmanları ============ */
function posters(g: G, W: number, H: number) {
  const r = rng(53);
  const paste = (x: number, y: number, w: number, h: number, rot: number, bg: string, news = false) => {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(rot);
    g.shadowColor = "rgba(0,0,0,0.5)";
    g.shadowBlur = 10;
    g.shadowOffsetY = 5;
    g.fillStyle = bg;
    torn(g, -w / 2, -h / 2, w, h, r, 0.035);
    g.fill();
    g.shadowColor = "transparent";
    if (news) newsprint(g, -w / 2, -h / 2, w, h, r);
    g.restore();
  };
  const word = (t: string, x: number, y: number, size: number, rot: number, font: string, fill: string, stroke?: string, sx = 1, maxW = W) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.font = font.replace("%s", `${size}px`);
    const fit = Math.min(1, maxW / (g.measureText(t).width * sx));
    g.scale(sx * fit, fit);
    g.textBaseline = "middle";
    g.textAlign = "center";
    if (stroke) {
      g.lineWidth = size * 0.06;
      g.strokeStyle = stroke;
      g.strokeText(t, 0, 0);
    }
    g.fillStyle = fill;
    g.fillText(t, 0, 0);
    g.restore();
  };
  // alt katmanlar: eski afiş kalıntıları
  paste(W * 0.02, H * 0.08, W * 0.22, H * 0.55, -0.05, NEWS, true);
  paste(W * 0.7, H * 0.05, W * 0.27, H * 0.5, 0.04, NEWS, true);
  paste(W * 0.55, H * 0.55, W * 0.2, H * 0.4, -0.03, OCHRE);
  // HAYAL: siyah kâğıt, krem harf
  paste(W * 0.03, H * 0.2, W * 0.3, H * 0.62, -0.04, INK);
  word("HAYAL", W * 0.18, H * 0.52, H * 0.5, -0.04, `900 %s ${SANS}`, CREAM, undefined, 1.1, W * 0.27);
  // GÜCÜ: kırmızı kâğıt, italik serif
  paste(W * 0.31, H * 0.04, W * 0.2, H * 0.5, 0.07, RED);
  word("gücü", W * 0.41, H * 0.3, H * 0.34, 0.07, `italic 700 %s ${SERIF}`, CREAM, undefined, 1, W * 0.17);
  // İKTİDARA: krem afiş, dev siyah
  paste(W * 0.44, H * 0.36, W * 0.5, H * 0.58, 0.02, CREAM, true);
  word("İKTİDARA", W * 0.69, H * 0.66, H * 0.46, 0.02, `900 %s ${SANS}`, INK, undefined, 1.05, W * 0.46);
  // bantlar
  tape(g, W * 0.05, H * 0.22, H * 0.25, -0.6);
  tape(g, W * 0.32, H * 0.78, H * 0.25, 0.5);
  tape(g, W * 0.47, H * 0.38, H * 0.22, -0.3);
  tape(g, W * 0.92, H * 0.9, H * 0.25, 0.7);
  // sprey müdahale: kelimenin çevresinde daire, dev ünlem, karalama
  g.strokeStyle = RED;
  g.lineCap = "round";
  g.lineWidth = H * 0.03;
  sprayGlow(g, () => {
    g.beginPath();
    g.ellipse(W * 0.69, H * 0.66, W * 0.25, H * 0.34, -0.04, 0.2, Math.PI * 2.05);
    g.stroke();
  }, "rgba(200,50,42,0.8)", 12);
  word("!", W * 0.965, H * 0.5, H * 0.95, 0.15, `900 %s ${SANS}`, RED, INK);
  word("haykır!", W * 0.84, H * 0.15, H * 0.2, -0.12, `700 %s ${HAND}`, RED);
  drips(g, W * 0.48, W * 0.92, H * 0.95, 8, H * 0.12, RED, r);
  splatter(g, W * 0.3, H * 0.88, H * 0.12, 40, RED, r);
}


/* ============ 5 · Karışım: yırtık afiş katmanları üstünde kesik dergi harfleri ============ */
const LETTER_FONTS = [
  (s: number) => `900 ${s}px ${SANS}`,
  (s: number) => `800 ${s}px ${SERIF}`,
  (s: number) => `italic 700 ${s}px ${SERIF}`,
  (s: number) => `700 ${s}px ${MONO}`,
  (s: number) => `300 ${s}px ${SERIF}`,
];
/** Bir kelimeyi her harfi ayrı dergiden kesilmiş gibi, verilen merkez etrafında dizer */
function cutWord(g: G, word: string, cx: number, cy: number, size: number, maxW: number, chips: { bg: string; fg: string }[], r: () => number) {
  const letters = [...word];
  let sizes = letters.map(() => size * (0.82 + r() * 0.36));
  const rots = letters.map(() => (r() - 0.5) * 0.4);
  const dys = letters.map(() => (r() - 0.5) * size * 0.16);
  const pick = letters.map(() => chips[Math.floor(r() * chips.length)]);
  const fonts = letters.map(() => LETTER_FONTS[Math.floor(r() * LETTER_FONTS.length)]);
  const total = sizes.reduce((a, b) => a + b * 0.8, 0);
  const k = Math.min(1, maxW / total);
  sizes = sizes.map((x) => x * k);
  let x = cx - (total * k) / 2;
  g.textAlign = "center";
  g.textBaseline = "middle";
  letters.forEach((ch, i) => {
    const s = sizes[i];
    const w = s * 0.8;
    g.save();
    g.translate(x + w / 2, cy + dys[i]);
    g.rotate(rots[i]);
    const cw = w * (0.95 + r() * 0.12);
    const chh = s * (1 + r() * 0.15);
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = 7;
    g.shadowOffsetY = 3;
    g.fillStyle = pick[i].bg;
    torn(g, -cw / 2, -chh / 2, cw, chh, r, 0.05);
    g.fill();
    g.shadowColor = "transparent";
    if (pick[i].bg === NEWS || pick[i].bg === CREAM) newsprint(g, -cw / 2, -chh / 2, cw, chh, r);
    g.fillStyle = pick[i].fg;
    g.font = fonts[i](s);
    g.fillText(ch, 0, s * 0.04);
    g.restore();
    x += w;
  });
}

function mix(g: G, W: number, H: number) {
  const r = rng(71);
  const paste = (x: number, y: number, w: number, h: number, rot: number, bg: string, news = false) => {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(rot);
    g.shadowColor = "rgba(0,0,0,0.5)";
    g.shadowBlur = 10;
    g.shadowOffsetY = 5;
    g.fillStyle = bg;
    torn(g, -w / 2, -h / 2, w, h, r, 0.035);
    g.fill();
    g.shadowColor = "transparent";
    if (news) newsprint(g, -w / 2, -h / 2, w, h, r);
    g.restore();
  };
  // alt katmanlar: eski afiş kalıntıları
  paste(W * 0.0, H * 0.06, W * 0.2, H * 0.5, -0.05, NEWS, true);
  paste(W * 0.74, H * 0.02, W * 0.24, H * 0.46, 0.05, NEWS, true);
  paste(W * 0.5, H * 0.58, W * 0.2, H * 0.38, -0.03, OCHRE);
  // HAYAL: siyah afiş üstünde kesik harfler
  paste(W * 0.02, H * 0.16, W * 0.31, H * 0.66, -0.04, INK);
  cutWord(g, "HAYAL", W * 0.175, H * 0.49, H * 0.66, W * 0.29, [
    { bg: CREAM, fg: INK },
    { bg: NEWS, fg: INK },
    { bg: OCHRE, fg: INK },
    { bg: "#f7f1e3", fg: RED },
  ], r);
  // GÜCÜ: kırmızı afiş
  paste(W * 0.3, H * 0.02, W * 0.19, H * 0.5, 0.07, RED);
  cutWord(g, "GÜCÜ", W * 0.395, H * 0.27, H * 0.42, W * 0.17, [
    { bg: INK, fg: CREAM },
    { bg: CREAM, fg: RED },
    { bg: NEWS, fg: INK },
  ], r);
  // İKTİDARA!: krem gazete afişi, en büyük
  paste(W * 0.46, H * 0.36, W * 0.52, H * 0.6, 0.02, CREAM, true);
  cutWord(g, "İKTİDARA!", W * 0.72, H * 0.66, H * 0.62, W * 0.49, [
    { bg: INK, fg: CREAM },
    { bg: RED, fg: CREAM },
    { bg: OCHRE, fg: INK },
    { bg: NEWS, fg: INK },
  ], r);
  // bantlar
  tape(g, W * 0.04, H * 0.18, H * 0.25, -0.6);
  tape(g, W * 0.31, H * 0.8, H * 0.25, 0.5);
  tape(g, W * 0.46, H * 0.36, H * 0.22, -0.3);
  tape(g, W * 0.95, H * 0.92, H * 0.25, 0.7);
  // sprey müdahale: İKTİDARA çevresinde daire, akıntı ve sıçrama (ek yazı yok)
  g.strokeStyle = RED;
  g.lineCap = "round";
  g.lineWidth = H * 0.028;
  sprayGlow(g, () => {
    g.beginPath();
    g.ellipse(W * 0.72, H * 0.66, W * 0.27, H * 0.37, -0.04, 0.25, Math.PI * 2.08);
    g.stroke();
  }, "rgba(200,50,42,0.8)", 12);
  drips(g, W * 0.46, W * 0.94, H * 0.96, 8, H * 0.1, RED, r);
  splatter(g, W * 0.3, H * 0.9, H * 0.12, 40, RED, r);
}

export function drawDada(g: G, W: number, H: number, text: string, variant: number) {
  g.save();
  if (variant === 1) ransom(g, W, H, text);
  else if (variant === 2) soundPoem(g, W, H);
  else if (variant === 3) megaphone(g, W, H);
  else if (variant === 4) posters(g, W, H);
  else mix(g, W, H);
  g.restore();
}
