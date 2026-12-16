"use client";

/**
 * Atölyenin etrafındaki boşluk için arka plan atmosferi: DİYALEKTİK TAKIMYILDIZ · Sınıf & Kültür.
 * Fikirlerden bir gece göğü: karşıt kutuplar (sermaye / emek, merkez / çevre) köşelerde,
 * sentez (Kolektif) altta, reddedilen kavram (Tüketim) üstü çizili. Kutuplar arasında gerilim
 * telleri; gökte samanyolu yerine kıvrılan bir 35mm film şeridi.
 *
 * Sahnenin ARKASINDA durur; tamamen statik SVG + CSS. Çizgiler açılışta bir kez kendini çizer,
 * sonra yalnızca birkaç yıldız kırpışır (opacity animasyonu, birleştiricide) — FPS'e dokunmaz.
 * Kurucu üç denemeden bunu seçti (2026-12); kelimeler THEME.words listesinden değişir.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";

const SERIF = '"Fraunces Variable", Georgia, serif';
const MONO = '"Courier New", "DejaVu Sans Mono", monospace';

/** Statik film greni: bir kez çizilir, döşenir */
const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 .92  0 0 0 0 .8  0 0 0 1.1 -.35'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`,
)}")`;

/** Deterministik sözde-rastgele (sunucu ve tarayıcı aynı sayıyı üretir) */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return Math.round(((seed - 1) / 2147483646) * 1000) / 1000;
  };
}

/* ───────────── İskelet: yedi yuva ───────────── */
type Star = { x: number; y: number };
type Slot = "tl" | "tr" | "bc" | "bl" | "br" | "l" | "r";
type Slots = Record<Slot, { at: Star; pts: Star[] }>;
/** Takımyıldız biçimleri (viewBox -800 -500 1600 1000); yerleşim görünüme göre kaydırılır */
const BASE: Slots = {
  tl: { at: { x: -470, y: -330 }, pts: [{ x: -540, y: -370 }, { x: -470, y: -320 }, { x: -400, y: -360 }, { x: -340, y: -300 }] },
  tr: { at: { x: 480, y: -360 }, pts: [{ x: 360, y: -290 }, { x: 430, y: -350 }, { x: 500, y: -310 }, { x: 560, y: -370 }, { x: 540, y: -260 }] },
  bc: { at: { x: 10, y: 390 }, pts: [{ x: -70, y: 400 }, { x: 0, y: 370 }, { x: 80, y: 410 }, { x: 30, y: 440 }] },
  bl: { at: { x: -420, y: 290 }, pts: [{ x: -500, y: 250 }, { x: -430, y: 290 }, { x: -350, y: 260 }, { x: -380, y: 350 }, { x: -470, y: 380 }] },
  br: { at: { x: 430, y: 260 }, pts: [{ x: 350, y: 220 }, { x: 420, y: 260 }, { x: 510, y: 230 }, { x: 480, y: 320 }] },
  l: { at: { x: -490, y: 40 }, pts: [{ x: -520, y: -10 }, { x: -470, y: 30 }, { x: -510, y: 80 }] },
  r: { at: { x: 480, y: 30 }, pts: [{ x: 460, y: -20 }, { x: 510, y: 20 }, { x: 470, y: 70 }] },
};
const move = (s: Slot, at: Star) => ({ at, pts: BASE[s].pts.map((p) => ({ x: p.x + at.x - BASE[s].at.x, y: p.y + at.y - BASE[s].at.y })) });
/** 3D: izometrik bina ortayı ve sol kenarı kaplar; sol yuva bina ile sentez arasındaki boşluğa iner */
const SLOTS_3D: Slots = { ...BASE, tl: move("tl", { x: -520, y: -330 }), tr: move("tr", { x: 500, y: -330 }), l: move("l", { x: -235, y: 420 }) };
/** 2D: çalışma kartı ortadaki dikey şeridi kaplar; kavramlar iki yan sütuna dizilir */
const SLOTS_2D: Slots = {
  tl: move("tl", { x: -500, y: -300 }),
  l: move("l", { x: -490, y: -60 }),
  bl: move("bl", { x: -490, y: 190 }),
  bc: move("bc", { x: -490, y: 400 }),
  tr: move("tr", { x: 500, y: -330 }),
  r: move("r", { x: 500, y: -60 }),
  br: move("br", { x: 500, y: 190 }),
};
const hub = (S: Slots, s: Slot) => S[s].pts[Math.floor(S[s].pts.length / 2)];

