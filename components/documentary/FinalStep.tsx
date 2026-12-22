"use client";

import { useTranslations } from "next-intl";
import type { QcItem } from "@/lib/documentary/types";
import { useDesk } from "./DocumentaryDesk";
import { Btn, Pick } from "./ui";

const TONE: Record<QcItem["level"], string> = { tamam: "text-sage", uyari: "text-ochre", hata: "text-danger" };

export default function FinalStep() {
  const t = useTranslations("documentary");
  const { d, act, busy } = useDesk();
  const st = d.steps.final;
  const running = st === "calisiyor";
  const ready = !!d.film && !d.film.stale;
  return (
    <>
      <section className="space-y-3 rounded-lg border border-line bg-panel p-4">
        <h4 className="font-serif text-lg">{t("final.look")}</h4>
        <div className="flex flex-wrap items-end gap-3">
          <Btn disabled={busy || d.colorWork === "calisiyor"} onClick={() => act({ action: "renk_muzik" })}>{t(d.colorWork === "calisiyor" ? "final.asking" : "final.ask")}</Btn>
          <div className="w-64"><Pick label={t("final.music")} value={d.musicId ?? ""} options={[["", t("final.noMusic")], ...d.music.map((m): [string, string] => [m.id, m.title])]} onChange={(id) => act({ action: "muzik", id: id || null })} /></div>
          {d.color && <Btn disabled={busy} onClick={() => act({ action: "renk_sifirla" })}>{t("final.resetColor")}</Btn>}
        </div>
        <p className="text-sm text-ink-muted">
          {d.color ? t("final.color", { contrast: d.color.contrast, saturation: d.color.saturation, brightness: d.color.brightness, warmth: d.color.warmth }) : t("final.noColor")} {t("final.musicHint")}
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Btn primary={!ready} disabled={busy || running} onClick={() => act({ action: "film" })}>{t(running ? "final.building" : d.film ? "final.rebuild" : "final.build")}</Btn>
        {ready && st === "senin_sirand" && <Btn primary disabled={busy || d.problems.film.length > 0} onClick={() => act({ action: "son_onay" })}>{t("final.request")}</Btn>}
        {d.film?.stale && <span className="text-sm text-ochre">{t("final.stale")}</span>}
        {d.renderError && <span className="text-sm text-danger">{d.renderError === "yarida" ? t("interrupted") : d.renderError}</span>}
      </div>
      {d.finalNote && <p className="rounded-lg border border-danger/40 bg-panel p-3 text-sm">{t("final.returned", { note: d.finalNote })}</p>}

      {d.film && (
        <section className="space-y-4">
          <video key={d.film.mediaId} src={`/api/media/${d.film.mediaId}`} controls preload="metadata" className="aspect-video w-full rounded-lg bg-black">
            <track kind="captions" />
          </video>
          <div className="rounded-lg border border-line bg-panel p-4">
            <h4 className="mb-2 font-serif text-lg">{t("qc.title")}</h4>
            <dl className="divide-y divide-line text-sm">
              {d.film.qc.map((q) => (
                <div key={q.code} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5">
                  <dt>{t(`qc.${q.code}`)}</dt>
                  <dd className="flex gap-3"><span className="tabular-nums text-ink-muted">{q.value}</span><span className={TONE[q.level]}>{t(`qc.level.${q.level}`)}</span></dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}
    </>
  );
}
