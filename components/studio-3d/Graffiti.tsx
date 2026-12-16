"use client";

/**
 * Tuğla duvara sprey boyayla yazılmış "HAYAL GÜCÜ İKTİDARA", parmak uçlarında yükselip kelebeklere
 * uzanan bir çocuk silüeti (şablon/stencil) ve duvar boyunca uçuşan kelebekler.
 * Her şey tuvalde çizilir (görsel dosyası yok, USB dostu); Türkçe harfler sayfanın yazı tipinden gelir.
 */
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import type { StudioTheme } from "@/theme/types";
import { DADA_FONTS, drawDada } from "./dada";

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const SPRAY = "#c8322a";
const SPRAY_DARK = "#7e1a16";
const STENCIL = "#1d1714";
const WINGS = ["#c8322a", "#e0a23a", "#3e8a8a", "#e8dcc4"];

/**
 * Okunur grafiti yazı: kalın harfler, krem dolgu, koyu kontur, kırmızı blok gölge ve sprey hâlesi.
 * Uzaktan da net okunsun diye akıntı ve toz az tutulur. İki satıra bölünür: "HAYAL GÜCÜ" / "İKTİDARA".
 */
const GFONT = '"Arial Black", "Archivo Black", "DejaVu Sans", Impact, sans-serif';
function sprayText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, maxH: number, r: () => number) {
  const words = text.split(" ");
  const lines = words.length >= 3 ? [words.slice(0, -1).join(" "), words[words.length - 1]] : [text];
  let s = maxH / (lines.length * 1.12);
  const set = () => (g.font = `900 ${s}px ${GFONT}`);
  set();
  while (Math.max(...lines.map((l) => g.measureText(l).width)) > maxW && s > 20) {
    s -= 4;
    set();
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lh = s * 0.98;
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.015);
  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * lh;
    const x = i % 2 ? s * 0.25 : -s * 0.1;
    // sprey hâlesi
    g.save();
    g.shadowColor = "rgba(200,50,42,0.7)";
    g.shadowBlur = s * 0.25;
    g.fillStyle = "rgba(200,50,42,0.35)";
    g.fillText(line, x, y);
    g.restore();
    // kırmızı blok gölge (3B grafiti)
    for (let k = 10; k > 0; k--) {
      g.fillStyle = k > 7 ? SPRAY_DARK : SPRAY;
      g.fillText(line, x + k * s * 0.009, y + k * s * 0.011);
    }
    // koyu kontur + krem dolgu
    g.lineJoin = "round";
    g.lineWidth = s * 0.09;
    g.strokeStyle = "#1a1210";
    g.strokeText(line, x, y);
    const fill = g.createLinearGradient(0, y - s / 2, 0, y + s / 2);
    fill.addColorStop(0, "#fff3d6");
    fill.addColorStop(1, "#f2c46a");
    g.fillStyle = fill;
    g.fillText(line, x, y);
    // ışık çizgisi
    g.lineWidth = s * 0.012;
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.strokeText(line, x - s * 0.01, y - s * 0.012);
    // birkaç akıntı
    const w = g.measureText(line).width;
    for (let d = 0; d < 7; d++) {
      const dx = x - w / 2 + r() * w;
      const len = s * (0.15 + r() * 0.35);
      g.fillStyle = SPRAY;
      g.fillRect(dx, y + s * 0.42, 3 + r() * 3, len);
      g.beginPath();
      g.arc(dx + 3, y + s * 0.42 + len, 4, 0, Math.PI * 2);
      g.fill();
    }
  });
  g.restore();
}

