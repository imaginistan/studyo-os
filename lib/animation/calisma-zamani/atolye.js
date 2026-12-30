/*
 * Stüdyo OS · "atolye" sahne kütüphanesi (Sinema motoru).
 * Sahne yazarının işini kolaylaştıran, hepsi yalnızca zamana (t) bağlı yardımcılar:
 *   zaman:   kolay, anahtar, aralik, rastgele, gurultu
 *   sinema:  Three.js sahnesi + kamera + sinematik son işlem (alan derinliği, parıltı, gren, vinyet, renk kayması)
 *   doku:    kagitDokusu, ahsapDokusu, canliDoku
 *   çizim:   murekkepIzi, elYazisi (Canvas 2D, kâğıda emen mürekkep/kan, el yazısı)
 *   ışık:    isikHuzmesi (hacimsel ışık konisi), tozParcaciklari (yalnızca ışıkta görünen toz)
 * Kaynak: lib/animation/calisma-zamani/atolye.js · örnek: lib/animation/ornekler/kanin-izinde-acilis.html
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export { THREE };

/* ---------------- zaman ---------------- */

export const kolay = {
  lineer: (p) => p,
  in: (p) => p * p * p,
  out: (p) => 1 - Math.pow(1 - p, 3),
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  sine: (p) => 0.5 - Math.cos(Math.PI * p) / 2,
  step: (p) => (p < 1 ? 0 : 1),
  outBack: (p) => {
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
  },
};

/** 0..1 arası ilerleme: t, a'dan b'ye */
export const aralik = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a || 1)));

/** Anahtar kareler: [[saniye, değer, "inOut"?], ...] (değer sayı ya da [x,y,z]) */
export function anahtar(kf, t) {
  if (!Array.isArray(kf)) return kf;
  const lerp = (a, b, p) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * p) : a + (b - a) * p);
  if (t <= kf[0][0]) return kf[0][1];
  for (let i = 1; i < kf.length; i++) {
    const [t1, v1, e] = kf[i];
    const [t0, v0] = kf[i - 1];
    if (t <= t1) return lerp(v0, v1, (kolay[e] || kolay.lineer)((t - t0) / (t1 - t0 || 1)));
  }
  return kf[kf.length - 1][1];
}