/** a = tez kutbu, b = antitez kutbu, s = sentez, n = nötr, x = üstü çizili (reddedilen) */
type Pole = "a" | "b" | "s" | "n" | "x";
interface Theme {
  name: string;
  bg: string;
  band: string;
  halo: string;
  dust: string;
  ink: Record<Pole, string>;
  words: { slot: Slot; word: string; pole: Pole; note?: string }[];
  /** kesik çizgili diyalektik bağlar */
  links: [Slot, Slot][];
  epigraph: string;
  by: string;
  Decor?: (p: { slots: Slots }) => React.ReactElement;
}

/* ───────────── Sınıf & Kültür Diyalektiği ───────────── */
/** Kutuplar arasında çapraz gerilim telleri: atölyenin arkasından geçip karşı köşeye uzanır */
function TensionWires({ slots }: { slots: Slots }) {
  const pairs: [Slot, Slot][] = [
    ["tl", "br"],
    ["tr", "bl"],
  ];
  return (
    <g>
      <defs>
        <linearGradient id="gerilim-1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e0704f" stopOpacity=".55" />
          <stop offset=".5" stopColor="#f1e2c4" stopOpacity=".05" />
          <stop offset="1" stopColor="#f1e2c4" stopOpacity=".5" />
        </linearGradient>
        <linearGradient id="gerilim-2" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f1e2c4" stopOpacity=".5" />
          <stop offset=".5" stopColor="#e0704f" stopOpacity=".05" />
          <stop offset="1" stopColor="#e0704f" stopOpacity=".55" />
        </linearGradient>
      </defs>
      {pairs.map(([a, b], i) => {
        const A = hub(slots, a);
        const B = hub(slots, b);
        return <line key={i} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={`url(#gerilim-${i + 1})`} strokeWidth={1.4} />;
      })}
    </g>
  );
}

const SINIF: Theme = {
  name: "Sınıf & Kültür Diyalektiği",
  bg: "radial-gradient(110% 95% at 50% 50%, #24161a 0%, #180f12 50%, #090506 100%)",
  band: "linear-gradient(135deg, transparent 25%, rgba(224,112,79,.05) 45%, rgba(241,226,196,.05) 55%, transparent 75%)",
  halo: "rgba(226,150,90,.15)",
  dust: "#f1e2c4",
  ink: { a: "#e0704f", b: "#f1e2c4", s: "#f3c77a", n: "#e6d3b6", x: "#e0704f" },
  words: [
    { slot: "tl", word: "Sermaye", pole: "a", note: "kapı tutanlar" },
    { slot: "tr", word: "Emek", pole: "b", note: "inatçı gençler" },
    { slot: "bl", word: "Merkez", pole: "a" },
    { slot: "br", word: "Çevre", pole: "b" },
    { slot: "l", word: "Yaratım", pole: "n" },
    { slot: "r", word: "Tüketim", pole: "x" },
    { slot: "bc", word: "Kolektif", pole: "s", note: "kendi masan" },
  ],
  links: [
    ["tr", "bc"],
    ["br", "bc"],
    ["l", "bc"],
  ],
  epigraph: "Onların kapısında beklemeyi bırak. Masanı aç. Kendi kolektifini kur.",
  by: "Kurucu Manifesto",
  Decor: TensionWires,
};

