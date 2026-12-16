"use client";

/**
 * Mühür — onaylanan ya da Yapımcı önerisiyle kilitlenen işin balmumu damgası.
 * Puan/rozet değil: bir eserin "artık bitti" anının sessiz, dokunsal karşılığı.
 */
import { useEffect, useState } from "react";

export function WaxSeal({ size = 120, label = "MÜHÜR" }: { size?: number; label?: string }) {
  // Balmumunun düzensiz kenarı: sabit tohumla üretilmiş dalgalı çokgen
  const points = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    const r = 46 + Math.sin(i * 2.7) * 2.6 + Math.cos(i * 1.3) * 1.8;
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`;
  }).join(" ");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id="mumu" cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#c8573a" />
          <stop offset="55%" stopColor="#9c3a26" />
          <stop offset="100%" stopColor="#6e2418" />
        </radialGradient>
        <path id="mumu-yazi" d="M 50 50 m -29 0 a 29 29 0 1 1 58 0 a 29 29 0 1 1 -58 0" />
      </defs>
      <polygon points={points} fill="url(#mumu)" />
      <circle cx="50" cy="50" r="35" fill="none" stroke="#5a1c12" strokeOpacity="0.55" strokeWidth="1.6" />
      <circle cx="50" cy="50" r="35.8" fill="none" stroke="#f0b89c" strokeOpacity="0.25" strokeWidth="0.6" />
      <text fontSize="7.2" letterSpacing="2.2" fill="#f3d2bd" fillOpacity="0.8" fontFamily="var(--font-serif, serif)">
        <textPath href="#mumu-yazi" startOffset="0">
          STÜDYO OS · {label} · STÜDYO OS · {label} ·
        </textPath>
      </text>
      {/* Klaket: sinemanın kilit işareti */}
      <g transform="translate(50 52)" fill="none" stroke="#f3d2bd" strokeOpacity="0.9" strokeWidth="2" strokeLinejoin="round">
        <rect x="-13" y="-5" width="26" height="16" rx="1.5" />
        <path d="M-13 -5 L-11 -13 L13 -13 L13 -5" />
        <path d="M-6 -13 L-9 -5 M1 -13 L-2 -5 M8 -13 L5 -5" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

/** Ekranın ortasına inen mühür; `sealed` olayı geldiğinde kısa süre görünür. */
export function SealOverlay() {
  const [seal, setSeal] = useState<{ title: string; key: number; leaving: boolean } | null>(null);

  useEffect(() => {
    let t1: ReturnType<typeof setTimeout>, t2: ReturnType<typeof setTimeout>;
    const on = (ev: Event) => {
      const e = (ev as CustomEvent).detail;
      if (e?.type !== "sealed") return;
      clearTimeout(t1);
      clearTimeout(t2);
      setSeal({ title: e.title, key: Date.now(), leaving: false });
      t1 = setTimeout(() => setSeal((s) => (s ? { ...s, leaving: true } : s)), 2300);
      t2 = setTimeout(() => setSeal(null), 2900);
    };
    window.addEventListener("studyo:event", on);
    return () => {
      window.removeEventListener("studyo:event", on);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (!seal) return null;
  return (
    <div
      key={seal.key}
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/25 ${seal.leaving ? "muhur-solar" : ""}`}
    >
      <div className="flex flex-col items-center gap-3">
        <div className="relative">
          <span className="muhur-halka absolute inset-0 rounded-full border-2 border-[#c8573a]" />
          <div className="muhur-damga drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)]">
            <WaxSeal size={150} />
          </div>
        </div>
        <div className="rounded-md bg-paper px-4 py-2 text-center text-paper-ink shadow-xl shadow-black/40">
          <p className="font-serif text-xl leading-tight">Mühürlendi</p>
          <p className="max-w-72 truncate text-sm opacity-75">{seal.title}</p>
        </div>
      </div>
    </div>
  );
}
