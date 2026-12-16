/**
 * Prosedürel dokular: görsel dosya gerektirmez (USB/çevrimdışı dostu).
 * Ahşap döşeme tahtaları ve ince sıva/keten dokusu tuval üzerinde çizilir.
 */
import * as THREE from "three";

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l + amt, 0, 1));
  return `#${c.getHexString()}`;
}

/** Tahta döşeme: farklı tonlarda uzun tahtalar + damar çizgileri. */
export function woodPlanks(base: string, alt: string, opts: { planks?: number; seed?: number; size?: number } = {}) {
  const size = opts.size ?? 512;
  const planks = opts.planks ?? 8;
  const r = rng(opts.seed ?? 7);
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  const h = size / planks;
  for (let i = 0; i < planks; i++) {
    const tone = r() < 0.5 ? base : alt;
    g.fillStyle = shade(tone, (r() - 0.5) * 0.06);
    g.fillRect(0, i * h, size, h);
    // damarlar
    for (let k = 0; k < 14; k++) {
      g.strokeStyle = `rgba(30,18,8,${0.05 + r() * 0.08})`;
      g.lineWidth = 0.6 + r() * 1.4;
      g.beginPath();
      const y0 = i * h + r() * h;
      g.moveTo(0, y0);
      for (let x = 0; x <= size; x += 32) g.lineTo(x, y0 + Math.sin(x / (40 + r() * 60) + k) * (1 + r() * 2.5));
      g.stroke();
    }
    // tahta ekleri ve aralıklar
    g.fillStyle = "rgba(20,12,6,0.55)";
    g.fillRect(0, i * h, size, 1.5);
    const joint = r() * size;
    g.fillRect(joint, i * h, 1.5, h);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Sıva/keten: yumuşak lekeli düz yüzey. */
export function plaster(base: string, seed = 3) {
  const size = 256;
  const r = rng(seed);
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,248,235,0.05)" : "rgba(60,40,20,0.05)";
    const s = 2 + r() * 10;
    g.fillRect(r() * size, r() * size, s, s);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Eski fabrika tuğlası: düzensiz tonlu tuğlalar, kireçli derz, yer yer is ve boya izi. */
export function bricks(base = "#8e4a33", mortar = "#b9a68c", seed = 19) {
  const size = 512;
  const r = rng(seed);
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  g.fillStyle = mortar;
  g.fillRect(0, 0, size, size);
  const rows = 16;
  const bh = size / rows;
  const bw = bh * 2.6;
  for (let row = 0; row < rows; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -bw; x < size + bw; x += bw) {
      const tone = shade(base, (r() - 0.5) * 0.14 + (r() < 0.08 ? -0.1 : 0));
      g.fillStyle = tone;
      g.fillRect(x + off + 2, row * bh + 2, bw - 4, bh - 4);
      // yüzey pürüzü
      for (let k = 0; k < 6; k++) {
        g.fillStyle = r() < 0.5 ? "rgba(255,230,200,0.06)" : "rgba(20,8,4,0.10)";
        g.fillRect(x + off + 2 + r() * (bw - 8), row * bh + 2 + r() * (bh - 6), 2 + r() * 8, 1 + r() * 3);
      }
    }
  }
  // is lekeleri ve kireç akıntıları
  for (let i = 0; i < 18; i++) {
    const gx = r() * size;
    const gy = r() * size;
    const grd = g.createRadialGradient(gx, gy, 0, gx, gy, 30 + r() * 70);
    grd.addColorStop(0, r() < 0.5 ? "rgba(30,15,8,0.16)" : "rgba(230,215,190,0.10)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Cilalı beton: sıcak gri, yumuşak bulutlanma ve ince kesim derzleri. */
export function concrete(base = "#6f665c", seed = 23) {
  const size = 512;
  const r = rng(seed);
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    const gx = r() * size;
    const gy = r() * size;
    const grd = g.createRadialGradient(gx, gy, 0, gx, gy, 20 + r() * 90);
    grd.addColorStop(0, r() < 0.5 ? "rgba(255,245,230,0.07)" : "rgba(20,15,10,0.08)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)";
    g.fillRect(r() * size, r() * size, 1.5, 1.5);
  }
  g.strokeStyle = "rgba(25,18,12,0.35)";
  g.lineWidth = 1.5;
  g.strokeRect(0.75, 0.75, size - 1.5, size - 1.5);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