/* ───────────── Takımyıldız çizimi ───────────── */
function Constellation({ theme, slots, children }: { theme: Theme; slots: Slots; children?: React.ReactNode }) {
  const t = useTranslations("atmosphere");
  /** Takımyıldız kelimeleri dile göre; çevirisi yoksa olduğu gibi */
  const tw = (x: string) => (t.has(x) ? t(x) : x);
  const dust = useMemo(() => {
    const r = seeded(7);
    return Array.from({ length: 170 }, () => {
      const x = Math.round((r() - 0.5) * 1600);
      const y = Math.round((r() - 0.5) * 1000);
      return { x, y, s: Math.round((0.4 + r() * 1.3) * 10) / 10, o: Math.round((0.15 + r() * 0.5) * 100) / 100 };
    }).filter((p) => (p.x / 460) ** 2 + (p.y / 320) ** 2 > 1);
  }, []);
  const glints = useMemo(() => {
    const r = seeded(31);
    return theme.words.flatMap((w) => slots[w.slot].pts.slice(0, 2)).map((p) => ({ ...p, d: Math.round(4 + r() * 6), k: -Math.round(r() * 8) }));
  }, [theme, slots]);
  const Decor = theme.Decor;
  return (
    <>
      <div className="absolute inset-0" style={{ background: theme.bg }} />
      <div className="absolute inset-0 opacity-70" style={{ background: theme.band }} />
      {/* film şeridi yıldızların ve kelimelerin ALTINDA akar */}
      {children}
      <svg className="absolute inset-0 h-full w-full" viewBox="-800 -500 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden>
        {dust.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={p.s} fill={theme.dust} opacity={p.o} />
        ))}
        {Decor && <Decor slots={slots} />}
        <g fill="none" strokeWidth={0.8}>
          {theme.links.map(([a, b], i) => {
            const A = hub(slots, a);
            const B = hub(slots, b);
            return <line key={i} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={theme.ink.s} strokeOpacity={0.22} strokeDasharray="2 7" />;
          })}
          {theme.words.map((w, i) => (
            <polyline
              key={w.slot}
              className="atm-ciz"
              pathLength={1}
              stroke={theme.ink[w.pole]}
              points={slots[w.slot].pts.map((p) => `${p.x},${p.y}`).join(" ")}
              strokeOpacity={w.pole === "x" ? 0.22 : 0.45}
              style={{ animationDelay: `${i * 0.35}s` }}
            />
          ))}
        </g>
        {theme.words.map((w) => {
          const S = slots[w.slot];
          const c = theme.ink[w.pole];
          const half = tw(w.word).length * 5.6;
          return (
            <g key={w.slot}>
              {S.pts.map((p, j) => (
                <circle key={j} cx={p.x} cy={p.y} r={j === 0 ? (w.pole === "s" ? 4 : 3) : 2} fill={c} opacity={w.pole === "x" ? 0.45 : 0.9} />
              ))}
              <text
                x={S.at.x}
                y={S.at.y + 46}
                textAnchor="middle"
                fill={c}
                fillOpacity={w.pole === "x" ? 0.38 : w.pole === "s" ? 0.78 : 0.62}
                stroke="#0b0607"
                strokeOpacity={0.75}
                strokeWidth={5}
                paintOrder="stroke"
                style={{ font: `italic ${w.pole === "s" ? 25 : 22}px ${SERIF}`, letterSpacing: "0.04em" }}
              >
                {tw(w.word)}
              </text>
              {w.note && (
                <text x={S.at.x} y={S.at.y + 66} textAnchor="middle" fill={c} fillOpacity={0.32} style={{ font: `10px ${MONO}`, letterSpacing: "0.3em", textTransform: "uppercase" }}>
                  {tw(w.note)}
                </text>
              )}
              {w.pole === "x" && <line x1={S.at.x - half} y1={S.at.y + 39} x2={S.at.x + half} y2={S.at.y + 39} stroke={c} strokeOpacity={0.65} strokeWidth={1.6} />}
            </g>
          );
        })}
      </svg>
      {/* yalnızca birkaç yıldız kırpışır (HTML katmanı: birleştirici animasyonu) */}
      {glints.map((g, i) => (
        <span
          key={i}
          className="atm-kirpis absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${50 + (g.x / 1600) * 100}%`, top: `${50 + (g.y / 1000) * 100}%`, animationDuration: `${g.d}s`, animationDelay: `${g.k}s` }}
        />
      ))}
      <div className="absolute inset-0" style={{ background: `radial-gradient(44% 40% at 50% 54%, ${theme.halo}, transparent 72%)` }} />
      <div className="absolute inset-0 opacity-[.06] mix-blend-screen" style={{ backgroundImage: GRAIN }} />
      <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 180px 50px rgba(0,0,0,.55)" }} />
      <figure className="absolute bottom-5 right-6 max-w-[19rem] text-right" style={{ fontFamily: SERIF }}>
        <blockquote className="text-[13px] italic leading-snug text-[#efe2c8]/45">{t("epigraph")}</blockquote>
        <figcaption className="mt-1 text-[9px] uppercase tracking-[0.28em] text-[#efe2c8]/25">
          {t("signature")}
        </figcaption>
      </figure>
    </>
  );
}

