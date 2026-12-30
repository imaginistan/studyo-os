"use client";

/**
 * İlk Karşılama: ekranı kilitlemeyen, atölyenin üstünde yüzen yarı saydam keten panel.
 * Arkadaki sahne canlı kalır; kartın üstüne gelince (telefonda dokununca) ilgili odaların lambaları parlar
 * ve kamera o odalara gider. Kart seçilince odak kaydedilir, örnek proje açılır, Baş Yönetmen karşılar.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { api, type Project } from "@/components/studio/types";
import { CREATORS_LINE } from "@/lib/credits";
import { ByImaginistan } from "@/components/brand/ByImaginistan";

export interface FocusPackInfo {
  id: "director" | "journalist" | "producer" | "publisher";
  title: string;
  tagline: string;
  rooms: string[];
  skills: string[];
  mode: "AUTEUR" | "YAYIN";
  sample: { title: string };
  bullets: string[];
}

const GLYPH: Record<FocusPackInfo["id"], React.ReactNode> = {
  // klaket
  director: (
    <>
      <path d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <path d="m4 10 1.2-4.6 15 3.9L20 10" />
      <path d="m8.6 6.3 2.2 3.4M13.4 7.5l2.2 3.4" />
    </>
  ),
  // büyüteç ve not
  journalist: (
    <>
      <path d="M5 4h9l3 3v5" />
      <path d="M5 4v16h6" />
      <circle cx="15.5" cy="16" r="3" />
      <path d="m17.7 18.2 2.3 2.3M8 9h5M8 12h3" />
    </>
  ),
  // pano ve takvim
  producer: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="1" />
      <path d="M4 9h16M8 3v4M16 3v4" />
      <path d="M8 13h3M8 16h6" />
    </>
  ),
  // dergi
  publisher: (
    <>
      <path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z" />
      <path d="M12 6v14" />
    </>
  ),
};

export default function FocusWelcome({
  packs,
  current,
  mobile,
  onPreview,
  onDone,
  onSkip,
}: {
  packs: FocusPackInfo[];
  current: string | null;
  mobile: boolean;
  onPreview: (rooms: string[] | null) => void;
  onDone: (focus: FocusPackInfo["id"], project: Project | null) => void;
  onSkip: () => void;
}) {
  const t = useTranslations("welcome");
  const c = useTranslations("common");
  const pk = useTranslations("packs");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setShown(true), 60);
    return () => {
      clearTimeout(t);
      onPreview(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const preview = (p: FocusPackInfo | null) => {
    if (leave.current) clearTimeout(leave.current);
    if (p) onPreview(p.rooms);
    // kartlar arası geçişte kamera geri zıplamasın
    else leave.current = setTimeout(() => onPreview(null), 260);
  };

  const choose = async (p: FocusPackInfo) => {
    if (busy) return;
    setBusy(p.id);
    setError(null);
    try {
      const d = await api<{ project: Project | null }>("/api/focus", { method: "POST", body: JSON.stringify({ focus: p.id }) });
      onDone(p.id, d.project);
    } catch (e) {
      setError((e as Error).message || t("error"));
      setBusy(null);
    }
  };

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="karsilama-baslik"
      className={`pointer-events-auto absolute inset-x-0 z-20 mx-auto w-[min(100%-1rem,980px)] transition-all duration-700 ease-out ${
        mobile ? "bottom-2" : "bottom-6"
      } ${shown ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`}
    >
      <div
        className={`texture-linen relative overflow-hidden rounded-xl border border-white/10 shadow-2xl shadow-black/60 backdrop-blur-md ${mobile ? "p-3" : "p-5"}`}
        style={{ background: "color-mix(in srgb, var(--ui-panel, #2a2420) 72%, transparent)" }}
      >
        {/* sıcak lamba hâlesi */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[70%] -translate-x-1/2 rounded-full opacity-40 blur-3xl"
          style={{ background: "radial-gradient(closest-side, #f2c46a, transparent)" }}
        />
        <header className="relative mb-3 flex items-start justify-between gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marka/simge-96.png" alt="Stüdyo OS" width={mobile ? 40 : 56} height={mobile ? 40 : 56} className="shrink-0 rounded-lg shadow-lg shadow-black/40" />
          <div className="min-w-0 flex-1">
            {!mobile && (
              <p className="mb-1 flex items-baseline gap-2 leading-none">
                <span className="font-serif text-sm font-semibold text-ink">
                  Stüdyo <span className="text-[#d9452b]">OS</span>
                </span>
                <span className="font-mono text-[10px] tracking-wider text-ink-muted">studyo-os.org</span>
              </p>
            )}
            <h2 id="karsilama-baslik" className={`font-serif leading-tight text-ink ${mobile ? "text-lg" : "text-2xl"}`}>
              {t("title")}
            </h2>
            <p className={`text-ink-muted ${mobile ? "text-[13px]" : "text-sm"}`}>{t("subtitle")}</p>
          </div>
          <button
            onClick={onSkip}
            className="shrink-0 rounded-md border border-line/70 bg-panel/40 px-2.5 py-1.5 text-xs text-ink-muted transition-colors hover:bg-panel-raised hover:text-ink"
          >
            {current ? c("close") : t("skip")}
            {!mobile && !current && <span className="opacity-70">{t("free")}</span>}
          </button>
        </header>

        <ul
          className={`relative grid gap-2 ${mobile ? "grid-cols-2" : "grid-cols-4 gap-3"}`}
          onMouseLeave={() => !mobile && preview(null)}
        >
          {packs.map((p) => {
            const on = picked === p.id || current === p.id;
            const loading = busy === p.id;
            return (
              <li key={p.id} className="min-w-0">
                <button
                  onPointerEnter={(e) => e.pointerType === "mouse" && preview(p)}
                  onFocus={() => preview(p)}
                  onClick={(e) => {
                    // Dokunmatikte ilk dokunuş önizler, ikincisi kurar; farede tek tık kurar
                    const touch = mobile || (e.nativeEvent as PointerEvent).pointerType === "touch";
                    if (touch && picked !== p.id) {
                      setPicked(p.id);
                      preview(p);
                      return;
                    }
                    choose(p);
                  }}
                  aria-pressed={on}
                  disabled={!!busy && !loading}
                  className={`group flex h-full w-full flex-col rounded-lg border text-left transition-all duration-300 disabled:opacity-50 ${
                    mobile ? "gap-1 p-2.5" : "gap-2 p-3.5 hover:-translate-y-0.5"
                  } ${
                    on
                      ? "border-ochre/80 bg-panel-raised/90 shadow-lg shadow-black/40"
                      : "border-line/60 bg-panel/50 hover:border-ochre/60 hover:bg-panel-raised/80"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <svg
                      viewBox="0 0 24 24"
                      className={`shrink-0 text-ochre ${mobile ? "size-5" : "size-6"}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      {GLYPH[p.id]}
                    </svg>
                    <span className={`font-serif leading-tight text-ink ${mobile ? "text-[14px]" : "text-[17px]"}`}>{pk(`${p.id}.title`)}</span>
                  </span>
                  <span className={`text-ink-muted ${mobile ? "line-clamp-2 text-[11.5px] leading-snug" : "text-[12.5px] leading-snug"}`}>{pk(`${p.id}.tagline`)}</span>
                  {!mobile && (
                    <ul className="mt-auto space-y-0.5 pt-1 text-[11.5px] text-ink-muted/90">
                      {(["b1", "b2", "b3"] as const).map((b) => (
                        <li key={b} className="flex gap-1.5">
                          <span className="mt-[5px] size-1 shrink-0 rounded-full bg-ochre/70" />
                          {pk(`${p.id}.${b}`)}
                        </li>
                      ))}
                    </ul>
                  )}
                  <span className={`mt-auto flex items-center justify-between gap-2 pt-1 ${mobile ? "text-[11px]" : "text-xs"}`}>
                    <span className={`rounded-full px-1.5 py-px ${p.mode === "AUTEUR" ? "bg-accent/25 text-ink" : "bg-sage/30 text-ink"}`}>
                      {p.mode === "AUTEUR" ? c("auteur") : c("yayin")}
                    </span>
                    <span className={`text-ochre transition-opacity ${loading || on || !mobile ? "opacity-100" : "opacity-0"} ${!mobile && !loading ? "opacity-0 group-hover:opacity-100" : ""}`}>
                      {loading ? t("preparing") : current === p.id ? t("selected") : t("setUp")}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="relative mt-2 text-xs text-danger">
            {error}
          </p>
        )}
        {mobile && !error && (
          <p className="relative mt-2 text-center text-[11px] text-ink-muted">{t("mobileHint")}</p>
        )}
        <p className="relative mt-3 border-t border-white/10 pt-2 text-center font-serif text-[11px] tracking-wide text-ink-muted">
          Stüdyo OS · {c("credit", { names: CREATORS_LINE })} · studyo-os.org
          <span className="mt-1.5 block"><ByImaginistan /></span>
        </p>
      </div>
    </section>
  );
}
