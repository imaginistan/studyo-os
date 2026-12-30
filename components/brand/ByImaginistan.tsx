"use client";

/**
 * "by Imaginistan" imzası: Stüdyo OS'un içinde üretildiği kolektifin sakin işareti.
 * Başyaratıcı künyesinin yerini almaz; onun altında durur. Tek renk çizilir (bulunduğu
 * satırın mürekkep rengini alır), dışarıdan hiçbir şey yüklemez. Kural: 84–150 px genişlik,
 * opaklık 0,55–0,75. Adres ve ad lib/credits.ts içindedir.
 */
import { useTranslations } from "next-intl";
import { COLLECTIVE, COLLECTIVE_URL } from "@/lib/credits";

export function ByImaginistan({ className = "" }: { className?: string }) {
  const t = useTranslations("common");
  return (
    <a
      href={COLLECTIVE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex max-w-[150px] items-center gap-1.5 whitespace-nowrap font-sans text-[12px] leading-none tracking-normal text-current no-underline opacity-65 transition-opacity hover:opacity-90 focus-visible:opacity-90 ${className}`}
    >
      <svg viewBox="60 40 340 380" aria-hidden="true" focusable="false" className="h-[17px] w-[15px] flex-none" fill="currentColor" stroke="currentColor">
        <circle cx="213" cy="110" r="52" stroke="none" />
        <polygon points="167,183 260,183 260,263.7 167,304.9" stroke="none" />
        <polygon points="201,305.9 294,264.6 294,402 201,402" stroke="none" />
        <line x1="88" y1="348" x2="372" y2="222" strokeWidth="11" fill="none" />
      </svg>
      <span>{t("byCollective", { name: COLLECTIVE })}</span>
    </a>
  );
}
