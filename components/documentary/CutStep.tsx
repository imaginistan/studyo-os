"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { DeskView } from "@/lib/documentary/desk";
import { Gate, useDesk } from "./DocumentaryDesk";
import { Area, Btn, Check, Line, Pick, field } from "./ui";

export default function CutStep() {
  const t = useTranslations("documentary");
  const { d, act, busy } = useDesk();
  const running = d.steps.kurgu === "calisiyor";
  return (
    <>
      <Gate gate="olgu" problems={d.problems.kurgu} closed={d.steps.kurgu === "tamam"} locked={running} />
      <div className="flex flex-wrap items-center gap-3">
        <Btn primary={d.problems.kurgu.length > 0} disabled={busy || running || !d.segments.length} onClick={() => act({ action: "denetle" })}>{t("cut.check")}</Btn>
        <Btn disabled={busy || running} onClick={() => act({ action: "bolum_ekle" })}>{t("cut.add")}</Btn>
        {d.parseError.denetim && <span className="text-sm text-danger">{t("parseError")}</span>}
      </div>
      <ol className="space-y-3">{d.segments.map((g, i) => <SegmentCard key={g.id} g={g} i={i} last={i === d.segments.length - 1} />)}</ol>
    </>
  );
}

function SegmentCard({ g, i, last }: { g: DeskView["segments"][number]; i: number; last: boolean }) {
  const t = useTranslations("documentary");
  const { d, act, busy } = useDesk();
  const [note, setNote] = useState("");
  const save = (patch: Record<string, unknown>) => act({ action: "bolum", id: g.id, ...patch });
  const views: [string, string][] = [
    ["kart:", t("cut.card")],
    ...d.materials.filter((m) => !m.excluded || m.id === g.ref).map((m): [string, string] => [`malzeme:${m.id}`, `M${m.no} · ${m.title}`]),
    ...d.images.map((m, k): [string, string] => [`gorsel:${m.id}`, `G${k + 1} · ${m.prompt}`]),
  ];
  const usable = d.claims.filter((c) => c.status === "dogrulandi" || c.status === "atif" || g.claims.includes(c.id));
  return (
    <li className="space-y-3 rounded-lg border border-line bg-panel p-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-serif text-base">{t("cut.segment", { n: i + 1 })}</span>
        <span className="flex items-center gap-1">
          {g.speaks && <span className={`mr-2 ${g.fact?.ok ? "text-sage" : "text-danger"}`}>{t(g.fact ? (g.fact.ok ? "cut.ok" : "cut.bad") : "cut.unchecked")}</span>}
          <button disabled={busy || i === 0} aria-label={t("cut.up")} onClick={() => act({ action: "bolum_tasi", id: g.id, dir: -1 })} className="rounded px-2 py-1 hover:bg-panel-raised disabled:opacity-30">↑</button>
          <button disabled={busy || last} aria-label={t("cut.down")} onClick={() => act({ action: "bolum_tasi", id: g.id, dir: 1 })} className="rounded px-2 py-1 hover:bg-panel-raised disabled:opacity-30">↓</button>
          <button disabled={busy} onClick={() => act({ action: "bolum_sil", id: g.id })} className="rounded px-2 py-1 text-xs text-ink-muted hover:text-danger">{t("remove")}</button>
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_6rem_6rem]">
        <Pick label={t("cut.view")} value={`${g.kind}:${g.ref}`} options={views} onChange={(view) => save({ view })} />
        <Line label={t("cut.in")} type="number" min={0} step={0.1} value={String(g.in)} onSave={(v) => save({ in: Number(v) || 0 })} />
        <Line label={t("cut.dur")} type="number" min={1} max={300} step={0.1} value={String(g.durSec)} onSave={(v) => save({ durSec: Number(v) || 5 })} />
      </div>
      <Area label={t("cut.narration")} value={g.narration} rows={2} onSave={(narration) => save({ narration })} />
      <Line label={t("cut.caption")} value={g.caption} onSave={(caption) => save({ caption })} />
      <fieldset className="space-y-1.5">
        <legend className="text-xs text-ink-muted">{t("cut.claims")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {usable.map((c) => {
            const on = g.claims.includes(c.id);
            return (
              <button key={c.id} title={c.text} aria-pressed={on} disabled={busy} onClick={() => save({ claims: on ? g.claims.filter((x) => x !== c.id) : [...g.claims, c.id] })} className={`max-w-56 truncate rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-ochre text-ink" : "border-line text-ink-muted"}`}>
                {c.no}. {c.text}
              </button>
            );
          })}
        </div>
        {!g.claims.length && <Check label={t("cut.opinion")} checked={g.opinion} disabled={busy} onChange={(opinion) => save({ opinion })} />}
      </fieldset>
      {g.fact?.note && <p className="text-sm text-ink-muted">{t(`cut.by.${g.fact.by}`)}: {g.fact.note}</p>}
      {g.fact && !g.fact.ok && (
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void act({ action: "denetim_notu", id: g.id, note }))}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("cut.overridePh")} aria-label={t("cut.overridePh")} className={field} />
          <Btn type="submit" disabled={busy || note.trim().length < 10} className="shrink-0">{t("cut.override")}</Btn>
        </form>
      )}
    </li>
  );
}
