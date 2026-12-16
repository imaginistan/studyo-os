"use client";

/**
 * "HAYAL GÜCÜ İKTİDARA" — konsey balkonunun arkasındaki duvara asılı ceviz + pirinç kabartma tabela.
 * Yazı yüksek çözünürlüklü bir HTML5 Canvas dokusuna, sayfanın kendi (latin-ext) yazı tipiyle çizilir;
 * böylece Ü, İ, Ğ gibi harfler eksik glif olmadan keskin görünür. Stil theme.mural'dan gelir.
 */
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import type { StudioTheme } from "@/theme/types";

const CW = 2048;

function rounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Basit tohumlu rastgele: tabela her açılışta aynı damarlarla çizilsin */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function draw(c: HTMLCanvasElement, m: StudioTheme["mural"]) {
  const CH = c.height;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, CW, CH);

  // Ceviz levha + damarlar
  const pad = 18;
  rounded(g, pad, pad, CW - pad * 2, CH - pad * 2, 26);
  const wood = g.createLinearGradient(0, 0, 0, CH);
  wood.addColorStop(0, m.plate);
  wood.addColorStop(1, m.plateDark);
  g.fillStyle = wood;
  g.fill();
  g.save();
  g.clip();
  const r = rng(7);
  for (let i = 0; i < 90; i++) {
    const y = r() * CH;
    g.strokeStyle = `rgba(${r() > 0.5 ? "255,220,170" : "10,5,0"},${0.03 + r() * 0.05})`;
    g.lineWidth = 1 + r() * 3;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= CW; x += 128) g.lineTo(x, y + Math.sin(x / (180 + r() * 220) + i) * (4 + r() * 8));
    g.stroke();
  }
  // Galeri spotunun levha üzerindeki sıcak ışık havuzu
  const pool = g.createRadialGradient(CW / 2, -CH * 0.25, 10, CW / 2, CH * 0.2, CW * 0.55);
  pool.addColorStop(0, "rgba(255,214,150,0.28)");
  pool.addColorStop(1, "rgba(255,214,150,0)");
  g.fillStyle = pool;
  g.fillRect(0, 0, CW, CH);
  g.restore();

  // Pirinç iç çerçeve ve köşe vidaları
  g.strokeStyle = m.brass;
  g.globalAlpha = 0.55;
  g.lineWidth = 4;
  rounded(g, pad + 26, pad + 26, CW - (pad + 26) * 2, CH - (pad + 26) * 2, 14);
  g.stroke();
  g.globalAlpha = 1;
  for (const [x, y] of [
    [pad + 58, pad + 58],
    [CW - pad - 58, pad + 58],
    [pad + 58, CH - pad - 58],
    [CW - pad - 58, CH - pad - 58],
  ]) {
    const s = g.createRadialGradient(x - 4, y - 4, 1, x, y, 13);
    s.addColorStop(0, m.brassLight);
    s.addColorStop(1, m.brassDark);
    g.fillStyle = s;
    g.beginPath();
    g.arc(x, y, 12, 0, Math.PI * 2);
    g.fill();
  }

  // Yazı: levhaya sığacak en büyük boy
  const text = m.text;
  const maxW = CW - 2 * (pad + 110);
  let size = CH * 0.62;
  const setFont = () => {
    g.font = `${m.weight} ${size}px ${m.font}`;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.round(size * m.tracking)}px`;
  };
  setFont();
  while (g.measureText(text).width > maxW && size > 20) {
    size -= 4;
    setFont();
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  const cx = CW / 2;
  const cy = CH / 2 + size * 0.04;

  // Kabartma: oyuk gölge → pirinç gövde → üst kenar parıltısı
  g.save();
  g.shadowColor = "rgba(0,0,0,0.75)";
  g.shadowBlur = size * 0.14;
  g.shadowOffsetX = size * 0.03;
  g.shadowOffsetY = size * 0.06;
  g.fillStyle = m.brassDark;
  g.fillText(text, cx, cy);
  g.restore();

  const brass = g.createLinearGradient(0, cy - size * 0.5, 0, cy + size * 0.5);
  brass.addColorStop(0, m.brassLight);
  brass.addColorStop(0.45, m.brass);
  brass.addColorStop(0.55, m.brassDark);
  brass.addColorStop(1, m.brass);
  g.fillStyle = brass;
  g.fillText(text, cx, cy);

  g.save();
  g.globalCompositeOperation = "source-atop";
  g.strokeStyle = "rgba(255,244,214,0.55)";
  g.lineWidth = Math.max(1.5, size * 0.012);
  g.strokeText(text, cx - 1, cy - 2);
  g.restore();
}

export default function Mural({ theme, width, centerY, z }: { theme: StudioTheme; width: number; centerY: number; z: number }) {
  const m = theme.mural;
  const aspect = 5.2;
  const height = width / aspect;
  const [rev, setRev] = useState(0);

  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = CW;
    c.height = Math.round(CW / aspect);
    draw(c, m);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [m]);

  // Yazı tipi (ve Türkçe harfleri içeren latin-ext alt kümesi) yüklenince yeniden çiz
  useEffect(() => {
    let alive = true;
    const fonts = document.fonts;
    if (!fonts) return;
    fonts
      .load(`${m.weight} 120px ${m.font}`, m.text)
      .then(() => fonts.ready)
      .then(() => {
        if (!alive) return;
        draw(tex.image as HTMLCanvasElement, m);
        tex.needsUpdate = true;
        setRev((x) => x + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tex, m]);

  useEffect(() => () => tex.dispose(), [tex]);

  const target = useMemo(() => new THREE.Object3D(), []);

  return (
    <group position={[0, centerY, z]}>
      {/* levhanın kalınlığı (duvardan taşan ceviz) */}
      <mesh position={[0, 0, 0.04]} castShadow>
        <boxGeometry args={[width * 0.985, height * 0.96, 0.08]} />
        <meshStandardMaterial color={m.plateDark} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.085]} key={rev}>
        <planeGeometry args={[width, height]} />
        {/* hafif öz ışıma: loş duvarda da uzaktan okunur kalsın */}
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.32} transparent roughness={0.5} metalness={0.2} />
      </mesh>
      {/* sıcak tungsten galeri spotu */}
      <primitive object={target} position={[0, -height * 0.1, 0]} />
      <spotLight
        position={[0, height * 1.35, 2.4]}
        target={target}
        color={m.spot.color}
        intensity={m.spot.intensity}
        angle={0.62}
        penumbra={0.85}
        distance={9}
        decay={1.6}
      />
    </group>
  );
}
