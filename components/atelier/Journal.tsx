"use client";

/**
 * Atölye Günlüğü — Ustalık & Zevk Çubuğu.
 * Oyunlaştırma puanla değil, birikimle: kişisel stil (LoRA/DPO) eğitimi için biriken tercihler,
 * mühürlenen eserler ve Zevk Motoru'nun çıkardığı dersler, bir zanaatkâr defteri gibi gösterilir.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { api, type Journal } from "@/components/studio/types";
import { WaxSeal } from "./Seal";

export function useJournal() {
  const [journal, setJournal] = useState<Journal | null>(null);
  const refresh = useCallback(() => {
    api<Journal>("/api/journal")
      .then(setJournal)
      .catch(() => {});
  }, []);
  useEffect(() => {
    refresh();
    const on = (ev: Event) => {
      const t = (ev as CustomEvent).detail?.type;
      if (t === "journal_changed" || t === "sealed") refresh();
    };
    window.addEventListener("studyo:event", on);
    return () => window.removeEventListener("studyo:event", on);
  }, [refresh]);
  return journal;
}

function pct(j: Journal) {
  return Math.min(100, (j.preferences / j.target) * 100);
}

/** Üst bardaki ince çubuk. */
export function JournalChip({ journal, onClick }: { journal: Journal | null; onClick: () => void }) {
  const t = useTranslations("journal");
  return (
    <button
      onClick={onClick}
      className="group hidden items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-panel-raised lg:flex"
      title={t("title")}
    >
      <div className="w-20 2xl:w-32">
        <div className="flex items-baseline justify-between text-[11px] text-ink-muted">
          <span>{t("taste")}</span>
          <span className="tabular-nums">
            {journal?.preferences ?? 0}/{journal?.target ?? 200}
          </span>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-black/40">
          <div className="zevk-dolu h-full rounded-full bg-gradient-to-r from-ochre to-accent" style={{ width: `${journal ? pct(journal) : 0}%` }} />
        </div>
      </div>
      <span className="flex items-center gap-1 text-xs text-ink-muted" title="Mühürlenen eserler">
        <span className="inline-block size-2.5 rounded-full bg-[#9c3a26] ring-1 ring-[#c8573a]/60" />
        <span className="tabular-nums">{journal?.sealed ?? 0}</span>
      </span>
    </button>
  );
}

/** Günlüğün kendisi: popover'da ve mobilde Stüdyo sekmesinde. */
export function JournalBody({ journal }: { journal: Journal | null }) {
  if (!journal) return <p className="p-4 text-sm italic text-ink-muted">Günlük açılıyor…</p>;
  const left = Math.max(0, journal.target - journal.preferences);
  return (
    <div className="space-y-4">
      <section>
        <p className="text-[11px] uppercase tracking-[0.18em] text-ink-muted">Ustalık & Zevk</p>
        <p className="mt-1 font-serif text-lg leading-snug">
          Kişisel stil eğitimi (LoRA / DPO) için{" "}
          <span className="text-ochre tabular-nums">
            {journal.preferences}/{journal.target}
          </span>{" "}
          tercih birikti.
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/40">
          <div className="zevk-dolu h-full rounded-full bg-gradient-to-r from-ochre to-accent" style={{ width: `${pct(journal)}%` }} />
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          {left > 0
            ? `Her onay, revizyon ve ret bir tercih olarak data/dataset/preferences.jsonl dosyasına yazılır. ${left} tercih daha biriktiğinde ilk kişisel stil eğitimi için yeterli veri olacak.`
            : "Kişisel stil eğitimi için yeterli tercih birikti. Veri seti data/dataset/preferences.jsonl dosyasında hazır."}
        </p>
      </section>

      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Mühürlü eser", journal.sealed],
          ["Öğrenilen ders", journal.lessons],
          ["Revizyon turu", journal.revisions],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-md border border-line px-2 py-2">
            <dd className="font-serif text-2xl tabular-nums">{v}</dd>
            <dt className="text-[11px] text-ink-muted">{k}</dt>
          </div>
        ))}
      </dl>

      <section>
        <p className="text-[11px] uppercase tracking-[0.18em] text-ink-muted">Son mühürler</p>
        {journal.recent.length === 0 ? (
          <p className="mt-2 text-sm italic leading-relaxed text-ink-muted">
            Henüz mühürlenmiş bir iş yok. Onay Merkezi&apos;nde ilk işi onayladığında buraya, imzasıyla birlikte işlenecek.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {journal.recent.map((r, i) => (
              <li key={i} className="flex items-center gap-2.5 rounded-md bg-paper/95 px-2.5 py-1.5 text-paper-ink">
                <WaxSeal size={26} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[15px] leading-tight">{r.title}</p>
                  <p className="truncate text-[11px] opacity-65">
                    {r.agent}
                    {r.versions > 1 ? ` · ${r.versions}. versiyonda` : ""}
                    {r.sealedAt ? ` · ${new Date(r.sealedAt).toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