/** Özgün şablon çocuk: parmak uçlarında, iki kolu yukarıda, kısa saç topuzu, elbise */
function child(g: CanvasRenderingContext2D, x: number, y: number, h: number) {
  const u = h / 100;
  g.save();
  g.translate(x, y);
  g.fillStyle = STENCIL;
  g.strokeStyle = STENCIL;
  g.lineCap = "round";
  // bacaklar (parmak ucu)
  g.lineWidth = 5.5 * u;
  g.beginPath();
  g.moveTo(-6 * u, -34 * u);
  g.lineTo(-8 * u, -4 * u);
  g.lineTo(-5 * u, 0);
  g.moveTo(6 * u, -34 * u);
  g.lineTo(9 * u, -6 * u);
  g.lineTo(13 * u, -2 * u);
  g.stroke();
  // elbise
  g.beginPath();
  g.moveTo(-9 * u, -70 * u);
  g.lineTo(9 * u, -70 * u);
  g.lineTo(19 * u, -32 * u);
  g.quadraticCurveTo(0, -27 * u, -19 * u, -32 * u);
  g.closePath();
  g.fill();
  // kollar yukarı, kelebeklere
  g.lineWidth = 4.5 * u;
  g.beginPath();
  g.moveTo(-7 * u, -67 * u);
  g.quadraticCurveTo(-16 * u, -84 * u, -14 * u, -104 * u);
  g.moveTo(7 * u, -67 * u);
  g.quadraticCurveTo(18 * u, -86 * u, 24 * u, -106 * u);
  g.stroke();
  // boyun + baş + topuz
  g.fillRect(-2.5 * u, -76 * u, 5 * u, 7 * u);
  g.beginPath();
  g.arc(0, -84 * u, 10 * u, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(-8 * u, -93 * u, 5.5 * u, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function butterfly(g: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = color;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(side * s * 0.55, -s * 0.3, s * 0.55, s * 0.42, side * 0.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(side * s * 0.4, s * 0.32, s * 0.34, s * 0.28, side * -0.4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = STENCIL;
  g.fillRect(-s * 0.06, -s * 0.55, s * 0.12, s * 1.1);
  g.restore();
}

type Mode = "text" | "figure";

/**
 * Duvar sloganı: varsayılan 5 (yırtık afiş katmanları üstünde kesik dergi harfleri).
 * Önizleme için adres çubuğunda ?grafiti=1..5 diğer çalışmaları, ?grafiti=0 eski sprey yazıyı gösterir.
 */
const DEFAULT_DADA = 5;
function dadaVariant(): number {
  if (typeof window === "undefined") return DEFAULT_DADA;
  const q = new URLSearchParams(window.location.search).get("grafiti");
  if (q === null) return DEFAULT_DADA;
  const v = Number(q);
  return v >= 1 && v <= 5 ? v : 0;
}

function draw(c: HTMLCanvasElement, text: string, mode: Mode) {
  const W = c.width;
  const H = c.height;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, W, H);
  const r = rng(41);
  if (mode === "text" && dadaVariant()) {
    drawDada(g, W, H, text, dadaVariant());
    return;
  }
  if (mode === "text") {
    sprayText(g, text, W / 2, H / 2, W * 0.94, H * 0.9, r);
    return;
  }
  // Şablon çocuk ve ondan yükselen kelebekler
  const kidX = W * 0.2;
  const kidY = H * 0.97;
  child(g, kidX, kidY, H * 0.62);
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const x = kidX + W * 0.05 + t * W * 0.72 + (r() - 0.5) * W * 0.06;
    const y = H * 0.3 - t * H * 0.18 + (r() - 0.5) * H * 0.28;
    butterfly(g, x, y, H * (0.035 + r() * 0.035), (r() - 0.5) * 1.2, WINGS[i % WINGS.length]);
  }
}

export default function Graffiti({ theme, width, height, position, rotationY = 0, mode = "text" }: { theme: StudioTheme; width: number; height: number; position: [number, number, number]; rotationY?: number; mode?: Mode }) {
  const text = theme.mural.text;
  const font = GFONT;
  const [rev, setRev] = useState(0);
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 2048;
    c.height = Math.round((2048 * height) / width);
    draw(c, text, mode);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [text, mode, width, height]);

  useEffect(() => {
    let alive = true;
    Promise.all([font, ...DADA_FONTS].map((f) => document.fonts?.load(`900 120px ${f}`, text)))
      .then(() => document.fonts.ready)
      .then(() => {
        if (!alive) return;
        draw(tex.image as HTMLCanvasElement, text, mode);
        tex.needsUpdate = true;
        setRev((x) => x + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tex, text, font, mode]);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <mesh position={position} rotation-y={rotationY} key={rev}>
      <planeGeometry args={[width, height]} />
      <meshStandardMaterial map={tex} transparent roughness={0.9} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={mode === "text" ? 0.45 : 0.2} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}
