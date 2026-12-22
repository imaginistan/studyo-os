"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ClaimStatus, SourceKind } from "@/lib/documentary/types";
import { Gate, useDesk } from "./DocumentaryDesk";
import { Area, Btn, Check, Line, Pick, field } from "./ui";

const TONE: Record<ClaimStatus, string> = { acik: "text-danger", dogrulandi: "text-sage", atif: "text-ochre", cikarildi: "text-ink-muted" };
const KINDS: SourceKind[] = ["birincil", "ikincil", "ucuncul"];

export default function SourcesStep() {
  const t = useTranslations("documentary");
  const { d, act, busy } = useDesk();
  const [text, setText] = useState("");
  const add = async () => (await act({ action: "iddia_ekle", text })) && setText("");
  return (
    <>
      <Gate gate="kaynak" problems={d.problems.kaynak} closed={d.steps.arastirma === "tamam"} locked={d.steps.arastirma === "kilitli" || d.steps.arastirma === "calisiyor"} />
      <ul className="space-y-3">
        {d.claims.map((c) => <ClaimCard key={c.id} c={c} />)}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void add())}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("claim.addPh")} aria-label={t("claim.addPh")} className={field} />
        <Btn type="submit" disabled={busy || text.trim().length < 5} className="shrink-0">{t("claim.add")}</Btn>
      </form>
    </>
  );
}

function ClaimCard({ c }: { c: ReturnType<typeof useDesk>["d"]["claims"][number] }) {
  const t = useTranslations("documentary");
  const { act, busy } = useDesk();
  const [adding, setAdding] = useState(false);
  const out = c.status === "cikarildi";
  return (
    <li className={`rounded-lg border border-line bg-panel p-4 ${out ? "opacity-60" : ""}`}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="tabular-nums text-ink-muted">{t("claim.no", { n: c.no })}</span>
        <span className={TONE[c.status]}>{t(`claim.status.${c.status}`)} · {t("claim.independent", { n: c.independent })}</span>
      </div>
      <Area label={t("claim.text")} value={c.text} rows={2} onSave={(text) => act({ action: "iddia", id: c.id, text })} />
      {c.note && <p className="mt-2 text-sm text-ink-muted">{c.note}</p>}
      <ul className="mt-3 space-y-2">
        {c.sources.map((k) => (
          <li key={k.id} className="grid gap-2 border-t border-line pt-2 text-sm sm:grid-cols-[1fr_11rem_auto] sm:items-end">
            <div className="min-w-0">
              <p className="truncate">{k.title || k.ref}</p>
              <p className="truncate text-xs text-ink-muted">
                {t(`source.kind.${k.kind}`)} · {/^https?:\/\//i.test(k.ref) ? <a href={k.ref} target="_blank" rel="noopener noreferrer" className="text-ochre underline">{k.ref}</a> : k.ref || t("source.noRef")}
              </p>
            </div>
            <Line label={t("source.publisher")} value={k.publisher} onSave={(publisher) => act({ action: "kaynak_yayinci", claimId: c.id, id: k.id, publisher })} />
            <div className="flex items-center gap-3 pb-1.5">
              <Check label={t("source.seen")} checked={k.seen} disabled={busy} onChange={(seen) => act({ action: "kaynak_goruldu", claimId: c.id, id: k.id, seen })} />
              <button onClick={() => act({ action: "kaynak_sil", claimId: c.id, id: k.id })} className="text-xs text-ink-muted hover:text-danger">{t("remove")}</button>
            </div>
          </li>
        ))}
      </ul>
      {adding ? (
        <SourceForm claimId={c.id} onDone={() => setAdding(false)} />
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn onClick={() => setAdding(true)}>{t("source.add")}</Btn>
          <Btn disabled={busy} onClick={() => act({ action: "iddia", id: c.id, resolution: c.resolution === "atif" ? null : "atif" })}>{t(c.resolution === "atif" ? "claim.unattribute" : "claim.attribute")}</Btn>
          <Btn disabled={busy} onClick={() => act({ action: "iddia", id: c.id, resolution: out ? null : "cikar" })}>{t(out ? "claim.restore" : "claim.drop")}</Btn>
        </div>
      )}
    </li>
  );
}

function SourceForm({ claimId, onDone }: { claimId: string; onDone: () => void }) {
  const t = useTranslations("documentary");
  const c = useTranslations("common");
  const { act, busy } = useDesk();
  const [f, setF] = useState({ title: "", publisher: "", ref: "", kind: "birincil" });
  const input = (k: "title" | "publisher" | "ref") => (
    <label className="block text-xs text-ink-muted">
      {t(`source.${k}`)}
      <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${field} mt-1`} />
    </label>
  );
  return (
    <form className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2" onSubmit={async (e) => (e.preventDefault(), (await act({ action: "kaynak_ekle", claimId, ...f })) && onDone())}>
      {input("title")}
      {input("publisher")}
      {input("ref")}
      <Pick label={t("source.kindLabel")} value={f.kind} options={KINDS.map((k) => [k, t(`source.kind.${k}`)])} onChange={(kind) => setF({ ...f, kind })} />
      <div className="flex gap-2 sm:col-span-2">
        <Btn type="submit" primary disabled={busy}>{t("source.add")}</Btn>
        <Btn onClick={onDone}>{c("cancel")}</Btn>
      </div>
    </form>
  );
}
