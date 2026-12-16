"use client";

import { useTranslations } from "next-intl";

export type ViewMode = "3d" | "2d";

/** Atölyenin üst köşesindeki 3D / 2D Hafif Mod anahtarı. */
export default function ViewToggle({
  value,
  onChange,
  webgl,
  className = "",
}: {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
  webgl: boolean;
  className?: string;
}) {
  const t = useTranslations("view");
  const opts: { v: ViewMode; label: string; hint: string }[] = [
    { v: "3d", label: t("3d"), hint: webgl ? t("3dHint") : t("noWebgl") },
    { v: "2d", label: t("2d"), hint: t("2dHint") },
  ];
  return (
    <div role="radiogroup" aria-label={t("group")} className={`flex rounded-md bg-panel/85 p-0.5 text-xs backdrop-blur-sm ${className}`}>
      {opts.map((o) => {
        const on = value === o.v;
        const disabled = o.v === "3d" && !webgl;
        return (
          <button
            key={o.v}
            role="radio"
            aria-checked={on}
            disabled={disabled}
            title={o.hint}
            onClick={() => onChange(o.v)}
            className={`rounded-[5px] px-3 py-1.5 transition-colors ${
              on ? "bg-paper text-paper-ink" : "text-ink-muted hover:text-ink"
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
