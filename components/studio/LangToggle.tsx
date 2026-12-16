"use client";

/** Tek tıkla arayüz dili: TR | EN. Tercih tarayıcı çerezinde durur; sayfa yeniden yüklenmeden tazelenir. */
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { LOCALES, LOCALE_COOKIE, LOCALE_LABEL, type Locale } from "@/i18n/config";

export default function LangToggle({ className = "" }: { className?: string }) {
  const locale = useLocale() as Locale;
  const t = useTranslations("lang");
  const router = useRouter();
  const [pending, start] = useTransition();

  const pick = (l: Locale) => {
    if (l === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    // Ajanların cevap dili de seçimi izler (sunucu tarafı ayar)
    fetch("/api/dil", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: l }) }).catch(() => {});
    start(() => router.refresh());
  };

  return (
    <div role="radiogroup" aria-label={t("label")} className={`flex shrink-0 rounded-md border border-line p-0.5 text-xs ${pending ? "opacity-60" : ""} ${className}`}>
      {LOCALES.map((l) => (
        <button
          key={l}
          role="radio"
          aria-checked={l === locale}
          onClick={() => pick(l)}
          title={t("switchTo")}
          className={`rounded-[4px] px-1.5 py-0.5 font-medium tracking-wide transition-colors ${
            l === locale ? "bg-panel-raised text-ink" : "text-ink-muted hover:text-ink"
          }`}
        >
          {LOCALE_LABEL[l]}
        </button>
      ))}
    </div>
  );
}
