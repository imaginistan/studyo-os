"use client";

/**
 * Yan yana birleştirme: solda bu arada kaydedilen sürüm (öbür yazar), sağda benim sürümüm.
 * Yalnızca bir tarafın değiştirdiği parçalar kendiliğinden seçilir; çakışmalarda yazar karar verir.
 */
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { applyMerge, buildMerge, type Choice } from "./merge";

export default function MergeView({
  base,
  mine,
  theirs,
  theirsBy,
  onCancel,
  onApply,
}: {
  base: string;
  mine: string;
  theirs: string;
  theirsBy: string;
  onCancel: () => void;
  onApply: (merged: string) => void;
}) {
  const t = useTranslations("writersRoom");
  const initial = useMemo(() => buildMerge(base, mine, theirs), [base, mine, theirs]);
  const [hunks, setHunks] = useState(initial.hunks);
  const conflicts = hunks.filter((h) => h.conflict).length;
  const choose = (i: number, c: Choice) => setHunks((hs) => hs.map((h, j) => (j === i ? { ...h, choice: c } : h)));
  const preview = applyMerge(initial.items, hunks);

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-black/70 sm:p-6">
      <div role="dialog" aria-label={t("mergeTitle")} className="flex min-h-0 w-full max-w-6xl flex-col overflow-hidden border border-line bg-panel shadow-2xl sm:rounded-xl">
        <header className="border-b border-line px-5 py-3">
          <h3 className="font-serif text-xl">{t("mergeTitle")}</h3>
          <p className="text-sm text-ink-muted">
            {t("mergeIntro", { name: theirsBy, n: hunks.length })} {conflicts > 0 ? t("mergeConflicts", { n: conflicts }) : t("mergeNoConflicts")}
          </p>
        </header>
        <div className="grid grid-cols-2 border-b border-line text-[11px] uppercase tracking-[0.16em] text-ink-muted">
          <p className="px-5 py-1.5">{t("mergeTheirs", { name: theirsBy })}</p>
          <p className="border-l border-line px-5 py-1.5">{t("mergeMine")}</p>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {hunks.length === 0 && <p className="text-sm italic text-ink-muted">{t("mergeSame")}</p>}
          {hunks.map((h, i) => (
            <section key={i} className={`rounded-lg border ${h.conflict ? "border-accent/60" : "border-line"} bg-bg/40`}>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-xs">
                <span className={h.conflict ? "text-accent" : "text-ink-muted"}>{h.conflict ? t("conflict") : t("autoPicked")}</span>
                {h.context.length > 0 && <span className="truncate font-mono text-ink-muted opacity-70">… {h.context[h.context.length - 1]}</span>}
                <span className="ml-auto flex gap-1">
                  {(["theirs", "both", "mine"] as Choice[]).map((c) => (
                    <button
                      key={c}
                      onClick={() => choose(i, c)}
                      className={`rounded border px-2 py-0.5 ${h.choice === c ? "border-ochre bg-ochre/20 text-ink" : "border-line text-ink-muted"}`}
                    >
                      {t(`choice.${c}`, { name: theirsBy })}
                    </button>
                  ))}
                </span>
              </div>
              <div className="grid grid-cols-2 font-mono text-[13px] leading-relaxed">
                <pre className={`whitespace-pre-wrap px-3 py-2 ${h.choice !== "mine" ? "bg-sage/10" : "opacity-50 line-through decoration-ink-muted/40"}`}>
                  {h.theirs.join("\n") || t("emptySide")}
                </pre>
                <pre className={`whitespace-pre-wrap border-l border-line px-3 py-2 ${h.choice !== "theirs" ? "bg-accent/10" : "opacity-50 line-through decoration-ink-muted/40"}`}>
                  {h.mine.join("\n") || t("emptySide")}
                </pre>
              </div>
            </section>
          ))}
          <details className="rounded-lg border border-line">
            <summary className="cursor-pointer px-3 py-2 text-sm text-ink-muted">{t("mergePreview")}</summary>
            <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap bg-paper px-4 py-3 font-mono text-[13px] text-paper-ink">{preview}</pre>
          </details>
        </div>
        <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm text-ink-muted hover:text-ink">
            {t("cancel")}
          </button>
          <button onClick={() => onApply(preview)} className="rounded-md bg-accent px-4 py-1.5 text-sm text-accent-ink">
            {t("mergeApply")}
          </button>
        </footer>
      </div>
    </div>
  );
}
