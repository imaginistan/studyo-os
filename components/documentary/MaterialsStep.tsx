"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { DeskView } from "@/lib/documentary/desk";
import type { License, MaterialKind } from "@/lib/documentary/types";
import { Gate, useDesk } from "./DocumentaryDesk";
import { Area, Btn, Check, Line, Pick } from "./ui";

const KINDS: MaterialKind[] = ["roportaj", "arsiv", "cekim"];
const LICENSES: License[] = ["bekliyor", "kendi", "kamu_mali", "lisansli", "izinli"];
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Onda bir saniyeyle: deşifre düzeltilip kaydedilince kesim noktaları kaymasın */
const stamp = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

/** fetch yükleme ilerlemesini vermez; büyük röportajda yüzde görünsün diye XHR kullanılır. */
function upload(url: string, file: File, onProgress: (p: number) => void): Promise<DeskView> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.responseType = "json";
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status < 300 ? resolve(x.response as DeskView) : reject(new Error((x.response as { error?: string } | null)?.error ?? `(${x.status})`)));
    x.onerror = () => reject(new Error());
    x.send(file);
  });
}

export default function MaterialsStep() {
  const t = useTranslations("documentary");
  const { d, projectId, act, setView, fail, busy } = useDesk();
  const [kind, setKind] = useState<MaterialKind>("roportaj");
  const [progress, setProgress] = useState<{ name: string; p: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const send = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      setProgress({ name: f.name, p: 0 });
      try {
        setView(await upload(`/api/belgesel/${projectId}/malzeme?tur=${kind}&ad=${encodeURIComponent(f.name)}`, f, (p) => setProgress({ name: f.name, p })));
      } catch (e) {
        fail((e as Error).message || t("material.uploadFailed", { name: f.name }));
        break;
      }
    }
    setProgress(null);
    if (input.current) input.current.value = "";
  };

  return (
    <>
      <Gate gate="haklar" problems={d.problems.haklar} closed={d.steps.malzeme === "tamam"} locked={d.steps.malzeme === "kilitli"} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44"><Pick label={t("material.kindLabel")} value={kind} options={KINDS.map((k) => [k, t(`material.kind.${k}`)])} onChange={(k) => setKind(k as MaterialKind)} /></div>
        <input ref={input} type="file" multiple hidden accept="video/*,audio/*,image/jpeg,image/png,image/webp,.mkv" onChange={(e) => send(e.target.files)} />
        <Btn primary disabled={!!progress} onClick={() => input.current?.click()}>{progress ? t("material.uploading", progress) : t("material.upload")}</Btn>
        {!d.materials.length && <Check label={t("material.none")} checked={d.noMaterial} disabled={busy} onChange={(value) => act({ action: "malzeme_yok", value })} />}
      </div>
      <ul className="space-y-3">{d.materials.map((m) => <MaterialCard key={m.id} m={m} />)}</ul>
    </>
  );
}

function MaterialCard({ m }: { m: DeskView["materials"][number] }) {
  const t = useTranslations("documentary");
  const { projectId, act, busy } = useDesk();
  const src = `/api/belgesel/${projectId}/malzeme/${m.id}`;
  const save = (patch: Record<string, unknown>) => act({ action: "malzeme", id: m.id, ...patch });
  const transcript = m.transcript.map((x) => `[${stamp(x.start)}] ${x.text}`).join("\n");
  return (
    <li className={`grid gap-4 rounded-lg border border-line bg-panel p-4 md:grid-cols-[15rem_1fr] ${m.excluded ? "opacity-60" : ""}`}>
      <div className="space-y-2">
        {m.media === "video" && <video src={src} controls preload="metadata" className="aspect-video w-full rounded bg-black" />}
        {m.media === "audio" && <audio src={src} controls preload="metadata" className="w-full" />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {m.media === "image" && <img src={src} alt={m.title} className="max-h-40 w-full rounded object-contain" />}
        <p className="text-xs text-ink-muted">M{m.no}{m.durationSec ? ` · ${clock(m.durationSec)}` : ""}</p>
        <Check label={t("material.excluded")} checked={m.excluded} disabled={busy} onChange={(excluded) => save({ excluded })} />
        <Check label={t("material.ai")} checked={m.aiGenerated} disabled={busy} onChange={(aiGenerated) => save({ aiGenerated })} />
      </div>
      <div className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Line label={t("material.title")} value={m.title} onSave={(title) => save({ title })} />
          <Pick label={t("material.kindLabel")} value={m.kind} options={KINDS.map((k) => [k, t(`material.kind.${k}`)])} onChange={(kind) => save({ kind })} />
          <Line label={t("material.person")} value={m.person} onSave={(person) => save({ person })} />
          <Line label={t("material.consentRef")} placeholder={t("material.consentPh")} value={m.consentRef} onSave={(consentRef) => save({ consentRef })} />
          <Pick label={t("material.licenseLabel")} value={m.license} options={LICENSES.map((k) => [k, t(`material.license.${k}`)])} onChange={(license) => save({ license })} />
          <Line label={t("material.licenseRef")} placeholder={t("material.licensePh")} value={m.licenseRef} onSave={(licenseRef) => save({ licenseRef })} />
        </div>
        {(m.kind === "roportaj" || m.person) && <Check label={t("material.consent")} checked={m.consent} disabled={busy || !m.consentRef} onChange={(consent) => save({ consent })} />}
        {m.media !== "image" && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <Btn disabled={busy || m.transcriptState === "calisiyor"} onClick={() => act({ action: "desifre", id: m.id, lang: "" })}>{t(m.transcriptState === "calisiyor" ? "material.transcribing" : "material.transcribe")}</Btn>
              {m.transcriptState === "hata" && <span className="text-sm text-danger">{m.transcriptError || t("interrupted")}</span>}
            </div>
            <Area label={t("material.transcript")} rows={transcript ? 6 : 2} placeholder={t("material.transcriptPh")} value={transcript} onSave={(text) => act({ action: "desifre_metin", id: m.id, text })} />
          </div>
        )}
      </div>
    </li>
  );
}
