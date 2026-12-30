"use client";

/**
 * Üst bardaki "Manifesto" düğmesi ve okuma penceresi: atölyeye giren herkes kurucu metni okuyabilsin.
 * Metin config/manifesto.md'den gelir; dosya değişince pencere de değişir.
 */
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CREATORS_LINE } from "@/lib/credits";
import { ByImaginistan } from "@/components/brand/ByImaginistan";

function Body({ text }: { text: string }) {
  const t = useTranslations("manifesto");
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const title = blocks[0]?.startsWith("# ") ? blocks.shift()!.slice(2) : "Manifesto";
  const [slogan, sub] = title.split(/\s+—\s+/);
  return (
    <>
      <header className="mb-6 text-center">
        <p className="mb-2 font-hand text-[22px] leading-none text-[#a8432c]">{sub ?? t("subtitle")}</p>
        <h2 id="manifesto-baslik" className="font-serif text-[30px] font-semibold uppercase leading-tight tracking-[0.06em] text-[#2a2420] sm:text-[38px]">
          {slogan}
        </h2>
        <div aria-hidden className="mx-auto mt-4 h-px w-24 bg-[#2a2420]/30" />
      </header>
      <div className="space-y-4 font-serif text-[17px] leading-[1.75] text-[#2a2420]">
        {blocks.map((b, i) => {
          const last = i === blocks.length - 1;
          return (
            <p
              key={i}
              className={`${i === 0 ? "first-letter:float-left first-letter:mr-2 first-letter:mt-1 first-letter:font-serif first-letter:text-[56px] first-letter:font-bold first-letter:leading-[0.85] first-letter:text-[#a8432c]" : ""} ${last ? "font-medium" : ""}`}
            >
              {b.replace(/^#+\s*/, "")}
            </p>
          );
        })}
      </div>
    </>
  );
}

export default function ManifestoButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tc = useTranslations("common");
  const t = useTranslations("manifesto");
  const locale = useLocale();

  useEffect(() => {
    if (!open) return;
    setError(null);
    setText(null);
    fetch(`/api/manifesto?dil=${locale}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? t("error"));
        setText(j.text);
      })
      .catch((e) => setError(e instanceof Error ? e.message : t("error")));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, locale]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={t("hint")}
        className={`rounded-md px-2.5 py-1.5 font-serif text-sm italic text-ink-muted hover:bg-panel-raised hover:text-ink ${className}`}
      >
        {t("button")}
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="manifesto-baslik"
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[88vh] w-[min(100%,720px)] overflow-y-auto rounded-sm px-7 py-9 shadow-2xl shadow-black/70 sm:px-14 sm:py-12"
            style={{ background: "linear-gradient(180deg, #f6eedd 0%, #efe3c8 100%)" }}
          >
            <span aria-hidden className="absolute -top-2 left-10 h-6 w-28 -rotate-3 bg-[#ece2c4]/85 shadow-sm" />
            <span aria-hidden className="absolute -top-2 right-10 h-6 w-24 rotate-2 bg-[#ece2c4]/85 shadow-sm" />
            <button
              onClick={() => setOpen(false)}
              className="absolute right-3 top-3 rounded px-2 py-1 text-sm text-[#2a2420]/60 hover:bg-black/5 hover:text-[#2a2420]"
              aria-label={t("closeAria")}
            >
              {t("close")}
            </button>
            {error ? (
              <p role="alert" className="text-center text-sm text-[#a8432c]">
                {error}
              </p>
            ) : text === null ? (
              <p className="text-center font-serif text-[#2a2420]/60">{t("loading")}</p>
            ) : (
              <Body text={text} />
            )}
            <footer className="mt-8 border-t border-[#2a2420]/15 pt-3 text-center text-xs tracking-wide text-[#2a2420]/60">
              Stüdyo OS · {tc("credit", { names: CREATORS_LINE })} · studyo-os.org
              <div className="mt-2"><ByImaginistan /></div>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
