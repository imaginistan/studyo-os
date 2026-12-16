"use client";

/**
 * "Ana ekrana ekle" kartı: telefonda ilk ziyarette alttan çıkar.
 * Tarayıcı kurulum istemini destekliyorsa (Android/Chrome, HTTPS) tek dokunuşla ekler;
 * desteklemiyorsa (iPhone Safari ya da yerel ağdaki http adresi) iki adımlık yolu gösterir.
 */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

const LS = "studyo.anaEkran";
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export default function InstallCard() {
  const t = useTranslations("install");
  const [show, setShow] = useState(false);
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone || localStorage.getItem(LS)) return;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const h = (e: Event) => {
      e.preventDefault();
      setEvt(e as PromptEvent);
    };
    window.addEventListener("beforeinstallprompt", h);
    // Karşılama paneli otursun, sonra kart gelsin
    const id = setTimeout(() => setShow(true), 2500);
    return () => {
      window.removeEventListener("beforeinstallprompt", h);
      clearTimeout(id);
    };
  }, []);

  const later = () => {
    localStorage.setItem(LS, "sonra");
    setShow(false);
  };

  const add = async () => {
    if (evt) {
      await evt.prompt();
      const r = await evt.userChoice.catch(() => ({ outcome: "dismissed" }));
      if (r.outcome === "accepted") localStorage.setItem(LS, "eklendi");
      setShow(false);
    } else setSteps(true);
  };

  if (!show) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/50" onClick={later}>
      <div
        role="dialog"
        aria-label={t("title")}
        onClick={(e) => e.stopPropagation()}
        className="alt-guvenli w-full rounded-t-3xl bg-paper px-5 pb-5 pt-5 text-paper-ink shadow-2xl"
      >
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marka/sistem/pwa-192.png" alt="" width={56} height={56} className="size-14 rounded-2xl shadow-md" />
          <div>
            <p className="font-serif text-2xl leading-tight">Stüdyo OS</p>
            <p className="text-xs opacity-70">{t("sub")}</p>
          </div>
        </div>
        {steps ? (
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm">
            <li>{ios ? t("iosStep1") : t("androidStep1")}</li>
            <li>{ios ? t("iosStep2") : t("androidStep2")}</li>
          </ol>
        ) : (
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
            <li>{t("b1")}</li>
            <li>{t("b2")}</li>
            <li>{t("b3")}</li>
          </ul>
        )}
        <button
          onClick={steps ? later : add}
          className="mt-5 w-full rounded-xl bg-accent py-3.5 text-base font-medium text-accent-ink"
        >
          {steps ? t("ok") : t("add")}
        </button>
        {!steps && (
          <button onClick={later} className="mt-2 w-full py-2 text-sm opacity-70">
            {t("later")}
          </button>
        )}
      </div>
    </div>
  );
}