/* ───────────── Akan film şeridi ───────────── */
/** Şeridin gökteki yolu (1600×1000 sahne koordinatı; SVG'deki viewBox'ın +800,+500 kaydırılmışı) */
const STRIP_PATH = "M-120 405 C 280 125, 680 -65, 1060 -15 S 1620 205, 1740 25";
const FRAME_W = 100;
const STRIP_FRAMES = 22;
const STRIP_SECONDS = 170;
/** Şeritte akan toplumcu sinemacılar, yazarlar, gazeteciler (kamu malı / serbest lisanslı fotoğraflardan animasyon stili) */
const STRIP_PORTRAITS = [
  { src: "/atmosfer/eisenstein.jpg", name: "EISENSTEIN" },
  { src: "/atmosfer/nazim.jpg", name: "NAZIM HİKMET" },
  { src: "/atmosfer/vertov.jpg", name: "VERTOV" },
  { src: "/atmosfer/sabahattin.jpg", name: "SABAHATTİN ALİ" },
  { src: "/atmosfer/chaplin.jpg", name: "CHAPLIN" },
  { src: "/atmosfer/yasarkemal.jpg", name: "YAŞAR KEMAL" },
  { src: "/atmosfer/pasolini.jpg", name: "PASOLINI" },
  { src: "/atmosfer/mumcu.jpg", name: "UĞUR MUMCU" },
  { src: "/atmosfer/gorki.jpg", name: "GORKİ" },
  { src: "/atmosfer/guney.jpg", name: "YILMAZ GÜNEY" },
  { src: "/atmosfer/reed.jpg", name: "JOHN REED" },
];
const EDGE_WORDS = ["SERMAYE", "EMEK", "STÜDYO OS", "MERKEZ", "ÇEVRE", "KOLEKTİF"];

/**
 * Kareler şerit yolu boyunca yavaşça akar (CSS offset-path). Kapsayıcı 1600×1000 tutulur ve
 * SVG'nin "slice" ölçeğiyle aynı oranda büyütülür; böylece şerit takımyıldızlarla hizalı kalır.
 * frames: kare içine konacak görseller (boşsa pozlanmamış kehribar kare).
 */
function FlowingStrip({ tint, k, frames = [] }: { tint: string; k: number; frames?: { src: string; name: string }[] }) {
  return (
    <div className="absolute left-1/2 top-1/2 h-[1000px] w-[1600px]" style={{ transform: `translate(-50%,-50%) scale(${k})` }}>
      <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 1600 1000" aria-hidden>
        <path d={STRIP_PATH} fill="none" stroke={tint} strokeOpacity={0.06} strokeWidth={96} strokeLinecap="round" />
      </svg>
      {Array.from({ length: STRIP_FRAMES }, (_, i) => {
        const f = frames.length ? frames[i % frames.length] : null;
        return (
          <div
            key={i}
            className="atm-serit absolute left-0 top-0 h-[84px]"
            style={
              {
                width: FRAME_W,
                offsetPath: `path("${STRIP_PATH}")`,
                animationDuration: `${STRIP_SECONDS}s`,
                animationDelay: `${-(i * STRIP_SECONDS) / STRIP_FRAMES}s`,
                "--serit-renk": tint,
              } as React.CSSProperties
            }
          >
            <div className="atm-serit-kare absolute inset-x-[6px] top-[13px] h-[56px] overflow-hidden rounded-[2px]">
              {f && <img src={f.src} alt="" className="h-full w-full object-cover" draggable={false} />}
            </div>
            <span className="absolute -bottom-[1px] left-1 font-mono text-[7px] tracking-[0.2em]" style={{ color: tint, opacity: 0.4 }}>
              {f ? f.name : i % 5 === 0 ? EDGE_WORDS[(i / 5) % EDGE_WORDS.length] : 24 + i}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Görünür alan dışına taşan yuvaları içeri çeker (dar ekranlarda kelimeler kenardan kesilmesin) */
function fitSlots(base: Slots, halfW: number, halfH: number): Slots {
  const out = {} as Slots;
  for (const key of Object.keys(base) as Slot[]) {
    const s = base[key];
    const limX = Math.max(120, halfW - 95);
    const limY = Math.max(120, halfH - 80);
    const x = Math.max(-limX, Math.min(limX, s.at.x));
    const y = Math.max(-limY, Math.min(limY - 40, s.at.y));
    out[key] = { at: { x, y }, pts: s.pts.map((p) => ({ x: p.x + x - s.at.x, y: p.y + y - s.at.y })) };
  }
  return out;
}

export default function Atmosphere({ view = "3d" }: { view?: "3d" | "2d" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 1600, h: 1000 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setBox({ w: el.clientWidth || 1600, h: el.clientHeight || 1000 });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** SVG "slice" ölçeği: sahne koordinatı → piksel */
  const k = Math.max(box.w / 1600, box.h / 1000);
  const slots = useMemo(() => fitSlots(view === "2d" ? SLOTS_2D : SLOTS_3D, box.w / k / 2, box.h / k / 2), [view, box.w, box.h, k]);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <Constellation theme={SINIF} slots={slots}>
        <FlowingStrip tint="#ecd2b0" k={k} frames={STRIP_PORTRAITS} />
      </Constellation>
    </div>
  );
}