export function rastgele(tohum = 1) {
  let s = tohum >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Yumuşak 1B gürültü (0..1) */
export function gurultu(x, tohum = 0) {
  const h = (n) => {
    const s = Math.sin(n * 127.1 + tohum * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/** Catmull-Rom ile yumuşatılmış, yoğun örneklenmiş nokta dizisi + kümülatif uzunluk */
export function egri(noktalar, adim = 20) {
  const P = noktalar;
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let s = 0; s < adim; s++) {
      const t = s / adim, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  out.push(P[P.length - 1]);
  const uz = [0];
  for (let i = 1; i < out.length; i++) uz.push(uz[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  return { noktalar: out, uz, toplam: uz[uz.length - 1] || 1 };
}

/** Eğri üstünde, uzunluğun p (0..1) oranındaki nokta */
export function egriNoktasi(e, p) {
  const hedef = e.toplam * Math.min(1, Math.max(0, p));
  let i = e.uz.findIndex((u) => u >= hedef);
  if (i <= 0) return e.noktalar[0];
  const k = (hedef - e.uz[i - 1]) / (e.uz[i] - e.uz[i - 1] || 1);
  const a = e.noktalar[i - 1], b = e.noktalar[i];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/* ---------------- sinema ---------------- */

const FILM_SHADER = {
  uniforms: { tDiffuse: { value: null }, uZaman: { value: 0 }, uGren: { value: 0.06 }, uVinyet: { value: 0.35 }, uKayma: { value: 0.0015 }, uCoz: { value: new THREE.Vector2(1920, 1080) }, uSicak: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uZaman, uGren, uVinyet, uKayma, uSicak; uniform vec2 uCoz; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
    void main(){
      vec2 c = vUv - 0.5; float r = length(c * vec2(uCoz.x/uCoz.y, 1.0)) / (0.5*uCoz.x/uCoz.y);
      vec2 off = c * uKayma * (0.5 + r);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - uVinyet * smoothstep(0.35, 1.15, r);
      col += uSicak * vec3(0.03, 0.012, -0.02);
      // gren hücresi ~1.6 px: film dokusu gibi görünür, kodlayıcıyı boğmaz
      float g = hash(floor(vUv * uCoz / 1.6) + fract(uZaman * 7.13) * 911.0) - 0.5;
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col += g * uGren * (0.6 + 0.8 * (1.0 - lum));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/**
 * Sinematik Three.js kurulumu.
 * @param o { en, boy, arkaPlan, fov, odak: {uzaklik, aciklik, maks} | null, parilti: {guc, yaricap, esik} | null, gren, vinyet, kayma, pozlama, golge }
 */
export function sinema(o = {}) {
  const en = o.en || 1920, boy = o.boy || 1080;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(en, boy);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.pozlama ?? 1;
  if (o.golge !== false) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  Object.assign(renderer.domElement.style, { position: "fixed", left: "0", top: "0", width: "100vw", height: "100vh", display: "block" });
  document.body.appendChild(renderer.domElement);

  const sahne = new THREE.Scene();
  sahne.background = new THREE.Color(o.arkaPlan ?? 0x050403);
  const kamera = new THREE.PerspectiveCamera(o.fov ?? 35, en / boy, 0.01, 200);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(en, boy);
  composer.addPass(new RenderPass(sahne, kamera));
  let bokeh = null;
  if (o.odak !== null) {
    const od = o.odak || {};
    bokeh = new BokehPass(sahne, kamera, { focus: od.uzaklik ?? 1, aperture: od.aciklik ?? 0.004, maxblur: od.maks ?? 0.008 });
    composer.addPass(bokeh);
  }
  let bloom = null;
  if (o.parilti !== null) {
    const p = o.parilti || {};
    bloom = new UnrealBloomPass(new THREE.Vector2(en, boy), p.guc ?? 0.55, p.yaricap ?? 0.6, p.esik ?? 0.82);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FILM_SHADER);
  film.uniforms.uGren.value = o.gren ?? 0.06;
  film.uniforms.uVinyet.value = o.vinyet ?? 0.35;
  film.uniforms.uKayma.value = o.kayma ?? 0.0015;
  film.uniforms.uCoz.value.set(en, boy);
  composer.addPass(film);

  const api = {
    THREE,
    renderer,
    sahne,
    kamera,
    composer,
    bokeh,
    bloom,
    film,
    /** Odak uzaklığı (dünya birimi) ve isteğe bağlı açıklık */
    odakla(uzaklik, aciklik) {
      if (!bokeh) return;
      bokeh.uniforms.focus.value = uzaklik;
      if (aciklik !== undefined) bokeh.uniforms.aperture.value = aciklik;
    },
    ciz(t) {
      film.uniforms.uZaman.value = t;
      composer.render();
    },
    boyut(w, h) {
      renderer.setSize(w, h);
      composer.setSize(w, h);
      kamera.aspect = w / h;
      kamera.updateProjectionMatrix();
      film.uniforms.uCoz.value.set(w, h);
    },
  };
  return api;
}

/* ---------------- dokular ---------------- */

function tuval(en, boy) {
  const c = document.createElement("canvas");
  c.width = en;
  c.height = boy;
  return c;
}

/** Eski kâğıt: lekeler, lifler, kenar kararması, kahve halkası. { canvas, doku, kabarti } */
export function kagitDokusu({ en = 2048, boy = 1152, renk = "#d9c6a0", tohum = 1, lekeler = 7, halka = true } = {}) {
  const r = rastgele(tohum);
  const c = tuval(en, boy);
  const g = c.getContext("2d");
  g.fillStyle = renk;
  g.fillRect(0, 0, en, boy);
  // geniş, yumuşak lekelenme
  for (let i = 0; i < 160; i++) {
    const x = r() * en, y = r() * boy, rad = (0.05 + r() * 0.25) * en;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const koyu = r() < 0.6;
    gr.addColorStop(0, koyu ? `rgba(120,88,48,${0.025 + r() * 0.04})` : `rgba(255,246,225,${0.03 + r() * 0.05})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // belirgin lekeler
  for (let i = 0; i < lekeler; i++) {
    const x = r() * en, y = r() * boy, rad = (0.02 + r() * 0.07) * en;
    const gr = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
    gr.addColorStop(0, `rgba(140,100,55,${0.06 + r() * 0.08})`);
    gr.addColorStop(0.85, `rgba(120,82,40,${0.1 + r() * 0.1})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  if (halka) {
    const x = en * (0.72 + r() * 0.15), y = boy * (0.62 + r() * 0.25), rad = en * 0.055;
    g.lineWidth = en * 0.004;
    g.strokeStyle = "rgba(105,70,35,0.18)";
    g.beginPath();
    g.ellipse(x, y, rad, rad * 0.97, r(), 0.2, Math.PI * 1.85);
    g.stroke();
    g.lineWidth = en * 0.0015;
    g.strokeStyle = "rgba(95,60,30,0.22)";
    g.beginPath();
    g.ellipse(x + 3, y - 2, rad * 0.985, rad * 0.955, r(), 0.4, Math.PI * 1.7);
    g.stroke();
  }
  // lifler
  for (let i = 0; i < (en * boy) / 260; i++) {
    const x = r() * en, y = r() * boy, a = r() * Math.PI, l = 2 + r() * 14;
    g.strokeStyle = r() < 0.5 ? `rgba(90,65,35,${0.05 + r() * 0.08})` : `rgba(255,250,235,${0.06 + r() * 0.1})`;
    g.lineWidth = 0.5 + r() * 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // kenar kararması ve yanık kenar
  const kenar = g.createRadialGradient(en / 2, boy / 2, Math.min(en, boy) * 0.35, en / 2, boy / 2, Math.hypot(en, boy) * 0.55);
  kenar.addColorStop(0, "rgba(0,0,0,0)");
  kenar.addColorStop(1, "rgba(70,40,15,0.45)");
  g.fillStyle = kenar;
  g.fillRect(0, 0, en, boy);
  // kabartı (bump) haritası
  const b = tuval(en / 2, boy / 2);
  const bg = b.getContext("2d");
  const img = bg.createImageData(b.width, b.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (r() - 0.5) * 60;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  bg.putImageData(img, 0, 0);
  bg.filter = "blur(0.6px)";
  bg.drawImage(b, 0, 0);
  const doku = new THREE.CanvasTexture(c);
  doku.colorSpace = THREE.SRGBColorSpace;
  doku.anisotropy = 8;
  const kabarti = new THREE.CanvasTexture(b);
  kabarti.wrapS = kabarti.wrapT = THREE.RepeatWrapping;
  return { canvas: c, doku, kabarti };
}

/** Ceviz ahşap masa: { doku, kabarti } */
export function ahsapDokusu({ en = 2048, boy = 2048, tohum = 3, renk = [58, 36, 22] } = {}) {
  const r = rastgele(tohum);
  const c = tuval(en, boy);
  const g = c.getContext("2d");
  const [R, G, B] = renk;
  g.fillStyle = `rgb(${R},${G},${B})`;
  g.fillRect(0, 0, en, boy);
  for (let i = 0; i < 900; i++) {
    const y0 = r() * boy;
    const amp = 4 + r() * 30;
    const fr = 0.002 + r() * 0.006;
    const ph = r() * 10;
    const d = r() < 0.5 ? -1 : 1;
    const k = 10 + r() * 28;
    g.strokeStyle = `rgba(${R + d * k},${G + d * k * 0.7},${B + d * k * 0.5},${0.08 + r() * 0.18})`;
    g.lineWidth = 0.6 + r() * 2.6;
    g.beginPath();
    for (let x = 0; x <= en; x += 16) {
      const y = y0 + Math.sin(x * fr + ph) * amp + (gurultu(x * 0.004, i) - 0.5) * 20;
      x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
  }
  // budak
  for (let i = 0; i < 3; i++) {
    const x = r() * en, y = r() * boy;
    for (let k = 0; k < 14; k++) {
      g.strokeStyle = `rgba(${R - 25},${G - 18},${B - 12},${0.12})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(x, y, 8 + k * 7, 4 + k * 3, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const doku = new THREE.CanvasTexture(c);
  doku.colorSpace = THREE.SRGBColorSpace;
  doku.anisotropy = 8;
  doku.wrapS = doku.wrapT = THREE.RepeatWrapping;
  return { canvas: c, doku, kabarti: doku };
}

/** Her karede yeniden çizilen doku (harita, el yazısı, mürekkep). guncelle() ile GPU'ya gönderilir. */
export function canliDoku(en = 2560, boy = 1440) {
  const canvas = tuval(en, boy);
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  const doku = new THREE.CanvasTexture(canvas);
  doku.colorSpace = THREE.SRGBColorSpace;
  doku.anisotropy = 8;
  return {
    canvas,
    ctx,
    doku,
    guncelle() {
      doku.needsUpdate = true;
    },
  };
}

/* ---------------- çizim ---------------- */

/**
 * Kâğıda emen mürekkep ya da kan izi. noktalar tuval pikselinde; ilerleme 0..1.
 * Katmanlar: geniş emilme halesi, koyu kenarlı ana iz, ıslak parlak uç, damlalar ve sıçrantı.
 */
export function murekkepIzi(ctx, noktalar, ilerleme, { genislik = 10, renk = [128, 14, 18], tohum = 7, damla = 60, titreme = 2.5, islak = 1.4 } = {}) {
  if (ilerleme <= 0) return null;
  const e = egri(noktalar, 24);
  const r = rastgele(tohum);
  // titrek el hissi
  const pts = e.noktalar.map((p, i) => [p[0] + (gurultu(i / 7, tohum) - 0.5) * 2 * titreme, p[1] + (gurultu(i / 7, tohum + 9) - 0.5) * 2 * titreme]);
  const bas = e.toplam * ilerleme;
  let son = pts.length - 1;
  for (let i = 1; i < pts.length; i++) if (e.uz[i] > bas) { son = i; break; }
  const parca = pts.slice(0, son);
  const k = (bas - e.uz[son - 1]) / (e.uz[son] - e.uz[son - 1] || 1);
  const uc = [pts[son - 1][0] + (pts[son][0] - pts[son - 1][0]) * k, pts[son - 1][1] + (pts[son][1] - pts[son - 1][1]) * k];
  parca.push(uc);
  const [R, G, B] = renk;
  const yol = () => {
    ctx.beginPath();
    parca.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  };
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // 1) kâğıda yayılan hale
  ctx.filter = `blur(${genislik * 0.9}px)`;
  ctx.strokeStyle = `rgba(${R * 0.8},${G * 0.6},${B * 0.6},0.28)`;
  ctx.lineWidth = genislik * 3.2;
  yol();
  ctx.stroke();
  ctx.filter = "none";
  // 2) değişken kalınlıklı ana iz: koyu kenar + biraz daha açık iç
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < parca.length; i++) {
      const w = genislik * (0.65 + 0.7 * gurultu(i / 11, tohum + 3)) * (pass ? 0.55 : 1);
      ctx.strokeStyle = pass ? `rgba(${Math.min(255, R * 1.12)},${G * 1.05},${B * 1.05},0.88)` : `rgba(${R * 0.5},${G * 0.38},${B * 0.38},0.96)`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(parca[i - 1][0], parca[i - 1][1]);
      ctx.lineTo(parca[i][0], parca[i][1]);
      ctx.stroke();
    }
  }
  // 3) damlalar ve sıçrantı (geçilmiş yerlerde)
  for (let i = 0; i < damla; i++) {
    const at = r() * e.toplam;
    const yan = (r() - 0.5) * genislik * (r() < 0.25 ? 9 : 3.5);
    const boyut = genislik * (0.18 + r() * r() * 1.1);
    if (at > bas) continue;
    const j = Math.max(1, e.uz.findIndex((u) => u >= at));
    const a = pts[j - 1], b = pts[j];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const x = a[0] + (-(b[1] - a[1]) / L) * yan, y = a[1] + ((b[0] - a[0]) / L) * yan;
    const buyu = Math.min(1, (bas - at) / (genislik * 10));
    const gr = ctx.createRadialGradient(x, y, 0, x, y, boyut * buyu + 0.01);
    gr.addColorStop(0, `rgba(${R},${G},${B},0.95)`);
    gr.addColorStop(0.75, `rgba(${R * 0.6},${G * 0.4},${B * 0.4},0.95)`);
    gr.addColorStop(1, `rgba(${R * 0.5},${G * 0.3},${B * 0.3},0)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, boyut * buyu + 0.01, 0, Math.PI * 2);
    ctx.fill();
  }
  // 4) ıslak uç: taze, parlak kan
  if (ilerleme < 1 && islak > 0) {
    const gr = ctx.createRadialGradient(uc[0], uc[1], 0, uc[0], uc[1], genislik * 1.6 * islak);
    gr.addColorStop(0, `rgba(${Math.min(255, R * 1.3)},${G * 1.2},${B * 1.2},0.9)`);
    gr.addColorStop(1, `rgba(${R},${G},${B},0)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(uc[0], uc[1], genislik * 1.6 * islak, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return { uc, egri: e };
}

/** Kâğıda yayılan mürekkep lekesi (düzensiz kenarlı) */
export function murekkepLekesi(ctx, x, y, yaricap, { renk = [110, 10, 14], tohum = 5, puruz = 0.45 } = {}) {
  if (yaricap <= 0.5) return;
  const [R, G, B] = renk;
  const N = 96;
  const sekil = (olcek) => {
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const g = gurultu(3 + ca * 2.2 + sa * 1.3, tohum) * 0.65 + gurultu(9 + ca * 6.1 - sa * 4.7, tohum + 7) * 0.35;
      const rr = yaricap * olcek * (1 - puruz * 0.45 + puruz * 0.9 * g);
      i ? ctx.lineTo(x + ca * rr, y + sa * rr) : ctx.moveTo(x + ca * rr, y + sa * rr);
    }
    ctx.closePath();
  };
  ctx.save();
  ctx.filter = `blur(${yaricap * 0.12}px)`;
  ctx.fillStyle = `rgba(${R * 0.8},${G * 0.6},${B * 0.6},0.35)`;
  sekil(1.25);
  ctx.fill();
  ctx.filter = "none";
  ctx.fillStyle = `rgba(${R * 0.5},${G * 0.35},${B * 0.35},0.96)`;
  sekil(1);
  ctx.fill();
  ctx.fillStyle = `rgba(${R},${G},${B},0.85)`;
  sekil(0.78);
  ctx.fill();
  ctx.restore();
}

/** El yazısı, harf harf (ilerleme 0..1). Mürekkep hafifçe kâğıda dağılır. */
export function elYazisi(ctx, metin, x, y, { boyut = 56, renk = "rgba(40,28,20,0.92)", ilerleme = 1, aci = 0, font = "Caveat", agirlik = 600, hiza = "center" } = {}) {
  const harfler = [...metin];
  const n = harfler.length * Math.min(1, Math.max(0, ilerleme));
  const tam = Math.floor(n);
  const goster = harfler.slice(0, tam).join("");
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((aci * Math.PI) / 180);
  ctx.font = `${agirlik} ${boyut}px "${font}"`;
  ctx.textAlign = hiza;
  ctx.textBaseline = "alphabetic";
  const tamGenislik = ctx.measureText(metin).width;
  const ofset = hiza === "center" ? -tamGenislik / 2 : hiza === "right" ? -tamGenislik : 0;
  ctx.textAlign = "left";
  ctx.filter = "blur(1.2px)";
  ctx.fillStyle = renk.replace(/[\d.]+\)$/, "0.25)");
  ctx.fillText(goster, ofset, 0);
  ctx.filter = "none";
  ctx.fillStyle = renk;
  ctx.fillText(goster, ofset, 0);
  // yazılmakta olan harf: yarı saydam belirir
  if (tam < harfler.length && n > tam) {
    const w = ctx.measureText(goster).width;
    ctx.globalAlpha = n - tam;
    ctx.fillText(harfler[tam], ofset + w, 0);
  }
  ctx.restore();
}

/* ---------------- ışık ---------------- */

/** Hacimsel ışık konisi (toz havada görünen hüzme). tepe → hedef. */
export function isikHuzmesi({ tepe, hedef, yaricap = 0.6, renk = 0xffd29a, yogunluk = 0.22 }) {
  const t = new THREE.Vector3(...tepe), h = new THREE.Vector3(...hedef);
  const boy = t.distanceTo(h);
  const geo = new THREE.ConeGeometry(yaricap, boy, 96, 24, true);
  geo.translate(0, -boy / 2, 0); // tepe orijinde
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uRenk: { value: new THREE.Color(renk) }, uYog: { value: yogunluk }, uBoy: { value: boy }, uZaman: { value: 0 } },
    vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uBoy;
      void main(){ vH = -position.y / uBoy; vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uRenk; uniform float uYog, uZaman; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float kenar = pow(abs(dot(vN, vV)), 1.8);
        float boyca = smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.55, 1.0, vH)) * (1.15 - vH*0.6);
        float a = atan(vP.z, vP.x);
        float duman = 0.75 + 0.35 * n2(vec2(a*3.0, vH*4.0 - uZaman*0.15)) ;
        gl_FragColor = vec4(uRenk * uYog * kenar * boyca * duman, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(t);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), h.clone().sub(t).normalize());
  mesh.renderOrder = 10;
  mesh.userData.guncelle = (zaman, yog) => {
    mat.uniforms.uZaman.value = zaman;
    if (yog !== undefined) mat.uniforms.uYog.value = yog;
  };
  return mesh;
}

/** Yalnızca ışık hüzmesinin içinde parlayan toz. kutu: [[x0,y0,z0],[x1,y1,z1]] */
export function tozParcaciklari({ sayi = 900, kutu = [[-1, 0, -1], [1, 1.5, 1]], renk = 0xffe2b8, boyut = 0.012, tohum = 11, suruklenme = [0.01, -0.006, 0.004], huzme = null }) {
  const r = rastgele(tohum);
  const pos = new Float32Array(sayi * 3), vel = new Float32Array(sayi * 3), faz = new Float32Array(sayi);
  const [a, b] = kutu;
  for (let i = 0; i < sayi; i++) {
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = a[k] + r() * (b[k] - a[k]);
      vel[i * 3 + k] = suruklenme[k] * (0.4 + r() * 1.2) + (r() - 0.5) * 0.008;
    }
    faz[i] = r() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aVel", new THREE.BufferAttribute(vel, 3));
  geo.setAttribute("aFaz", new THREE.BufferAttribute(faz, 1));
  const tepe = huzme ? new THREE.Vector3(...huzme.tepe) : new THREE.Vector3(0, 10, 0);
  const yon = huzme ? new THREE.Vector3(...huzme.hedef).sub(tepe).normalize() : new THREE.Vector3(0, -1, 0);
  const tanY = huzme ? huzme.yaricap / new THREE.Vector3(...huzme.hedef).distanceTo(tepe) : 100;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uZaman: { value: 0 }, uMin: { value: new THREE.Vector3(...a) }, uMax: { value: new THREE.Vector3(...b) }, uBoyut: { value: boyut }, uRenk: { value: new THREE.Color(renk) }, uTepe: { value: tepe }, uYon: { value: yon }, uTan: { value: tanY }, uPiksel: { value: 1080 } },
    vertexShader: `attribute vec3 aVel; attribute float aFaz; uniform float uZaman, uBoyut, uTan, uPiksel; uniform vec3 uMin, uMax, uTepe, uYon; varying float vIsik; varying float vParilti;
      void main(){
        vec3 s = uMax - uMin;
        vec3 p = uMin + mod(position - uMin + aVel * uZaman + vec3(sin(uZaman*0.7+aFaz), cos(uZaman*0.5+aFaz), sin(uZaman*0.6+aFaz*1.3))*0.01, s);
        vec3 d = p - uTepe; float boy = dot(d, uYon); float yari = boy * uTan; float uzak = length(d - uYon*boy);
        vIsik = (boy > 0.0) ? smoothstep(yari, yari*0.55, uzak) : 0.0;
        vParilti = 0.55 + 0.45 * sin(uZaman*2.3 + aFaz*7.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uBoyut * uPiksel / max(0.05, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uRenk; varying float vIsik; varying float vParilti;
      void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); a = a*a; if (vIsik*a < 0.004) discard; gl_FragColor = vec4(uRenk * a * vIsik * vParilti * 1.4, 1.0); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 11;
  pts.userData.guncelle = (zaman, boyPiksel) => {
    mat.uniforms.uZaman.value = zaman;
    if (boyPiksel) mat.uniforms.uPiksel.value = boyPiksel;
  };
  return pts;
}
